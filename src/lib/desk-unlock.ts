import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

/**
 * Desk unlock: the reception tablet stays signed in all day, so member details
 * (address, phone, PIN, notes…) sit behind a short staff code as a second step.
 *
 * - The code is stored hashed in system_settings (`reception:unlock_code`).
 * - A correct code sets a signed, httpOnly cookie that expires after UNLOCK_MINUTES.
 *   The cookie only needs to outlive one open card: the member panel relocks
 *   (DELETE /api/reception/unlock) when it closes, so the code is asked for every card.
 * - Routes that reveal member details call `requireDeskUnlock(request)` and return
 *   423 Locked when the cookie is missing or expired. The UI then shows the code pad.
 */
export const DESK_CODE_KEY = 'reception:unlock_code'
export const DESK_FAILS_KEY = 'reception:unlock_fails'
export const UNLOCK_COOKIE = 'desk_unlock'
export const UNLOCK_MINUTES = 3
export const MAX_FAILS = 5
export const LOCKOUT_MINUTES = 5

const secret = () => process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET || ''

export const isValidCodeShape = (code: unknown): code is string => typeof code === 'string' && /^\d{4,6}$/.test(code)

export function hashCode(code: string): string {
  const salt = randomBytes(16).toString('hex')
  return `scrypt$${salt}$${scryptSync(code, salt, 32).toString('hex')}`
}

export function codeMatches(code: string, stored: string): boolean {
  const [algo, salt, hex] = stored.split('$')
  if (algo !== 'scrypt' || !salt || !hex) return false
  const a = scryptSync(code, salt, 32)
  const b = Buffer.from(hex, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

export function signUnlock(expMs: number, key = secret()): string {
  const sig = createHmac('sha256', key).update(String(expMs)).digest('base64url')
  return `${expMs}.${sig}`
}

export function verifyUnlock(token: string | undefined | null, now = Date.now(), key = secret()): boolean {
  if (!token || !key) return false
  const [expStr, sig] = token.split('.')
  const exp = Number(expStr)
  if (!Number.isFinite(exp) || !sig || exp <= now) return false
  const expected = createHmac('sha256', key).update(String(exp)).digest('base64url')
  const a = Buffer.from(sig), b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

export const isUnlocked = (request: NextRequest) => verifyUnlock(request.cookies.get(UNLOCK_COOKIE)?.value)

const BYPASS_ROLES = ['ADMIN', 'SUPER_ADMIN']

/**
 * 423 response for a locked desk, or null when the caller may proceed.
 * Admins signed in with their own password (the admin dashboard also calls the photo route)
 * are not asked for the desk code; the shared tablet signs in as RECEPTIONIST and always is.
 */
export function requireDeskUnlock(request: NextRequest, role?: string | null): NextResponse | null {
  if (role && BYPASS_ROLES.includes(role)) return null
  if (isUnlocked(request)) return null
  return NextResponse.json({ error: 'Desk locked — enter the staff code', code: 'DESK_LOCKED' }, { status: 423 })
}

export function attachUnlockCookie(res: NextResponse, now = Date.now()): NextResponse {
  const exp = now + UNLOCK_MINUTES * 60_000
  res.cookies.set(UNLOCK_COOKIE, signUnlock(exp), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: UNLOCK_MINUTES * 60,
  })
  return res
}

export function clearUnlockCookie(res: NextResponse): NextResponse {
  res.cookies.set(UNLOCK_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 0 })
  return res
}

// ── storage ───────────────────────────────────────────────────────────────────
export async function getStoredCodeHash(): Promise<string | null> {
  const row = await prisma.systemSetting.findUnique({ where: { key: DESK_CODE_KEY } })
  return row?.value || null
}

export async function setDeskCode(code: string): Promise<void> {
  await prisma.systemSetting.upsert({
    where: { key: DESK_CODE_KEY },
    create: { key: DESK_CODE_KEY, value: hashCode(code), category: 'reception', description: 'Hashed staff code that unlocks member details on the reception tablet' },
    update: { value: hashCode(code) },
  })
  await prisma.systemSetting.deleteMany({ where: { key: DESK_FAILS_KEY } })
}

type Fails = { count: number; until?: number }
async function readFails(): Promise<Fails> {
  const row = await prisma.systemSetting.findUnique({ where: { key: DESK_FAILS_KEY } })
  try { return row ? JSON.parse(row.value) : { count: 0 } } catch { return { count: 0 } }
}
async function writeFails(f: Fails) {
  await prisma.systemSetting.upsert({ where: { key: DESK_FAILS_KEY }, create: { key: DESK_FAILS_KEY, value: JSON.stringify(f), category: 'reception' }, update: { value: JSON.stringify(f) } })
}

export type AttemptResult = { ok: true } | { ok: false; reason: 'NOT_SET' | 'LOCKED_OUT' | 'WRONG'; retryInSec?: number; attemptsLeft?: number }

/** Check a code, with a lockout after MAX_FAILS wrong tries. */
export async function attemptUnlock(code: string, now = Date.now()): Promise<AttemptResult> {
  const stored = await getStoredCodeHash()
  if (!stored) return { ok: false, reason: 'NOT_SET' }
  const fails = await readFails()
  if (fails.until && fails.until > now) return { ok: false, reason: 'LOCKED_OUT', retryInSec: Math.ceil((fails.until - now) / 1000) }
  if (codeMatches(code, stored)) {
    if (fails.count) await prisma.systemSetting.deleteMany({ where: { key: DESK_FAILS_KEY } })
    return { ok: true }
  }
  const count = (fails.until && fails.until <= now ? 0 : fails.count) + 1
  if (count >= MAX_FAILS) {
    await writeFails({ count: 0, until: now + LOCKOUT_MINUTES * 60_000 })
    return { ok: false, reason: 'LOCKED_OUT', retryInSec: LOCKOUT_MINUTES * 60 }
  }
  await writeFails({ count })
  return { ok: false, reason: 'WRONG', attemptsLeft: MAX_FAILS - count }
}
