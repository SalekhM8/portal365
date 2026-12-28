import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { CHECKIN_BLOCK_MS } from '@/lib/checkin'
import { effectiveMemberStatus, isUnpaidThisMonth, ukMonthStart } from '@/lib/member-status'
import { outsidePlanDays, planAccessDays, planAllowedWeekdays, ukWeekday } from '@/lib/plan-access'

const ALLOWED = ['RECEPTIONIST', 'ADMIN', 'SUPER_ADMIN']

// POST { pin } or { name } -> member card for the reception screen.
// Deliberately returns ONLY what the desk needs (no payments, no contact details).
export async function POST(request: NextRequest) {
  const session = await getServerSession(authOptions) as any
  if (!session?.user?.role || !ALLOWED.includes(session.user.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const { pin, name } = await request.json().catch(() => ({}))

  let users: any[] = []
  if (pin && /^\d{4}$/.test(String(pin))) {
    const u = await prisma.user.findUnique({ where: { pin: String(pin) } })
    if (u) users = [u]
  } else if (name && String(name).trim().length >= 2) {
    const q = String(name).trim()
    const words = q.split(/\s+/)
    // single word -> match either field; multi-word ("suffian elahi") ->
    // also match first+last across words in either order
    const or: any[] = [
      { firstName: { contains: q, mode: 'insensitive' } },
      { lastName: { contains: q, mode: 'insensitive' } },
    ]
    if (words.length >= 2) {
      const a = words[0], b = words.slice(1).join(' ')
      or.push(
        { AND: [{ firstName: { contains: a, mode: 'insensitive' } }, { lastName: { contains: b, mode: 'insensitive' } }] },
        { AND: [{ firstName: { contains: b, mode: 'insensitive' } }, { lastName: { contains: a, mode: 'insensitive' } }] },
      )
    }
    users = await prisma.user.findMany({ where: { role: 'CUSTOMER', OR: or }, take: 8 })
  } else {
    return NextResponse.json({ error: 'Provide a 4-digit pin or a name' }, { status: 400 })
  }
  if (users.length === 0) return NextResponse.json({ members: [] })

  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0)
  const members = []
  for (const u of users) {
    const sub = await prisma.subscription.findFirst({ where: { userId: u.id }, orderBy: { updatedAt: 'desc' } })
    const membership = await prisma.membership.findFirst({ where: { userId: u.id }, orderBy: { updatedAt: 'desc' } })
    const lastCheckin = await prisma.accessLog.findFirst({
      where: { userId: u.id, accessMethod: 'PIN_RECEPTION' },
      orderBy: { accessTime: 'desc' },
    })
    const todayCheckin = lastCheckin && lastCheckin.accessTime >= startOfDay ? lastCheckin : null
    const monthPays = await prisma.payment.findMany({ where: { userId: u.id, stripeInvoiceId: { not: null }, createdAt: { gte: ukMonthStart() } }, select: { status: true, createdAt: true, stripeInvoiceId: true, failureReason: true } })
    const { status, isOfflinePackage } = effectiveMemberStatus(sub, membership, { unpaidThisMonth: isUnpaidThisMonth(monthPays) })
    const plan = membership?.membershipType || sub?.membershipType || null
    // How often they come, and how often on days their plan doesn't cover (last 30 days)
    const since30 = new Date(Date.now() - 30 * 24 * 3600 * 1000)
    const recent = await prisma.accessLog.findMany({ where: { userId: u.id, accessMethod: 'PIN_RECEPTION', accessTime: { gte: since30 } }, select: { accessTime: true } })
    const allowed = planAllowedWeekdays(plan)
    const offPlanVisits30 = allowed ? recent.filter(r => !allowed.includes(ukWeekday(r.accessTime))).length : 0
    const visitsTotal = await prisma.accessLog.count({ where: { userId: u.id, accessMethod: 'PIN_RECEPTION' } })
    const notes = await prisma.memberNote.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' }, take: 3, select: { id: true, text: true, authorName: true, createdAt: true } })
    members.push({
      id: u.id,
      name: `${u.firstName} ${u.lastName}`.replace(/\s+/g, ' ').trim(),
      photo: u.profileImage || null,
      // PIN deliberately not returned here: the check-in screen is public-facing. Staff see it on the locked member card.
      plan,
      price: Number(sub?.monthlyPrice ?? membership?.monthlyPrice ?? 0),
      status,
      allowedDays: planAccessDays(plan),
      outsidePlanDays: outsidePlanDays(plan),
      visits30: recent.length,
      visitsTotal,
      offPlanVisits30,
      notes: notes.map(n => ({ id: n.id, text: n.text, authorName: n.authorName, createdAt: n.createdAt.toISOString() })),
      packageEnd: isOfflinePackage ? membership!.endDate!.toISOString() : null,
      lastVisit: lastCheckin ? lastCheckin.accessTime.toISOString() : null,
      checkedInToday: todayCheckin ? todayCheckin.accessTime.toISOString() : null,
      // set when the last check-in is inside the block window — UIs hard-block
      blockedUntil: lastCheckin && (Date.now() - lastCheckin.accessTime.getTime()) < CHECKIN_BLOCK_MS
        ? new Date(lastCheckin.accessTime.getTime() + CHECKIN_BLOCK_MS).toISOString() : null,
    })
  }
  return NextResponse.json({ members })
}
