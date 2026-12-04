// Effective member status for check-in surfaces — the ONE place this rule lives.
//
// Cash/offline-package members have no live Stripe subscription (an old
// CANCELLED sub from a previous Stripe membership doesn't count) and a
// membership row with an endDate: their status derives from the package term.
// Everyone else takes their subscription status, falling back to the
// membership row.
const LIVE_SUB = new Set(['ACTIVE', 'TRIALING', 'PAUSED', 'PAST_DUE'])

/** Start of the current calendar month in UK time (minus an hour of slack for BST). */
export function ukMonthStart(now: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: 'numeric' }).formatToParts(now)
  const y = Number(parts.find(p => p.type === 'year')!.value)
  const m = Number(parts.find(p => p.type === 'month')!.value)
  return new Date(Date.UTC(y, m - 1, 1) - 3600 * 1000)
}

export type MonthPaymentRow = { status: string; createdAt: Date | string; stripeInvoiceId?: string | null; failureReason?: string | null }

/**
 * "Unpaid" = this month's subscription invoice failed or was voided and nothing
 * for this month has been confirmed since. Voiding an invoice makes Stripe flip
 * the subscription straight back to active, which used to show the member as
 * Active on the tablet even though the gym never got the money (Tuki boys, Dec
 * 2026). A FAILED row an admin dismissed (paid cash) does not count.
 */
export function isUnpaidThisMonth(payments: MonthPaymentRow[], now: Date = new Date()): boolean {
  const since = ukMonthStart(now).getTime()
  const rows = payments.filter(p => !!p.stripeInvoiceId && new Date(p.createdAt).getTime() >= since)
  if (rows.some(p => p.status === 'CONFIRMED')) return false
  return rows.some(p => p.status === 'VOIDED' || (p.status === 'FAILED' && p.failureReason !== 'DISMISSED_ADMIN'))
}

export function effectiveMemberStatus(
  sub: { status: string } | null | undefined,
  membership: { status: string; endDate: Date | null } | null | undefined,
  opts?: { unpaidThisMonth?: boolean },
): { status: string; isOfflinePackage: boolean } {
  const hasLiveSub = !!sub && LIVE_SUB.has(sub.status)
  const isOfflinePackage = !hasLiveSub && !!membership?.endDate
  let status = sub?.status || membership?.status || 'NONE'
  if (isOfflinePackage) status = membership!.endDate! >= new Date() ? 'ACTIVE' : 'EXPIRED'
  // Unpaid beats Active / Past due. Paused and cancelled still win: those members
  // are not expected to have paid this month.
  if (!isOfflinePackage && hasLiveSub && sub!.status !== 'PAUSED' && opts?.unpaidThisMonth) status = 'UNPAID'
  return { status, isOfflinePackage }
}
