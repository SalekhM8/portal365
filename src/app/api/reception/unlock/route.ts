import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { attachUnlockCookie, attemptUnlock, clearUnlockCookie, isUnlocked, isValidCodeShape } from '@/lib/desk-unlock'

const ALLOWED = ['RECEPTIONIST', 'ADMIN', 'SUPER_ADMIN']
async function staff() {
  const session = await getServerSession(authOptions) as any
  return !!session?.user?.role && ALLOWED.includes(session.user.role)
}

// GET -> { unlocked }
export async function GET(request: NextRequest) {
  if (!(await staff())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  return NextResponse.json({ unlocked: isUnlocked(request) })
}

// POST { code } -> sets the unlock cookie for UNLOCK_MINUTES
export async function POST(request: NextRequest) {
  if (!(await staff())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { code } = await request.json().catch(() => ({}))
  if (!isValidCodeShape(code)) return NextResponse.json({ error: 'Enter the 4–6 digit staff code' }, { status: 400 })
  const r = await attemptUnlock(code)
  if (r.ok) return attachUnlockCookie(NextResponse.json({ success: true }))
  if (r.reason === 'NOT_SET') return NextResponse.json({ error: 'No staff code has been set yet — an admin needs to set one', code: r.reason }, { status: 409 })
  if (r.reason === 'LOCKED_OUT') return NextResponse.json({ error: `Too many wrong codes — try again in ${Math.ceil((r.retryInSec || 0) / 60)} min`, code: r.reason, retryInSec: r.retryInSec }, { status: 429 })
  return NextResponse.json({ error: `Wrong code${r.attemptsLeft !== undefined ? ` — ${r.attemptsLeft} ${r.attemptsLeft === 1 ? 'try' : 'tries'} left` : ''}`, code: r.reason, attemptsLeft: r.attemptsLeft }, { status: 401 })
}

// DELETE -> lock the desk again now
export async function DELETE(request: NextRequest) {
  if (!(await staff())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  return clearUnlockCookie(NextResponse.json({ success: true }))
}
