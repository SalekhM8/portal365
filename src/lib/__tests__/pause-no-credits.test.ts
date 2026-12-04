import { describe, it, expect } from 'vitest'
import { calculateSettlementBreakdown } from '@/lib/pause-credits'

// Policy (4 Dec 2026): a pause moves no money. Paid months stay paid, voided months
// stay void, nothing is credited for unused days and nothing is charged for days
// used after the pause ends. Only whole months inside the window are skipped.
describe('pause settlement: never credits, never charges', () => {
  it('pause starting mid-month on a paid month → £0 credit (was £49.68 under old rules)', () => {
    const s = calculateSettlementBreakdown({ startDate: new Date('2026-12-04T00:00:00Z'), endDate: new Date('2027-02-28T00:00:00Z'), monthlyPrice: 55 })
    expect(s.fullMonthsSkipped).toEqual(['Jan 2027', 'Feb 2027'])
    expect(s.partialMonths).toHaveLength(1)
    expect(s.partialMonths[0].month).toBe('Dec 2026')
    expect(s.partialMonths[0].creditAmount).toBe(0)
    expect(s.partialMonths[0].creditable).toBe(false)
    expect(s.totalSettlementAmount).toBe(0)
    expect(s.totalSettlementPence).toBe(0)
    expect(s.totalChargeAmount).toBe(0)
  })

  it('pause covering the 1st and ending mid-month → £0 post-resume charge (was 11 days × £1)', () => {
    const s = calculateSettlementBreakdown({ startDate: new Date('2026-08-01T00:00:00Z'), endDate: new Date('2026-08-20T00:00:00Z'), monthlyPrice: 31 })
    expect(s.totalChargeAmount).toBe(0)
    expect(s.totalChargePence).toBe(0)
    expect(s.partialMonths[0].usedDays).toBe(0)
    expect(s.partialMonths[0].chargeAmount).toBe(0)
  })

  it('unpaid-month flag only annotates; money is zero either way', () => {
    const period = { startDate: new Date('2026-08-04T00:00:00Z'), endDate: new Date('2026-08-31T00:00:00Z'), monthlyPrice: 55 }
    const a = calculateSettlementBreakdown(period)
    const b = calculateSettlementBreakdown(period, { unpaidMonths: new Set(['2026-08']) })
    expect(a.totalSettlementAmount).toBe(0)
    expect(b.totalSettlementAmount).toBe(0)
    expect(b.partialMonths[0].writtenOff).toBe(true)
  })

  it('description says what happens in plain words', () => {
    const s = calculateSettlementBreakdown({ startDate: new Date('2026-12-04T00:00:00Z'), endDate: new Date('2027-01-31T00:00:00Z'), monthlyPrice: 55 })
    expect(s.description).toBe('1 full month(s) skipped (no bill); Dec 2026 unchanged — no credit, no extra charge')
  })
})
