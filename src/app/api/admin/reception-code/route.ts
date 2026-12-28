import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { getStoredCodeHash, isValidCodeShape, setDeskCode } from '@/lib/desk-unlock'

const ADMINS = ['ADMIN', 'SUPER_ADMIN']
async function admin() {
  const session = await getServerSession(authOptions) as any
  return !!session?.user?.role && ADMINS.includes(session.user.role)
}

// GET -> { isSet }
export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  return NextResponse.json({ isSet: !!(await getStoredCodeHash()) })
}

// POST { code } -> replace the reception staff code (4–6 digits)
export async function POST(request: NextRequest) {
  if (!(await admin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { code } = await request.json().catch(() => ({}))
  if (!isValidCodeShape(code)) return NextResponse.json({ error: 'Code must be 4–6 digits' }, { status: 400 })
  await setDeskCode(code)
  return NextResponse.json({ success: true })
}
