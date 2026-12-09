import { describe, it, expect, vi, beforeEach } from 'vitest'

// In-memory stand-in for the system_settings table (unique key = atomic lock).
const settings = new Map<string, { key: string; value: string }>()
vi.mock('@/lib/prisma', () => ({
  prisma: {
    systemSetting: {
      create: async ({ data }: any) => { if (settings.has(data.key)) { const e: any = new Error('unique'); e.code = 'P2002'; throw e } settings.set(data.key, { key: data.key, value: data.value }); return data },
      findUnique: async ({ where }: any) => settings.get(where.key) || null,
      deleteMany: async ({ where }: any) => { const cur = settings.get(where.key); if (cur && (!where.value || cur.value === where.value)) { settings.delete(where.key); return { count: 1 } } return { count: 0 } },
      upsert: async ({ where, create, update }: any) => { settings.set(where.key, { key: where.key, value: settings.has(where.key) ? update.value : create.value }); return settings.get(where.key) },
    },
    subscription: { findFirst: async () => ({ id: 'sub_db', userId: 'user_1', routedEntityId: 'ent_1', stripeSubscriptionId: 'sub_stripe' }) },
    subscriptionAuditLog: { create: async () => ({}) },
  },
}))
vi.mock('@/app/api/webhooks/stripe/handlers', () => ({ persistSuccessfulPayment: async () => ({ id: 'pay_row' }) }))

import { recoverCanceledPiInvoice } from '@/lib/canceled-pi-recovery'

function fakeStripe(piDelayMs: number) {
  let paid = false
  const calls = { piCreate: 0 }
  const stripe: any = {
    invoices: {
      retrieve: async () => ({ id: 'in_1', status: paid ? 'paid' : 'open', amount_remaining: paid ? 0 : 7500, customer: 'cus_1', currency: 'gbp' }),
      pay: async () => { paid = true; return { status: 'paid' } },
    },
    customers: { retrieve: async () => ({ id: 'cus_1', invoice_settings: { default_payment_method: 'pm_1' } }) },
    paymentMethods: { list: async () => ({ data: [] }) },
    paymentIntents: {
      create: async () => { calls.piCreate++; await new Promise(r => setTimeout(r, piDelayMs)); return { id: `pi_${calls.piCreate}`, status: 'succeeded', latest_charge: `ch_${calls.piCreate}` } },
    },
  }
  return { stripe, calls }
}

beforeEach(() => settings.clear())

describe('invoice recovery lock', () => {
  it('two overlapping retries of the same invoice charge the card ONCE; both callers get the success (Yushua Ahmed, 2 Dec 2026)', async () => {
    const { stripe, calls } = fakeStripe(1500)
    const a = recoverCanceledPiInvoice({ stripe, account: 'IQ', invoiceId: 'in_1', trigger: 'admin_retry' })
    await new Promise(r => setTimeout(r, 50)) // second copy lands while the first is mid-charge
    const b = recoverCanceledPiInvoice({ stripe, account: 'IQ', invoiceId: 'in_1', trigger: 'admin_retry' })
    const [ra, rb] = await Promise.all([a, b])
    expect(calls.piCreate).toBe(1)
    expect(ra.kind).toBe('success')
    expect(rb.kind).toBe('success')
    expect((rb as any).newPiId).toBe((ra as any).newPiId)
    expect(settings.has('recovery:lock:in_1')).toBe(false) // released
  }, 15000)

  it('different invoices do not block each other', async () => {
    const { stripe, calls } = fakeStripe(300)
    const [ra, rb] = await Promise.all([
      recoverCanceledPiInvoice({ stripe, account: 'IQ', invoiceId: 'in_A', trigger: 'cron' }),
      recoverCanceledPiInvoice({ stripe, account: 'IQ', invoiceId: 'in_B', trigger: 'cron' }),
    ])
    expect(calls.piCreate).toBe(2)
    expect(ra.kind).toBe('success'); expect(rb.kind).toBe('success')
  })

  it('a stale lock from a crashed run is taken over, not honoured forever', async () => {
    settings.set('recovery:lock:in_1', { key: 'recovery:lock:in_1', value: JSON.stringify({ at: Date.now() - 10 * 60_000, trigger: 'cron' }) })
    const { stripe, calls } = fakeStripe(10)
    const r = await recoverCanceledPiInvoice({ stripe, account: 'IQ', invoiceId: 'in_1', trigger: 'admin_retry' })
    expect(r.kind).toBe('success')
    expect(calls.piCreate).toBe(1)
  })

  it('a retry after a finished one re-checks the invoice and does not charge a paid invoice', async () => {
    const { stripe, calls } = fakeStripe(10)
    const first = await recoverCanceledPiInvoice({ stripe, account: 'IQ', invoiceId: 'in_1', trigger: 'admin_retry' })
    const second = await recoverCanceledPiInvoice({ stripe, account: 'IQ', invoiceId: 'in_1', trigger: 'admin_retry' })
    expect(first.kind).toBe('success')
    expect(second.kind).toBe('invoice_not_open')
    expect(calls.piCreate).toBe(1)
  })
})
