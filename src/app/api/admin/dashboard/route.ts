// Force dynamic, no caching – ensure fresh values and env flags on each call
export const dynamic = 'force-dynamic'
export const revalidate = 0
export const fetchCache = 'force-no-store'
export const runtime = 'nodejs'
import { NextResponse } from 'next/server'
import { isUnpaidThisMonth, ukMonthStart } from '@/lib/member-status'
import { getServerSession } from 'next-auth/next'
import { authOptions, hasPermission } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { ukDateTime } from '@/lib/uk-time'
import { VATCalculationEngine } from '@/lib/vat-routing'
import { getStripeClient, type StripeAccountKey, ALL_STRIPE_ACCOUNTS } from '@/lib/stripe'

function parseEmergencyContact(raw: string | null | undefined): any {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function normalizeEmergencyContact(contact: any): {
  name: string
  phone: string
  relationship: string
  addressInfo?: { address?: string; postcode?: string }
} {
  if (!contact || typeof contact !== 'object') {
    return { name: '', phone: '', relationship: '' }
  }
  const addressInfo = contact.addressInfo && typeof contact.addressInfo === 'object'
    ? {
        address: contact.addressInfo.address || '',
        postcode: contact.addressInfo.postcode || ''
      }
    : undefined
  return {
    name: String(contact.name || ''),
    phone: String(contact.phone || ''),
    relationship: String(contact.relationship || ''),
    ...(addressInfo ? { addressInfo } : {})
  }
}

export async function GET(request: Request) {
  try {
    // ✅ REUSE your existing auth pattern
    const session = await getServerSession(authOptions) as any
    
    if (!session || !session.user || !hasPermission(session.user.role, 'ADMIN')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Get total customers
    // lite=1: skip the heavy customer/family payload so the overview can paint
    // fast on fresh loads; every stat/todo/package below is computed identically.
    const lite = (() => { try { return new URL(request.url).searchParams.get('lite') === '1' } catch { return false } })()

    const totalCustomers = await prisma.user.count({
      where: { role: 'CUSTOMER' }
    })

    // Get customers from this month
    const thisMonthStart = new Date()
    thisMonthStart.setDate(1)
    thisMonthStart.setHours(0, 0, 0, 0)
    
    const thisMonthCustomers = await prisma.user.count({
      where: {
        role: 'CUSTOMER',
        createdAt: { gte: thisMonthStart }
      }
    })

    // Get last month customers for comparison
    const lastMonthStart = new Date(thisMonthStart)
    lastMonthStart.setMonth(lastMonthStart.getMonth() - 1)
    
    const lastMonthEnd = new Date(thisMonthStart)
    lastMonthEnd.setTime(lastMonthEnd.getTime() - 1) // End of last month
    
    const lastMonthCustomers = await prisma.user.count({
      where: {
        role: 'CUSTOMER',
        createdAt: { 
          gte: lastMonthStart,
          lt: thisMonthStart
        }
      }
    })

    // Calculate acquisition rate (month-over-month growth)
    const acquisitionRate = lastMonthCustomers > 0 
      ? ((thisMonthCustomers - lastMonthCustomers) / lastMonthCustomers) * 100
      : thisMonthCustomers > 0 ? 100 : 0

    // Get active subscriptions
    const activeSubscriptions = await prisma.subscription.count({
      where: { status: 'ACTIVE' }
    })

    // Get cancelled subscriptions this month for churn calculation
    const cancelledThisMonth = await prisma.subscription.count({
      where: {
        status: 'CANCELLED',
        updatedAt: { gte: thisMonthStart }
      }
    })

    // Calculate churn rate
    const totalActiveAtMonthStart = activeSubscriptions + cancelledThisMonth
    const churnRate = totalActiveAtMonthStart > 0 
      ? (cancelledThisMonth / totalActiveAtMonthStart) * 100 
      : 0

    // Get total revenue this month (month-to-date)
    const monthlyRevenue = await prisma.payment.aggregate({
      where: {
        status: 'CONFIRMED',
        createdAt: { gte: thisMonthStart }
      },
      _sum: { amount: true }
    })

    // Calculate last calendar month boundaries in UTC for precise month windows
    const nowUtc = new Date()
    const thisMonthStartUtc = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), 1))
    const lastMonthStartUtc = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth() - 1, 1))
    const prevMonthStartUtc = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth() - 2, 1))

    // Last calendar month revenue using processedAt to reflect when a payment actually completed
    const lastMonthRevenue = await prisma.payment.aggregate({
      where: {
        status: 'CONFIRMED',
        processedAt: {
          gte: lastMonthStartUtc,
          lt: thisMonthStartUtc
        }
      },
      _sum: { amount: true }
    })

    // Previous calendar month revenue for month-over-month comparisons
    const prevMonthRevenue = await prisma.payment.aggregate({
      where: {
        status: 'CONFIRMED',
        processedAt: {
          gte: prevMonthStartUtc,
          lt: lastMonthStartUtc
        }
      },
      _sum: { amount: true }
    })

    // Get total revenue all time (DB) – kept as fallback
    const totalRevenue = await prisma.payment.aggregate({
      where: { status: 'CONFIRMED' },
      _sum: { amount: true }
    })

    // Strict Stripe-ledger parity mode for metrics (feature-flagged)
    const useStripeLedger = process.env.STRIPE_LEDGER_MODE === 'true'

    // Stripe-aligned metrics via charges minus refunds (Stripe dashboard Net volume), cached 10 minutes
    let ledgerTotalNetAllTime: number | null = null
    let ledgerLastMonthNet: number | null = null
    let ledgerThisMonthNet: number | null = null
    try {
      const now = new Date()
      const thisMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
      const lastMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))

      const CACHE_KEY_TOTAL = 'metrics:ledger:totalNetAllTime'
      const CACHE_KEY_LAST = 'metrics:ledger:lastMonthNet'
      const CACHE_KEY_THIS = 'metrics:ledger:thisMonthNet'
      // Prefer cache unconditionally when not in strict ledger mode (performance-first)
      const settingTotal = await prisma.systemSetting.findUnique({ where: { key: CACHE_KEY_TOTAL } })
      const settingLast = await prisma.systemSetting.findUnique({ where: { key: CACHE_KEY_LAST } })
      const settingThis = await prisma.systemSetting.findUnique({ where: { key: CACHE_KEY_THIS } })
      if (settingTotal && !useStripeLedger) {
        try {
          const parsed = JSON.parse(settingTotal.value || '{}') as { amount?: number }
          if (parsed?.amount != null) ledgerTotalNetAllTime = Number(parsed.amount)
        } catch {}
      }
      if (settingLast && !useStripeLedger) {
        try {
          const parsed = JSON.parse(settingLast.value || '{}') as { amount?: number }
          if (parsed?.amount != null) ledgerLastMonthNet = Number(parsed.amount)
        } catch {}
      }
      if (settingThis && !useStripeLedger) {
        try {
          const parsed = JSON.parse(settingThis.value || '{}') as { amount?: number }
          if (parsed?.amount != null) ledgerThisMonthNet = Number(parsed.amount)
        } catch {}
      }

      const defaultStripe = getStripeClient((process.env.STRIPE_DEFAULT_ACCOUNT as StripeAccountKey) || 'AURAUP')
      async function sumChargesMinusRefunds(created?: { gte?: number; lt?: number }) {
        let hasMore = true
        let startingAfter: string | undefined = undefined
        let grossMinor = 0
        let refundedMinor = 0
        while (hasMore) {
          const batch: any = await defaultStripe.charges.list({
            limit: 100,
            starting_after: startingAfter,
            ...(created ? { created } : {})
          })
          for (const ch of batch.data) {
            const succeeded = (ch as any).status === 'succeeded' || (ch as any).paid === true
            if (!succeeded) continue
            grossMinor += Number(ch.amount || 0)
            refundedMinor += Number((ch as any).amount_refunded || 0)
          }
          hasMore = batch.has_more
          startingAfter = batch.data[batch.data.length - 1]?.id
        }
        return (grossMinor - refundedMinor) / 100
      }

      if (ledgerTotalNetAllTime == null && useStripeLedger) {
        ledgerTotalNetAllTime = await sumChargesMinusRefunds()
        const payload = JSON.stringify({ amount: ledgerTotalNetAllTime, fetchedAt: new Date().toISOString() })
        if (settingTotal) await prisma.systemSetting.update({ where: { key: CACHE_KEY_TOTAL }, data: { value: payload } })
        else await prisma.systemSetting.create({ data: { key: CACHE_KEY_TOTAL, value: payload, description: 'Cached Stripe ledger total net (all time)', category: 'metrics' } })
      }
      if (ledgerLastMonthNet == null && useStripeLedger) {
        ledgerLastMonthNet = await sumChargesMinusRefunds({ gte: Math.floor(lastMonthStart.getTime()/1000), lt: Math.floor(thisMonthStart.getTime()/1000) })
        const payload = JSON.stringify({ amount: ledgerLastMonthNet, fetchedAt: new Date().toISOString() })
        if (settingLast) await prisma.systemSetting.update({ where: { key: CACHE_KEY_LAST }, data: { value: payload } })
        else await prisma.systemSetting.create({ data: { key: CACHE_KEY_LAST, value: payload, description: 'Cached Stripe ledger last month net', category: 'metrics' } })
      }
      if (ledgerThisMonthNet == null && useStripeLedger) {
        ledgerThisMonthNet = await sumChargesMinusRefunds({ gte: Math.floor(thisMonthStart.getTime()/1000) })
        const payload = JSON.stringify({ amount: ledgerThisMonthNet, fetchedAt: new Date().toISOString() })
        if (settingThis) await prisma.systemSetting.update({ where: { key: CACHE_KEY_THIS }, data: { value: payload } })
        else await prisma.systemSetting.create({ data: { key: CACHE_KEY_THIS, value: payload, description: 'Cached Stripe ledger this month net (MTD)', category: 'metrics' } })
      }
    } catch (e) {
      ledgerTotalNetAllTime = null
      ledgerLastMonthNet = null
      ledgerThisMonthNet = null
    }

    // Calculate Customer Lifetime Value by membership type
    // Aggregated in SQL instead of hauling every user's full payment history
    // (parity-proven identical output via scripts/perf-parity-check.mjs)
    const [paidTotalsByUser, membershipAnalytics] = await Promise.all([
      prisma.payment.groupBy({ by: ['userId'], where: { status: 'CONFIRMED' }, _sum: { amount: true } }),
      prisma.user.findMany({
        where: { role: 'CUSTOMER' },
        select: {
          id: true,
          memberships: {
            where: { status: { in: ['ACTIVE', 'PENDING_PAYMENT'] } },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { membershipType: true, startDate: true }
          }
        }
      })
    ])
    const paidByUser = new Map(paidTotalsByUser.map(r => [r.userId, Number(r._sum.amount || 0)]))

    const membershipStats = membershipAnalytics.reduce((acc: any, customer) => {
      const membershipType = customer.memberships[0]?.membershipType || 'NO_MEMBERSHIP'
      const totalPaid = paidByUser.get(customer.id) || 0
      const monthsActive = customer.memberships[0] 
        ? Math.max(1, Math.ceil((Date.now() - customer.memberships[0].startDate.getTime()) / (1000 * 60 * 60 * 24 * 30)))
        : 0
      
      if (!acc[membershipType]) {
        acc[membershipType] = { totalRevenue: 0, customerCount: 0, totalMonths: 0 }
      }
      
      acc[membershipType].totalRevenue += totalPaid
      acc[membershipType].customerCount += 1
      acc[membershipType].totalMonths += monthsActive
      
      return acc
    }, {})

    // Calculate CLV for each membership type
    const membershipCLV = Object.entries(membershipStats).reduce((acc: any, [type, stats]: [string, any]) => {
      acc[type] = stats.customerCount > 0 ? Math.round(stats.totalRevenue / stats.customerCount) : 0
      return acc
    }, {})

    // Get customers with their subscriptions for routing efficiency
    // Same distribution, computed from ACTIVE subs directly (parity-proven)
    const activeSubsForRouting = await prisma.subscription.findMany({
      where: { status: 'ACTIVE', user: { role: 'CUSTOMER' } },
      select: { routedEntity: { select: { name: true } } }
    })
    const entityDistribution = activeSubsForRouting.reduce((acc: Record<string, number>, sub: any) => {
      if (sub.routedEntity) {
        acc[sub.routedEntity.name] = (acc[sub.routedEntity.name] || 0) + 1
      }
      return acc
    }, {})

    const totalRouted = Object.values(entityDistribution).reduce((sum: number, count: any) => sum + Number(count), 0)
    const entityCount = Object.keys(entityDistribution).length
    const idealDistribution = totalRouted / Math.max(entityCount, 1)
    
    // Calculate how close we are to ideal distribution (0-100%)
    const routingEfficiency = entityCount > 0 ? 
      100 - (Object.values(entityDistribution).reduce((sum: number, count: any) => {
        return sum + Math.abs(Number(count) - idealDistribution)
      }, 0) / totalRouted * 100) : 100

    // 🚀 COMPREHENSIVE ACTIVITY TRACKING
    const last24Hours = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const last7Days = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

    // Get recent payments (successes and failures)
    const [recentPayments, recentSignups, recentMembershipChanges, recentSubscriptionChanges] = await Promise.all([
    prisma.payment.findMany({
      take: 10,
      where: { createdAt: { gte: last7Days } },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { firstName: true, lastName: true, email: true } },
        routedEntity: { select: { displayName: true } }
      }
    }),

    // Recent signups
    prisma.user.findMany({
      take: 10,
      where: { 
        role: 'CUSTOMER',
        createdAt: { gte: last7Days }
      },
      orderBy: { createdAt: 'desc' },
      select: {
        firstName: true,
        lastName: true,
        email: true,
        createdAt: true,
        memberships: {
          take: 1,
          select: { membershipType: true }
        }
      }
    }),

    // Recent membership changes (upgrades/downgrades)
    prisma.membership.findMany({
      take: 10,
      where: { 
        updatedAt: { gte: last7Days },
        status: 'ACTIVE'
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        user: { select: { firstName: true, lastName: true, email: true } }
      }
    }),

    // Recent subscription changes (cancellations, reactivations)
    prisma.subscription.findMany({
      take: 10,
      where: { 
        updatedAt: { gte: last7Days },
        status: { in: ['CANCELLED', 'ACTIVE', 'SUSPENDED'] }
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        user: { select: { firstName: true, lastName: true, email: true } }
      }
    })
    ])

    // 🚀 COMBINE ALL ACTIVITIES WITH PROPER TYPING AND ICONS
    const activities = [
      ...recentPayments.map((payment: any) => ({
        type: 'payment',
        icon: payment.status === 'CONFIRMED' ? 'CreditCard' : ['CREDITED', 'REFUNDED', 'VOIDED'].includes(payment.status) ? 'CreditCard' : 'AlertCircle',
        color: payment.status === 'CONFIRMED' ? 'text-green-600'
          : payment.status === 'CREDITED' ? 'text-blue-500'
          : payment.status === 'REFUNDED' ? 'text-amber-500'
          : payment.status === 'VOIDED' ? 'text-zinc-500'
          : 'text-red-600',
        message: payment.status === 'CONFIRMED'
          ? `${payment.user?.firstName} ${payment.user?.lastName} paid £${payment.amount}`
          : payment.status === 'CREDITED'
          ? `Credit note applied for ${payment.user?.firstName} ${payment.user?.lastName} (£${Math.abs(Number(payment.amount))})`
          : payment.status === 'REFUNDED'
          ? `Refunded ${payment.user?.firstName} ${payment.user?.lastName} £${Math.abs(Number(payment.amount))}`
          : payment.status === 'VOIDED'
          ? `Payment voided for ${payment.user?.firstName} ${payment.user?.lastName} (£${Math.abs(Number(payment.amount))})`
          : `Payment failed for ${payment.user?.firstName} ${payment.user?.lastName} (£${payment.amount})`,
        // For now, always show Sporting U as the routed entity label in activity
        detail: `Sporting U • ${ukDateTime(payment.createdAt)}`,
        timestamp: payment.createdAt,
        amount: `£${payment.amount}`,
        status: payment.status,
        userId: payment.userId
      })),
      ...recentSignups.map((user: any) => ({
        type: 'signup',
        icon: 'UserPlus',
        color: 'text-blue-600',
        message: `${user.firstName} ${user.lastName} signed up`,
        detail: `${user.memberships[0]?.membershipType || 'No membership'} • ${ukDateTime(user.createdAt)}`,
        timestamp: user.createdAt,
        amount: null,
        status: 'NEW',
        userId: user.id
      })),
      ...recentMembershipChanges.map((membership: any) => ({
        type: 'membership_change',
        icon: 'TrendingUp',
        color: 'text-purple-600',
        message: `${membership.user?.firstName} ${membership.user?.lastName} changed membership`,
        detail: `Now: ${membership.membershipType} (£${membership.monthlyPrice}) • ${ukDateTime(membership.updatedAt)}`,
        timestamp: membership.updatedAt,
        amount: `£${membership.monthlyPrice}`,
        status: 'UPDATED',
        userId: membership.userId
      })),
      ...recentSubscriptionChanges.map((subscription: any) => ({
        type: 'subscription_change',
        icon: subscription.status === 'CANCELLED' ? 'X' : subscription.status === 'ACTIVE' ? 'CheckCircle' : 'AlertTriangle',
        color: subscription.status === 'CANCELLED' ? 'text-red-600' 
              : subscription.status === 'ACTIVE' ? 'text-green-600' : 'text-yellow-600',
        message: `${subscription.user?.firstName} ${subscription.user?.lastName} subscription ${subscription.status.toLowerCase()}`,
        detail: `${subscription.membershipType} • ${ukDateTime(subscription.updatedAt)}`,
        timestamp: subscription.updatedAt,
        amount: null,
        status: subscription.status,
        userId: subscription.userId
      }))
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 15)

    // Calculate payment success rate
    const totalPaymentsLast30Days = await prisma.payment.count({
      where: { createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } }
    })
    
    const successfulPaymentsLast30Days = await prisma.payment.count({
      where: { 
        createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        status: 'CONFIRMED'
      }
    })

    const paymentSuccessRate = totalPaymentsLast30Days > 0 
      ? (successfulPaymentsLast30Days / totalPaymentsLast30Days) * 100 
      : 100

    // Calculate detailed routing metrics
    const totalPayments = await prisma.payment.count()
    const routedPayments = await prisma.payment.count({
      where: { 
        routedEntityId: { 
          not: "" 
        } 
      }
    })
    const actualRoutingEfficiency = totalPayments > 0 ? (routedPayments / totalPayments) * 100 : 100

    // Calculate average decision time
    const routingDecisions = await prisma.paymentRouting.aggregate({
      _avg: { decisionTimeMs: true }
    })

    // Get VAT positions for current state
    const vatPositions = await VATCalculationEngine.calculateVATPositions()

    // Get detailed customer data with payments and routing info
    const customers: any[] = lite ? [] : await prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      include: {
        memberships: {
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        subscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        payments: {
          where: { amount: { gt: 0 } },
          orderBy: [
            { processedAt: 'desc' },
            { createdAt: 'desc' }
          ],
          take: 5,
          include: {
            routedEntity: { select: { displayName: true } }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    })

    const familyParentIds = Array.from(
      new Set(
        customers
          .map((c: any) => c.memberships?.[0]?.familyGroupId)
          .filter((id: string | null | undefined): id is string => !!id)
      )
    )

    const parentUsers = familyParentIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: familyParentIds } },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            status: true,
            emergencyContact: true
            ,
            memberships: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: {
                membershipType: true,
                status: true,
                nextBillingDate: true,
                endDate: true,
                pendingPackageName: true,
                pendingPackageStart: true,
                pendingPackageEnd: true,
                pendingPackagePrice: true,
                pendingPackageCash: true,
                packageCashPaid: true
              }
            },
            subscriptions: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: {
                membershipType: true,
                status: true,
                nextBillingDate: true
              }
            }
          }
        })
      : []

    const parentById = new Map(parentUsers.map((p: any) => [p.id, p]))

    // Prefetch upcoming pause windows for all listed subscriptions
    const subIds = customers.map((c: any) => c.subscriptions?.[0]?.id).filter((x: any) => !!x)
    // This month's subscription invoices per member, for the "Unpaid" flag
    const monthInvoicePays = await prisma.payment.findMany({
      where: { userId: { in: customers.map((c: any) => c.id) }, stripeInvoiceId: { not: null }, createdAt: { gte: ukMonthStart() } },
      select: { userId: true, status: true, createdAt: true, stripeInvoiceId: true, failureReason: true }
    })
    const monthPaysByUser = new Map<string, typeof monthInvoicePays>()
    for (const p of monthInvoicePays) { const a = monthPaysByUser.get(p.userId) || []; a.push(p); monthPaysByUser.set(p.userId, a) }
    const upcomingWindows = subIds.length
      ? await (prisma as any).subscriptionPauseWindow.findMany({
          where: {
            subscriptionId: { in: subIds as string[] },
            OR: [
              { appliedPauseAt: null },
              { openEnded: true, closedAt: null }
            ]
          }
        })
      : []
    const winsBySubId: Record<string, any[]> = {}
    for (const w of upcomingWindows) {
      const key = (w as any).subscriptionId as string
      if (!winsBySubId[key]) winsBySubId[key] = []
      winsBySubId[key].push(w)
    }

    // Lifetime total paid per customer (all confirmed payments)
    const totals = await prisma.payment.groupBy({
      by: ['userId'],
      where: { status: 'CONFIRMED' },
      _sum: { amount: true }
    })
    const totalPaidByUser: Record<string, number> = {}
    for (const t of totals) {
      totalPaidByUser[t.userId] = Number(t._sum.amount || 0)
    }

    // Get total payments count for pagination
    const totalPaymentsCount = await prisma.payment.count({
      where: { amount: { gt: 0 } }
    })

    // Get recent payments with detailed info (first 50 for faster initial load)
    const payments = await prisma.payment.findMany({
      where: { amount: { gt: 0 } },
      orderBy: [
        { processedAt: 'desc' },
        { createdAt: 'desc' }
      ],
      take: 50,
      include: {
        user: { select: { firstName: true, lastName: true, email: true } },
        routedEntity: { select: { displayName: true } },
        routing: {
          select: {
            routingReason: true,
            confidence: true,
            routingMethod: true,
            thresholdDistance: true
          }
        }
      }
    })

    // 🔴 SEPARATE QUERY: Get ALL failed payments for To-Do list (no limit)
    // Exclude users with CANCELLED subscriptions (nothing to do for them)
    const allFailedPayments = await prisma.payment.findMany({
      where: { 
        status: 'FAILED',
        OR: [
          { failureReason: null },
          { failureReason: { notIn: ['DISMISSED_ADMIN', 'VOIDED_INVOICE'] } }
        ],
        user: {
          subscriptions: {
            some: { status: { notIn: ['CANCELLED'] } }
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { firstName: true, lastName: true, email: true } },
        routedEntity: { select: { displayName: true } },
        routing: {
          select: {
            routingReason: true,
            confidence: true,
            routingMethod: true,
            thresholdDistance: true
          }
        }
      }
    })

    // Build failed user/invoice lookup so "resolved" failures do not reappear months later.
    // We scope queries to failed users/invoices for performance.
    const failedUserIds = Array.from(new Set(allFailedPayments.map((p: any) => p.userId)))
    const failedInvoiceIds = new Set<string>()
    for (const p of allFailedPayments) {
      if (p.stripeInvoiceId) failedInvoiceIds.add(p.stripeInvoiceId)
      const invMatch = (p.description || '').match(/\[inv:([^\]]+)\]/)
      if (invMatch?.[1]) failedInvoiceIds.add(invMatch[1])
    }

    const recentConfirmedPayments = failedUserIds.length > 0
      ? await prisma.payment.findMany({
          where: {
            status: 'CONFIRMED',
            userId: { in: failedUserIds }
          },
          select: {
            userId: true,
            stripeInvoiceId: true,
            description: true,
            createdAt: true
          }
        })
      : []

    // Build a set of resolved invoice IDs and track LATEST confirmed payment per user
    const resolvedInvoiceIds = new Set<string>()
    const userLatestConfirmedDate: Record<string, Date> = {}
    
    for (const p of recentConfirmedPayments) {
      if (p.stripeInvoiceId) {
        resolvedInvoiceIds.add(p.stripeInvoiceId)
      }
      // Also extract invoice from description [inv:xxx]
      const invMatch = (p.description || '').match(/\[inv:([^\]]+)\]/)
      if (invMatch?.[1]) {
        resolvedInvoiceIds.add(invMatch[1])
      }
      // Track LATEST confirmed payment date per user
      if (!userLatestConfirmedDate[p.userId] || p.createdAt > userLatestConfirmedDate[p.userId]) {
        userLatestConfirmedDate[p.userId] = p.createdAt
      }
    }

    // Also resolve by local invoice state for parsed [inv:...] IDs.
    const closedInvoiceIds = new Set<string>()
    if (failedInvoiceIds.size > 0) {
      const localInvoices = await prisma.invoice.findMany({
        where: {
          stripeInvoiceId: { in: Array.from(failedInvoiceIds) },
          status: { in: ['paid', 'void'] }
        },
        select: { stripeInvoiceId: true }
      })
      for (const inv of localInvoices) closedInvoiceIds.add(inv.stripeInvoiceId)
    }

    // Filter out failed payments that have been resolved
    const unresolvedFailedPayments = allFailedPayments.filter((payment: any) => {
      // Check by invoice ID
      if (payment.stripeInvoiceId && resolvedInvoiceIds.has(payment.stripeInvoiceId)) {
        return false // Resolved
      }
      // Check by description invoice
      const invMatch = (payment.description || '').match(/\[inv:([^\]]+)\]/)
      if (invMatch?.[1] && resolvedInvoiceIds.has(invMatch[1])) {
        return false // Resolved
      }
      // Check local invoice state for parsed invoice IDs
      if (invMatch?.[1] && closedInvoiceIds.has(invMatch[1])) {
        return false // Resolved/voided in local invoice ledger
      }
      // Check if user has ANY confirmed payment AFTER this failure
      const latestConfirmed = userLatestConfirmedDate[payment.userId]
      if (latestConfirmed && latestConfirmed > payment.createdAt) {
        return false // User has paid successfully after this failure - resolved
      }
      return true // Still unresolved
    })

    // Best-effort enrichment of failure reasons for recent failed payments lacking a reason
    const enrichedFailureReasonById: Record<string, string> = {}
    const failedNeedingReason = payments.filter((p: any) => p.status === 'FAILED' && !p.failureReason).slice(0, 10)
    for (const p of failedNeedingReason) {
      try {
        const desc: string = p.description || ''
        const piMatch = desc.match(/\[pi:([^\]]+)\]/)
        const invMatch = desc.match(/\[inv:([^\]]+)\]/)
        let paymentIntentId: string | null = piMatch?.[1] || null
        // Resolve account-specific Stripe client for enrichment
        const sub = await prisma.subscription.findFirst({ where: { userId: p.userId }, orderBy: { createdAt: 'desc' } })
        const enrichStripe = getStripeClient((sub?.stripeAccountKey as StripeAccountKey) || (process.env.STRIPE_DEFAULT_ACCOUNT as StripeAccountKey) || 'AURAUP')
        if (!paymentIntentId && invMatch?.[1]) {
          const inv = await enrichStripe.invoices.retrieve(invMatch[1])
          paymentIntentId = (inv as any)?.payment_intent || null
        }
        if (!paymentIntentId) {
          // Fallback via Stripe customer: try to find a matching invoice around the payment time
          if (sub?.stripeCustomerId) {
            const list = await enrichStripe.invoices.list({ customer: sub.stripeCustomerId, limit: 5 })
            const candidate = list.data.find(i => (i.amount_due || 0) === Math.round(Number(p.amount) * 100))
            if (candidate) paymentIntentId = (candidate as any)?.payment_intent || null
          }
        }
        if (paymentIntentId) {
          const pi = await enrichStripe.paymentIntents.retrieve(paymentIntentId)
          const latestChargeId = (pi as any)?.latest_charge as string | undefined
          let declineCode: string | undefined
          let failureMessage: string | undefined
          if (latestChargeId) {
            const charge = await enrichStripe.charges.retrieve(latestChargeId)
            declineCode = (charge as any)?.decline_code || (charge as any)?.outcome?.reason || (charge as any)?.failure_code
            failureMessage = (charge as any)?.failure_message || (charge as any)?.outcome?.seller_message
          }
          const err = (pi as any)?.last_payment_error
          const piCode = err?.decline_code || err?.code
          const piMsg = err?.message as string | undefined
          const code = (declineCode || piCode || '').toString()
          const codeMap: Record<string, string> = {
            'insufficient_funds': 'Insufficient funds',
            'card_declined': 'Card declined',
            'expired_card': 'Card expired',
            'incorrect_cvc': 'Incorrect CVC',
            'incorrect_number': 'Incorrect card number',
            'authentication_required': 'Authentication required',
            'do_not_honor': 'Card issuer declined'
          }
          const reason = codeMap[code] || failureMessage || piMsg
          if (reason) enrichedFailureReasonById[p.id] = reason
        }
      } catch {}
    }

    // Identify incomplete signups (proration now, but initial payment not completed)
    // Criteria: subscription status in PENDING_PAYMENT/INCOMPLETE/INCOMPLETE_EXPIRED
    // and latest invoice not paid; no confirmed payments since subscription creation
    const rawIncompleteSubs = await prisma.subscription.findMany({
      where: { status: { in: ['PENDING_PAYMENT', 'INCOMPLETE', 'INCOMPLETE_EXPIRED'] } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        routedEntity: { select: { displayName: true } },
        invoices: { orderBy: { createdAt: 'desc' }, take: 1 }
      }
    })

    // If a user already has a real live Stripe subscription, do not show
    // "NO PAYMENT METHOD ATTACHED" based on stale placeholder rows.
    const usersWithRealLiveSubs = new Set(
      (
        await prisma.subscription.findMany({
          where: {
            status: { in: ['ACTIVE', 'TRIALING', 'PAUSED', 'PAST_DUE'] },
            stripeSubscriptionId: { startsWith: 'sub_' }
          },
          select: { userId: true }
        })
      ).map((s) => s.userId)
    )

    const incompleteToDos = [] as Array<{
      id: string
      customerName: string
      customerId: string
      amount: number
      routedToEntity: string
      routingReason: string
      timestamp: string
      status: string
      goCardlessId: string | null
      retryCount: number
      processingTime: number
      confidence: string
      membershipType: string
    }>

    const incompleteConfirmed = rawIncompleteSubs.length > 0
      ? await prisma.payment.findMany({
          where: { userId: { in: rawIncompleteSubs.map(x => x.userId) }, status: 'CONFIRMED' },
          select: { userId: true, createdAt: true }
        })
      : []
    for (const sub of rawIncompleteSubs) {
      if (usersWithRealLiveSubs.has(sub.userId)) continue
      const invoice = sub.invoices[0]
      // Include when there is no invoice yet OR invoice is not paid/void
      if (invoice && ['paid', 'void'].includes(invoice.status)) continue

      // Ensure no confirmed payment since subscription was created
      if (incompleteConfirmed.some(pp => pp.userId === sub.userId && pp.createdAt >= sub.createdAt)) continue

      const incId = invoice ? `INC_${invoice.id}` : `INC_SUB_${sub.id}`
      const amount = invoice ? Number(invoice.amount) : Number(sub.monthlyPrice || 0)
      const timestampIso = (invoice?.createdAt || sub.createdAt).toISOString()

      incompleteToDos.push({
        id: incId,
        customerName: `${sub.user.firstName} ${sub.user.lastName}`,
        customerId: sub.userId,
        amount,
        routedToEntity: sub.routedEntity?.displayName || 'Not Routed',
        routingReason: 'Prorated signup: initial payment not completed',
        timestamp: timestampIso,
        status: 'INCOMPLETE_SIGNUP',
        goCardlessId: null,
        retryCount: 0,
        processingTime: 0,
        confidence: 'MEDIUM',
        membershipType: sub.membershipType
      })
    }

    // Format the data for frontend
    const formattedCustomers = customers.map((customer: any) => {
      const membership = customer.memberships[0]
      const subscription = customer.subscriptions[0]
      const familyGroupId = membership?.familyGroupId || null
      const parent = familyGroupId ? parentById.get(familyGroupId) : null
      const confirmedPaymentsCount = customer.payments.filter((p: any) => p.status === 'CONFIRMED').length
      // Use subscription.nextBillingDate (updated by Stripe) instead of membership.nextBillingDate (static from creation)
      const nextBillingIso = subscription?.nextBillingDate 
        ? subscription.nextBillingDate.toISOString().split('T')[0] 
        : (membership?.nextBillingDate ? membership.nextBillingDate.toISOString().split('T')[0] : 'N/A')

      // Derive clear status with distinctions
      let derivedStatus = 'INACTIVE'
      if (subscription) {
        // Normalize TRIALING → ACTIVE for access
        derivedStatus = subscription.status === 'TRIALING' ? 'ACTIVE' : subscription.status || 'ACTIVE'
      } else if (membership && membership.status === 'PENDING_PAYMENT' && confirmedPaymentsCount === 0) {
        derivedStatus = 'PENDING_PAYMENT'
      } else if (membership) {
        derivedStatus = membership.status
      }

      // Offline/cash package members (no live sub + membership.endDate): status
      // derives from the package term — the raw row stays ACTIVE forever, which
      // used to make long-expired packages look live in the admin.
      const LIVE_SUB_STATUSES = ['ACTIVE', 'TRIALING', 'PAUSED', 'PAST_DUE']
      const isOfflinePackage = !(subscription && LIVE_SUB_STATUSES.includes(subscription.status)) && !!(membership as any)?.endDate
      const packageEnd = isOfflinePackage ? (membership as any).endDate.toISOString().split('T')[0] : null
      if (isOfflinePackage) {
        derivedStatus = (membership as any).endDate >= new Date() ? 'ACTIVE' : 'EXPIRED'
      }

      // Detect DD migration trials (no upfront payment, starts next billing)
      const billingDate = subscription?.nextBillingDate || membership?.nextBillingDate
      const startsOn = subscription && confirmedPaymentsCount === 0 && billingDate && billingDate > new Date()
        ? billingDate.toISOString().split('T')[0]
        : null

      // Determine last paid amount (most recent CONFIRMED payment)
      const lastConfirmedPayment = customer.payments.find((p: any) => p.status === 'CONFIRMED')
      const lastPaidAmount = lastConfirmedPayment ? Number(lastConfirmedPayment.amount) : null
      const ownEmergency = normalizeEmergencyContact(parseEmergencyContact(customer.emergencyContact))
      const parentEmergency = normalizeEmergencyContact(parseEmergencyContact(parent?.emergencyContact || null))
      const effectiveEmergency = {
        name: ownEmergency.name || parentEmergency.name || '',
        phone: ownEmergency.phone || parentEmergency.phone || '',
        relationship: ownEmergency.relationship || parentEmergency.relationship || '',
        addressInfo: {
          address: ownEmergency.addressInfo?.address || parentEmergency.addressInfo?.address || '',
          postcode: ownEmergency.addressInfo?.postcode || parentEmergency.addressInfo?.postcode || ''
        }
      }
      const effectivePhone = customer.phone || parent?.phone || 'N/A'

      // Build upcoming pause label from subscription.pauseWindows (if any)
      let pauseScheduleLabel: string | null = null
      const wins = subscription?.id ? (winsBySubId[subscription.id] || []) : []
      if (wins.length > 0) {
        // Filter for SCHEDULED (not yet applied) date-based windows
        const upcoming = wins.filter((w: any) => 
          w.status === 'SCHEDULED' && w.startDate && w.endDate
        )
        
        if (upcoming.length > 0) {
          // Sort by start date
          const sorted = [...upcoming].sort((a: any, b: any) => 
            new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
          )
          const first = sorted[0]
          const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
          
          const startDate = new Date(first.startDate)
          const endDate = new Date(first.endDate)
          
          const formatDateLabel = (d: Date) => `${monthNames[d.getMonth()]} ${d.getDate()}`
          
          pauseScheduleLabel = `${formatDateLabel(startDate)}–${formatDateLabel(endDate)}`
        } else {
          // Fallback for old month-based format
          const oldFormat = wins.filter((w: any) => 
            (w.appliedPauseAt == null) || (w.openEnded && !w.closedAt)
          )
          if (oldFormat.length > 0 && oldFormat[0].month && oldFormat[0].year) {
            const sorted = [...oldFormat].sort((a: any, b: any) => (a.year - b.year) || (a.month - b.month))
          const first = sorted[0]
          const last = sorted[sorted.length - 1]
          const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
          const firstLabel = `${monthNames[(first.month||1)-1]} ${first.year}`
            if (sorted.some((w: any) => w.openEnded && !w.closedAt)) {
            pauseScheduleLabel = `from ${firstLabel}`
          } else {
            const lastLabel = `${monthNames[(last.month||1)-1]} ${last.year}`
            pauseScheduleLabel = (first.year === last.year && first.month === last.month)
              ? firstLabel
              : `${firstLabel}–${lastLabel}`
            }
          }
        }
      }

      return {
        id: customer.id,
        account: (subscription?.stripeAccountKey as any) ?? null,
        stripeCustomerId: subscription?.stripeCustomerId || null,
        name: `${customer.firstName} ${customer.lastName}`,
        email: customer.email,
        phone: effectivePhone,
        dateOfBirth: customer.dateOfBirth ? customer.dateOfBirth.toISOString().split('T')[0] : null,
        pin: (customer as any).pin || null,
        membershipType: membership?.membershipType || 'None',
        status: derivedStatus,
        unpaidThisMonth: !isOfflinePackage && !!subscription && ['ACTIVE', 'TRIALING', 'PAST_DUE'].includes(subscription.status) && isUnpaidThisMonth(monthPaysByUser.get(customer.id) || []),
        subscriptionStatus: subscription?.status || 'NO_SUBSCRIPTION',
        membershipStatus: membership?.status || 'NO_MEMBERSHIP',
        cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd || false,
        joinDate: customer.createdAt.toISOString().split('T')[0],
        lastPayment: lastPaidAmount,
        totalPaid: totalPaidByUser[customer.id] ?? 0,
        routedEntity: customer.payments[0]?.routedEntity?.displayName || 'N/A',
        nextBilling: isOfflinePackage ? 'N/A' : nextBillingIso,
        packageEnd,
        packageCashPaid: (membership as any)?.packageCashPaid ?? null,
        pendingPackage: (membership as any)?.pendingPackageName ? {
          name: (membership as any).pendingPackageName,
          start: (membership as any).pendingPackageStart?.toISOString().split('T')[0] ?? null,
          end: (membership as any).pendingPackageEnd?.toISOString().split('T')[0] ?? null,
          price: (membership as any).pendingPackagePrice ?? null,
          cash: (membership as any).pendingPackageCash ?? null
        } : null,
        startsOn,
        pauseScheduleLabel,
        emergencyContact: effectiveEmergency,
        familyContext: {
          isChild: Boolean(familyGroupId && membership?.isPrimaryMember === false),
          familyGroupId,
          parentId: parent?.id || null,
          parentName: parent ? `${parent.firstName} ${parent.lastName}`.trim() : null,
          parentEmail: parent?.email || null,
          parentPhone: parent?.phone || null
        },
        accessHistory: {
          lastAccess: 'N/A',
          totalVisits: 0,
          avgWeeklyVisits: 0
        }
      }
    })

    const familyRows: any[] = lite ? [] : await prisma.membership.findMany({
      where: {
        familyGroupId: { not: null }
      },
      select: {
        familyGroupId: true,
        status: true,
        membershipType: true,
        nextBillingDate: true,
        isPrimaryMember: true,
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            status: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    })

    const parentMembershipRows = familyParentIds.length > 0
      ? await prisma.membership.findMany({
          where: {
            userId: { in: familyParentIds }
          },
          select: {
            userId: true,
            status: true,
            membershipType: true,
            nextBillingDate: true,
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                status: true
              }
            }
          },
          orderBy: { createdAt: 'desc' }
        })
      : []

    const familiesMap: Record<string, {
      familyId: string
      familyName: string
      parent: { id: string; name: string; email: string; phone: string }
      members: Array<{ id: string; name: string; email: string; phone: string; role: 'PARENT' | 'CHILD'; membershipType: string; membershipStatus: string; userStatus: string; nextBilling: string | null }>
    }> = {}

    for (const row of familyRows as any[]) {
      const fid = row.familyGroupId as string
      if (!fid) continue
      const parent = parentById.get(fid)
      if (!familiesMap[fid]) {
        const parentDisplayName = parent ? `${parent.firstName} ${parent.lastName}`.trim() : 'Unknown Parent'
        const fallbackLastName = parentDisplayName.split(' ').filter(Boolean).slice(-1)[0] || 'Family'
        const familyLastName = (parent?.lastName || '').trim() || fallbackLastName
        familiesMap[fid] = {
          familyId: fid,
          familyName: familyLastName ? `${familyLastName} Family` : `${parentDisplayName} Family`,
          parent: {
            id: parent?.id || fid,
            name: parentDisplayName,
            email: parent?.email || 'N/A',
            phone: parent?.phone || 'N/A'
          },
          members: []
        }
      }

      familiesMap[fid].members.push({
        id: row.user.id,
        name: `${row.user.firstName} ${row.user.lastName}`.trim(),
        email: row.user.email,
        phone: row.user.phone || parent?.phone || 'N/A',
        role: row.isPrimaryMember ? 'PARENT' : 'CHILD',
        membershipType: row.membershipType,
        membershipStatus: row.status,
        userStatus: row.user.status,
        nextBilling: row.nextBillingDate ? row.nextBillingDate.toISOString().split('T')[0] : null
      })
    }

    // Ensure parent memberships are visible in family groups (not just children)
    for (const row of parentMembershipRows as any[]) {
      const fid = row.userId as string
      if (!fid) continue
      const parent = parentById.get(fid)
      const parentDisplayName = parent ? `${parent.firstName} ${parent.lastName}`.trim() : `${row.user.firstName} ${row.user.lastName}`.trim()
      const familyLastName = (parent?.lastName || row.user.lastName || '').trim()

      if (!familiesMap[fid]) {
        familiesMap[fid] = {
          familyId: fid,
          familyName: familyLastName ? `${familyLastName} Family` : `${parentDisplayName} Family`,
          parent: {
            id: row.user.id,
            name: parentDisplayName,
            email: row.user.email || 'N/A',
            phone: row.user.phone || 'N/A'
          },
          members: []
        }
      }

      const alreadyIncluded = familiesMap[fid].members.some((m) => m.id === row.user.id)
      if (alreadyIncluded) continue

      familiesMap[fid].members.push({
        id: row.user.id,
        name: `${row.user.firstName} ${row.user.lastName}`.trim(),
        email: row.user.email,
        phone: row.user.phone || 'N/A',
        role: 'PARENT',
        membershipType: row.membershipType,
        membershipStatus: row.status,
        userStatus: row.user.status,
        nextBilling: row.nextBillingDate ? row.nextBillingDate.toISOString().split('T')[0] : null
      })
    }

    // Always include the primary account as a clickable row in each family group.
    // Some older records have child links but the parent membership row is not family-linked.
    for (const fid of Object.keys(familiesMap)) {
      const family = familiesMap[fid]
      const parent = parentById.get(fid)
      if (!parent) continue

      const alreadyHasParentRow = family.members.some((m) => m.id === parent.id)
      if (alreadyHasParentRow) continue

      const parentMembership = (parent as any).memberships?.[0]
      const parentSubscription = (parent as any).subscriptions?.[0]
      const parentSubscriptionStatus = parentSubscription?.status === 'TRIALING'
        ? 'ACTIVE'
        : parentSubscription?.status
      const parentNextBilling = parentMembership?.nextBillingDate || parentSubscription?.nextBillingDate || null

      family.members.push({
        id: parent.id,
        name: `${parent.firstName} ${parent.lastName}`.trim(),
        email: parent.email,
        phone: parent.phone || 'N/A',
        role: 'PARENT',
        membershipType: parentMembership?.membershipType || parentSubscription?.membershipType || '—',
        membershipStatus: parentMembership?.status || parentSubscriptionStatus || parent.status || 'ACTIVE',
        userStatus: parent.status || 'ACTIVE',
        nextBilling: parentNextBilling ? parentNextBilling.toISOString().split('T')[0] : null
      })
    }

    const families = Object.values(familiesMap)
      .map((family) => ({
        ...family,
        members: [...family.members].sort((a, b) => {
          if (a.role !== b.role) return a.role === 'PARENT' ? -1 : 1
          return a.name.localeCompare(b.name)
        }),
        membersCount: family.members.length
      }))
      .sort((a, b) => b.membersCount - a.membersCount)

    // Build incomplete signup todos for users with a pending membership but no subscription yet
    const membershipIncompleteToDos = [] as Array<{
      id: string
      customerName: string
      customerId: string
      amount: number
      routedToEntity: string
      routingReason: string
      timestamp: string
      status: string
      goCardlessId: string | null
      retryCount: number
      processingTime: number
      confidence: string
      membershipType: string
    }>

    const pendingNoSubIds = customers
      .filter(c => c.memberships[0]?.status === 'PENDING_PAYMENT' && !c.subscriptions[0] && !usersWithRealLiveSubs.has(c.id))
      .map(c => c.id)
    const pendingWithConfirmed = new Set(
      pendingNoSubIds.length > 0
        ? (await prisma.payment.groupBy({ by: ['userId'], where: { userId: { in: pendingNoSubIds }, status: 'CONFIRMED' } })).map(r => r.userId)
        : []
    )
    for (const c of customers) {
      const membership = c.memberships[0]
      const subscription = c.subscriptions[0]
      if (!membership) continue
      if (membership.status !== 'PENDING_PAYMENT') continue
      if (usersWithRealLiveSubs.has(c.id)) continue
      // Only include if there is no subscription record yet
      if (subscription) continue
      // Ensure no confirmed payments (any time)
      if (pendingWithConfirmed.has(c.id)) continue

      membershipIncompleteToDos.push({
        id: `INC_MEM_${membership.id}`,
        customerName: `${c.firstName} ${c.lastName}`,
        customerId: c.id,
        amount: Number(membership.monthlyPrice || 0),
        routedToEntity: 'Not Routed',
        routingReason: 'Prorated signup: no payment started',
        timestamp: membership.createdAt.toISOString(),
        status: 'INCOMPLETE_SIGNUP',
        goCardlessId: null,
        retryCount: 0,
        processingTime: 0,
        confidence: 'MEDIUM',
        membershipType: membership.membershipType
      })
    }

    // 🔴 Build To-Do items from UNRESOLVED failed payments (excludes ones with subsequent success)
    const todoItemsRaw = unresolvedFailedPayments.map((payment: any) => {
      const desc: string = payment.description || ''
      const subMatch = desc.match(/\[sub:([^\]]+)\]/)
      const invMatch = desc.match(/\[inv:([^\]]+)\]/)
      const monthKey = payment.createdAt.toISOString().slice(0,7)
      const key = invMatch?.[1]
        ? `INV:${invMatch[1]}`
        : (subMatch?.[1] ? `SUBMON:${subMatch[1]}:${monthKey}` : `USERMON:${payment.userId}:${monthKey}`)
      const invoiceId = invMatch?.[1] || null
      return {
        id: payment.id,
        customerName: `${payment.user.firstName} ${payment.user.lastName}`,
        customerId: payment.userId,
        amount: Number(payment.amount),
        routedToEntity: payment.routedEntity?.displayName || 'Not Routed',
        routingReason: payment.routing?.routingReason || 'Standard routing',
        timestamp: payment.createdAt.toISOString(),
        status: payment.status,
        failureReason: payment.failureReason || enrichedFailureReasonById[payment.id],
        goCardlessId: payment.goCardlessPaymentId || 'N/A',
        retryCount: payment.retryCount,
        processingTime: payment.routing?.decisionTimeMs || 0,
        confidence: payment.routing?.confidence || 'MEDIUM',
        membershipType: formattedCustomers.find((c: any) => c.id === payment.userId)?.membershipType || 'Unknown',
        _key: key,
        _invoiceId: invoiceId,
        _ts: payment.createdAt.getTime()
      }
    })

    // Group by USER ID (not invoice) - show only ONE failure per person (the most recent)
    const todoByUser: Record<string, typeof todoItemsRaw[number]> = {}
    for (const it of todoItemsRaw.sort((a, b) => b._ts - a._ts)) {
      // Only keep the most recent failure per user
      if (!todoByUser[it.customerId]) {
        todoByUser[it.customerId] = it
      }
    }

    // Transform to final format
    const paymentTodos = Object.values(todoByUser).map(item => {
      const { _key, _ts, _invoiceId, ...rest } = item
      return { ...rest, groupKey: _key, invoiceId: _invoiceId }
    })

    const payments_full = payments.map((payment: any) => ({
      id: payment.id,
      customerName: `${payment.user.firstName} ${payment.user.lastName}`,
      customerId: payment.userId,
      amount: Number(payment.amount),
      routedToEntity: payment.routedEntity?.displayName || 'Not Routed',
      routingReason: payment.routing?.routingReason || 'Standard routing',
      timestamp: payment.createdAt.toISOString(),
      status: payment.status,
      failureReason: payment.failureReason || enrichedFailureReasonById[payment.id],
      goCardlessId: payment.goCardlessPaymentId || 'N/A',
      retryCount: payment.retryCount,
      processingTime: payment.routing?.decisionTimeMs || 0,
      confidence: payment.routing?.confidence || 'MEDIUM',
      membershipType: formattedCustomers.find(c => c.id === payment.userId)?.membershipType || 'Unknown'
    }))

    const payments_todo = [
      ...paymentTodos,
      ...incompleteToDos,
      ...membershipIncompleteToDos
    ]

    // Fetch Stripe payouts aggregated across all accounts
    let lastPayout: any = null
    let nextPayout: any = null
    const payoutsByAccount: Record<string, { last?: number; pending?: number }> = {}
    try {
      const allAccounts: readonly StripeAccountKey[] = ALL_STRIPE_ACCOUNTS
      let totalLastAmount = 0
      let latestArrival = ''
      let totalPendingAmount = 0
      let pendingArrival: string | null = null

      await Promise.all(allAccounts.map(async (acct) => {
        try {
          const client = getStripeClient(acct)
          const paid = await client.payouts.list({ status: 'paid', limit: 1 })
          if (paid.data[0]) {
            const amt = Number(paid.data[0].amount) / 100
            totalLastAmount += amt
            payoutsByAccount[acct] = { ...payoutsByAccount[acct], last: amt }
            const d = new Date(paid.data[0].arrival_date * 1000).toISOString().split('T')[0]
            if (d > latestArrival) latestArrival = d
          }
          const pending = await client.payouts.list({ status: 'pending', limit: 1 })
          if (pending.data[0]) {
            const amt = Number(pending.data[0].amount) / 100
            totalPendingAmount += amt
            payoutsByAccount[acct] = { ...payoutsByAccount[acct], pending: amt }
            const d = new Date(pending.data[0].arrival_date * 1000).toISOString().split('T')[0]
            if (!pendingArrival || d < pendingArrival) pendingArrival = d
          } else {
            try {
              const bal = await client.balance.retrieve()
              const p = (bal.pending || []).reduce((s: number, b: any) => s + Number(b.amount || 0), 0)
              const amt = p / 100
              totalPendingAmount += amt
              if (amt > 0) payoutsByAccount[acct] = { ...payoutsByAccount[acct], pending: amt }
            } catch {}
          }
        } catch {}
      }))

      if (totalLastAmount !== 0) {
        lastPayout = { amount: totalLastAmount, currency: 'GBP', arrivalDate: latestArrival || null }
      }
      nextPayout = { amount: totalPendingAmount, currency: 'GBP', arrivalDate: pendingArrival }
    } catch (e) {
      // Non-fatal; payouts not available
    }

    // Per-account revenue from cached metrics
    const perAccountLastMonth: Record<string, number> = {}
    const perAccountThisMonth: Record<string, number> = {}
    try {
      const metricKeys = ALL_STRIPE_ACCOUNTS.flatMap(acct => [`metrics:ledger:lastMonthNet:${acct}`, `metrics:ledger:thisMonthNet:${acct}`])
      const metricRows = await prisma.systemSetting.findMany({ where: { key: { in: metricKeys } } })
      for (const acct of ALL_STRIPE_ACCOUNTS) {
        const settingLast = metricRows.find(r => r.key === `metrics:ledger:lastMonthNet:${acct}`)
        if (settingLast) {
          const parsed = JSON.parse(settingLast.value || '{}') as { amount?: number }
          if (parsed?.amount != null) perAccountLastMonth[acct] = Number(parsed.amount)
        }
        const settingThis = metricRows.find(r => r.key === `metrics:ledger:thisMonthNet:${acct}`)
        if (settingThis) {
          const parsed = JSON.parse(settingThis.value || '{}') as { amount?: number }
          if (parsed?.amount != null) perAccountThisMonth[acct] = Number(parsed.amount)
        }
      }
    } catch {}

    // Offline/cash package members finishing soon (<=30d) or already ended
    const pkgSoon = new Date(Date.now() + 30 * 86400000)
    const pkgMemberships = await prisma.membership.findMany({
      where: { endDate: { not: null, lte: pkgSoon }, status: 'ACTIVE' },
      include: { user: { select: { id: true, firstName: true, lastName: true, pin: true } } },
      orderBy: { endDate: 'asc' }
    })
    const packagesTodo: any[] = []
    const pkgUserIdsWithLiveSubs = new Set(
      (await prisma.subscription.findMany({
        where: { userId: { in: pkgMemberships.map(pm => pm.userId) }, status: { in: ['ACTIVE','TRIALING','PAUSED','PAST_DUE'] } },
        select: { userId: true }
      })).map(r => r.userId)
    )
    for (const pm of pkgMemberships) {
      if (pkgUserIdsWithLiveSubs.has(pm.userId)) continue // not an offline-package member
      const daysLeft = Math.ceil(((pm as any).endDate.getTime() - Date.now()) / 86400000)
      packagesTodo.push({
        customerId: pm.userId,
        customerName: `${(pm as any).user.firstName} ${(pm as any).user.lastName}`.replace(/\s+/g, ' ').trim(),
        packageName: pm.membershipType,
        endDate: (pm as any).endDate.toISOString().slice(0, 10),
        daysLeft,
        expired: daysLeft < 0,
        pin: (pm as any).user.pin || null
      })
    }

    return NextResponse.json({
      parityMode: useStripeLedger ? 'stripe_ledger' : 'db',
      build: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0,7) || null,
      totalCustomers,
      activeSubscriptions,
      monthlyRevenue: Number(monthlyRevenue._sum.amount) || 0,
      churnRate: Math.round(churnRate * 100) / 100,
      acquisitionRate: Math.round(acquisitionRate * 100) / 100,
      routingEfficiency: Math.round(actualRoutingEfficiency * 100) / 100,
      recentActivity: activities,
      vatStatus: vatPositions,
      customers: formattedCustomers,
      families,
      payments: payments_full,
      paymentsPagination: {
        page: 1,
        limit: 50,
        totalCount: totalPaymentsCount,
        hasMore: totalPaymentsCount > 50
      },
      payments_todo,
      packages_todo: packagesTodo,
      metrics: {
        // Strict Stripe-ledger parity when enabled
        totalRevenue: useStripeLedger ? (ledgerTotalNetAllTime || 0) : ((ledgerTotalNetAllTime ?? Number(totalRevenue._sum.amount)) || 0),
        monthlyRecurring: useStripeLedger ? (ledgerThisMonthNet || 0) : (Number(monthlyRevenue._sum.amount) || 0),
        monthlyRecurringLastMonth: useStripeLedger ? (ledgerLastMonthNet || 0) : (Number(lastMonthRevenue._sum.amount) || 0),
        monthlyRecurringPrevMonth: Number(prevMonthRevenue._sum.amount) || 0,
        churnRate: Math.round(churnRate * 100) / 100,
        acquisitionRate: Math.round(acquisitionRate * 100) / 100,
        avgLifetimeValue: totalCustomers > 0 ? Math.round((Number(totalRevenue._sum.amount) || 0) / totalCustomers) : 0,
        paymentSuccessRate: Math.round(paymentSuccessRate * 100) / 100,
        routingEfficiency: Math.round(actualRoutingEfficiency * 100) / 100,
        totalMembers: activeSubscriptions,
        payouts: {
          last: lastPayout,
          upcoming: nextPayout,
          byAccount: payoutsByAccount
        },
        perAccountLastMonth,
        perAccountThisMonth
      },
      // 🚀 NEW: Real business analytics by membership type
      analytics: {
        membershipCLV,
        membershipStats,
        acquisitionDetails: {
          thisMonth: thisMonthCustomers,
          lastMonth: lastMonthCustomers,
          growthRate: acquisitionRate
        },
        operationalMetrics: {
          autoRoutingRate: Math.round(actualRoutingEfficiency * 100) / 100,
          manualOverrideRate: Math.round((100 - actualRoutingEfficiency) * 100) / 100,
          avgDecisionTime: routingDecisions._avg.decisionTimeMs ? Math.round(routingDecisions._avg.decisionTimeMs / 1000 * 10) / 10 : 1.2
        }
      }
    })

  } catch (error) {
    console.error('Dashboard API error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch dashboard data' },
      { status: 500 }
    )
  }
} 