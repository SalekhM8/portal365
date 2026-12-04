import { describe, it, expect } from 'vitest'
import { effectiveMemberStatus, isUnpaidThisMonth, ukMonthStart } from '@/lib/member-status'

const now = new Date('2026-12-04T17:00:00Z')
const inv = (status: string, day: string, extra: Record<string, unknown> = {}) => ({ status, createdAt: `2026-12-${day}T01:10:00Z`, stripeInvoiceId: 'in_x', ...extra })

describe('isUnpaidThisMonth', () => {
  it('month start is UK-local 1st (with an hour of slack)', () => {
    expect(ukMonthStart(now).toISOString()).toBe('2026-11-30T23:00:00.000Z')
    expect(ukMonthStart(new Date('2026-07-15T12:00:00Z')).toISOString()).toBe('2026-06-30T23:00:00.000Z')
  })
  it('voided this month, nothing confirmed → unpaid (Tuki boys)', () => {
    expect(isUnpaidThisMonth([inv('VOIDED', '01')], now)).toBe(true)
  })
  it('failed this month, nothing confirmed → unpaid', () => {
    expect(isUnpaidThisMonth([inv('FAILED', '01')], now)).toBe(true)
  })
  it('failed then recovered → paid', () => {
    expect(isUnpaidThisMonth([inv('FAILED', '01'), inv('CONFIRMED', '02')], now)).toBe(false)
  })
  it('failed but dismissed by admin (paid cash) → not unpaid', () => {
    expect(isUnpaidThisMonth([inv('FAILED', '01', { failureReason: 'DISMISSED_ADMIN' })], now)).toBe(false)
  })
  it("last month's void does not count; one-off (non-invoice) rows are ignored", () => {
    expect(isUnpaidThisMonth([{ status: 'VOIDED', createdAt: '2026-11-01T01:00:00Z', stripeInvoiceId: 'in_y' }], now)).toBe(false)
    expect(isUnpaidThisMonth([{ status: 'FAILED', createdAt: '2026-12-02T01:00:00Z', stripeInvoiceId: null }], now)).toBe(false)
    expect(isUnpaidThisMonth([], now)).toBe(false)
  })
})

describe('effectiveMemberStatus with the unpaid flag', () => {
  const m = { status: 'ACTIVE', endDate: null }
  it('active + unpaid → UNPAID; past due + unpaid → UNPAID', () => {
    expect(effectiveMemberStatus({ status: 'ACTIVE' }, m, { unpaidThisMonth: true }).status).toBe('UNPAID')
    expect(effectiveMemberStatus({ status: 'PAST_DUE' }, m, { unpaidThisMonth: true }).status).toBe('UNPAID')
  })
  it('paused / cancelled / cash package are never shown as unpaid', () => {
    expect(effectiveMemberStatus({ status: 'PAUSED' }, { status: 'SUSPENDED', endDate: null }, { unpaidThisMonth: true }).status).toBe('PAUSED')
    expect(effectiveMemberStatus({ status: 'CANCELLED' }, { status: 'CANCELLED', endDate: null }, { unpaidThisMonth: true }).status).toBe('CANCELLED')
    expect(effectiveMemberStatus({ status: 'CANCELLED' }, { status: 'ACTIVE', endDate: new Date('2099-01-01') }, { unpaidThisMonth: true }).status).toBe('ACTIVE')
  })
  it('no flag → unchanged behaviour', () => {
    expect(effectiveMemberStatus({ status: 'ACTIVE' }, m).status).toBe('ACTIVE')
  })
})
