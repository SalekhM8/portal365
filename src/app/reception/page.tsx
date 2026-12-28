'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { signIn, signOut } from 'next-auth/react'
import PhotoCapture from '@/components/PhotoCapture'
import MemberPeek from '@/components/MemberPeek'

type Member = {
  id: string; name: string; photo: string | null
  plan: string | null; price: number; status: string
  packageEnd?: string | null
  lastVisit: string | null; checkedInToday: string | null
  blockedUntil?: string | null
  allowedDays?: string; outsidePlanDays?: string | null
  visits30?: number; visitsTotal?: number; offPlanVisits30?: number
  notes?: Array<{ id: string; text: string; authorName: string; createdAt: string }>
}
type Entry = { userId?: string; time: string; name: string; photo: string | null; status: string; plan?: string | null; outsidePlanDays?: string | null }

const PILL: Record<string, { label: string; sub: string; cls: string; dot: string }> = {
  ACTIVE:    { label: 'Active',        sub: 'Good to go',                           cls: 'bg-green-500/15 text-green-400',   dot: 'bg-green-600' },
  TRIALING:  { label: 'Active',        sub: 'Good to go',                           cls: 'bg-green-500/15 text-green-400',   dot: 'bg-green-600' },
  UNPAID:    { label: 'Unpaid',        sub: "This month's payment failed or was voided — take payment before they train", cls: 'bg-red-500/15 text-red-400', dot: 'bg-red-600' },
  PAST_DUE:  { label: 'Payment due',   sub: 'Let in — mention the failed payment',  cls: 'bg-amber-500/15 text-amber-400',   dot: 'bg-amber-500' },
  PAUSED:    { label: 'Paused',        sub: 'Membership is paused',                 cls: 'bg-white/15 text-ink2',     dot: 'bg-zinc-500' },
  CANCELLED: { label: 'Cancelled',     sub: 'No active membership',                 cls: 'bg-red-500/15 text-red-400',       dot: 'bg-red-600' },
  EXPIRED:   { label: 'Package ended', sub: 'Package term is over — renew at the desk', cls: 'bg-red-500/15 text-red-400',   dot: 'bg-red-600' },
  NONE:      { label: 'No membership', sub: 'Nothing on file',                      cls: 'bg-red-500/15 text-red-400',       dot: 'bg-red-600' },
}
const pill = (s: string) => PILL[s] || PILL.NONE
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const fmtDay = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const planLabel = (p: string | null) => (p || 'Unknown plan').replace(/^MIG_/, '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
const initials = (name: string) => name.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase()

function StatusPill({ status }: { status: string }) {
  const p = pill(status)
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${p.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${p.dot}`} />{p.label}
    </span>
  )
}

function Logo() {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/images/auralogo.png" alt="Aura" className="h-8 w-auto object-contain" />
}

export default function ReceptionPage() {
  const [authed, setAuthed] = useState<null | boolean>(null)
  const [tab, setTab] = useState<'checkin' | 'today'>('checkin')

  useEffect(() => {
    fetch('/api/auth/session').then(r => r.json()).then(s => {
      const role = s?.user?.role
      setAuthed(!!role && ['RECEPTIONIST', 'ADMIN', 'SUPER_ADMIN'].includes(role))
    }).catch(() => setAuthed(false))
  }, [])

  if (authed === null) return <main className="min-h-screen bg-canvas" />
  if (!authed) return <Login onDone={() => setAuthed(true)} />
  return (
    <main className="min-h-screen bg-canvas text-ink flex flex-col items-center px-6 py-5">
      <header className="w-full max-w-2xl flex items-center justify-between mb-10">
        <div className="flex items-center gap-3">
          <Logo />
          <div className="leading-tight">
            <p className="font-semibold tracking-tight">Tracker</p>
            <p className="text-xs text-muted">Reception</p>
          </div>
        </div>
        <div className="flex items-center rounded-xl bg-white/15/70 p-1">
          {(['checkin', 'today'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              className={`px-4 py-1.5 rounded-lg text-sm font-medium transition ${tab === t ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink2'}`}>
              {t === 'checkin' ? 'Check in' : 'Today'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4">
          <button onClick={() => fetch('/api/reception/unlock', { method: 'DELETE' })} title="Lock member details again now" className="text-sm text-muted hover:text-ink2 transition">Lock desk</button>
          <button onClick={() => signOut({ callbackUrl: '/reception' })} className="text-sm text-muted hover:text-ink2 transition">Sign out</button>
        </div>
      </header>
      {tab === 'checkin' ? <CheckIn /> : <Today />}
    </main>
  )
}

function Login({ onDone }: { onDone: () => void }) {
  const [u, setU] = useState(''); const [p, setP] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('')
    const email = u.includes('@') ? u.trim() : `${u.trim()}@portal365.local`
    const res = await signIn('credentials', { email, password: p, redirect: false })
    setBusy(false)
    if (res?.ok) onDone(); else setErr('That login didn’t work — check the username and password.')
  }
  return (
    <main className="min-h-screen bg-canvas flex items-center justify-center px-6">
      <form onSubmit={submit} className="w-full max-w-sm bg-surface border border-line rounded-2xl shadow-sm p-8">
        <Logo />
        <h1 className="text-2xl font-semibold tracking-tight text-ink mt-6">Tracker</h1>
        <p className="text-sm text-muted mt-1 mb-7">Sign in to the reception desk</p>
        <label className="block text-sm font-medium text-ink2 mb-1.5">Username</label>
        <input value={u} onChange={e => setU(e.target.value)} autoFocus
          className="w-full mb-4 h-12 px-3.5 rounded-xl border border-line text-ink outline-none focus:border-aura focus:ring-2 focus:ring-aura/30 transition" />
        <label className="block text-sm font-medium text-ink2 mb-1.5">Password</label>
        <input value={p} onChange={e => setP(e.target.value)} type="password"
          className="w-full mb-5 h-12 px-3.5 rounded-xl border border-line text-ink outline-none focus:border-aura focus:ring-2 focus:ring-aura/30 transition" />
        {err && <p className="text-sm text-red-400 bg-red-500/15 border border-red-500/30 rounded-lg px-3 py-2 mb-4">{err}</p>}
        <button disabled={busy} className="w-full h-12 rounded-xl bg-ink text-onink font-medium hover:bg-ink/90 active:scale-[0.99] transition disabled:opacity-50">
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}

function CheckIn() {
  const [pin, setPin] = useState('')
  const [member, setMember] = useState<Member | null>(null)
  const [results, setResults] = useState<Member[]>([])
  const [notFound, setNotFound] = useState(false)
  const [confirmed, setConfirmed] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [showCamera, setShowCamera] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const reset = useCallback(() => {
    setPin(''); setMember(null); setResults([]); setNotFound(false); setConfirmed(null); setSearch('')
  }, [])

  const lookup = useCallback(async (body: any) => {
    setBusy(true); setNotFound(false)
    const r = await fetch('/api/reception/lookup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json(); setBusy(false)
    const ms: Member[] = j.members || []
    if (ms.length === 1) { setMember(ms[0]); setResults([]) }
    else if (ms.length > 1) { setResults(ms); setMember(null) }
    else { setNotFound(true); setMember(null); setResults([]) }
  }, [])

  useEffect(() => { if (pin.length === 4) lookup({ pin }) }, [pin, lookup])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (document.activeElement === searchRef.current) return
      if (confirmed) return
      if (/^[0-9]$/.test(e.key) && !member && pin.length < 4) setPin(p => (p + e.key).slice(0, 4))
      else if (e.key === 'Backspace') { if (member) reset(); else setPin(p => p.slice(0, -1)) }
      else if (e.key === 'Escape') reset()
      else if (e.key === 'Enter' && member) doCheckin()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const doCheckin = async () => {
    if (!member || busy || member.blockedUntil) return
    setBusy(true)
    const r = await fetch('/api/reception/checkin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: member.id }) })
    const j = await r.json(); setBusy(false)
    if (j.success) {
      setConfirmed(j.checkedInAt)
      resetTimer.current && clearTimeout(resetTimer.current)
      resetTimer.current = setTimeout(reset, 2600)
    } else if (j.code === 'ALREADY_CHECKED_IN') {
      // server gate caught a race (e.g. just checked in on the kiosk) — flip the card to blocked
      setMember(m => m ? { ...m, checkedInToday: j.checkedInAt, blockedUntil: j.blockedUntil } : m)
    }
  }

  return (
    <div className="w-full max-w-2xl flex flex-col items-center">
      {!member && !confirmed && (
        <>
          <p className="text-sm text-muted mb-5">Ask the member for their 4-digit PIN</p>
          {/* PIN boxes */}
          <div className="flex gap-3 mb-3">
            {[0, 1, 2, 3].map(i => (
              <div key={i} className={`h-16 w-14 rounded-xl border-2 bg-surface grid place-items-center text-3xl font-semibold tabular-nums transition-colors ${pin[i] ? 'border-zinc-900 text-ink' : 'border-line text-ink2'}`}>
                {pin[i] || ''}
              </div>
            ))}
          </div>
          <div className="h-6 mb-2">
            {notFound && <p className="text-sm text-red-400">No member with that PIN — try again, or search by name below.</p>}
          </div>
          {/* keypad */}
          <div className="grid grid-cols-3 gap-2.5 w-full max-w-xs">
            {['1','2','3','4','5','6','7','8','9','clear','0','del'].map(k => (
              <button key={k}
                onClick={() => { if (k === 'clear') reset(); else if (k === 'del') setPin(p => p.slice(0, -1)); else if (pin.length < 4) setPin(p => p + k) }}
                className={`h-16 rounded-2xl transition active:scale-[0.96] ${/^\d$/.test(k)
                  ? 'bg-surface border border-line shadow-sm text-2xl font-medium text-ink hover:border-line'
                  : 'text-sm font-medium text-muted hover:text-ink2'}`}>
                {k === 'del' ? '⌫' : k === 'clear' ? 'Clear' : k}
              </button>
            ))}
          </div>
          {/* name fallback */}
          <div className="w-full max-w-xs mt-8">
            <input ref={searchRef} value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && search.trim().length >= 2) lookup({ name: search }) }}
              placeholder="Forgot PIN? Search name, then press Enter"
              className="w-full h-11 px-3.5 rounded-xl border border-line bg-surface text-sm text-ink placeholder:text-muted outline-none focus:border-aura focus:ring-2 focus:ring-aura/30 transition" />
          </div>
          {results.length > 1 && (
            <div className="w-full max-w-md mt-4 bg-surface border border-line rounded-2xl shadow-sm divide-y divide-zinc-100 overflow-hidden">
              {results.map(m => (
                <button key={m.id} onClick={() => { setMember(m); setResults([]) }}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/10 transition text-left">
                  <span className="h-9 w-9 rounded-full bg-white/10 grid place-items-center text-xs font-semibold text-muted shrink-0">{initials(m.name)}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block font-medium text-ink truncate">{m.name}</span>
                    <span className="block text-xs text-muted">{planLabel(m.plan)}</span>
                  </span>
                  <StatusPill status={m.status} />
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* member card */}
      {member && !confirmed && (
        <div className="w-full max-w-md mt-4 bg-surface border border-line rounded-2xl shadow-sm overflow-hidden animate-in">
          <div className="p-6">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 rounded-full bg-white/10 grid place-items-center text-lg font-semibold text-muted overflow-hidden shrink-0">
                {member.photo ? <img src={member.photo} alt="" className="h-full w-full object-cover" /> : initials(member.name)}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold tracking-tight text-ink truncate">{member.name}</h2>
                <p className="text-sm text-muted mt-0.5">{planLabel(member.plan)}{member.packageEnd ? ` · ends ${fmtDay(member.packageEnd)}` : (member.price ? ` · £${member.price}/mo` : '')}</p>
              </div>
              <StatusPill status={member.status} />
            </div>
            {member.notes && member.notes.length > 0 && (
              <div className="mt-4 rounded-xl bg-yellow-500/15 border border-yellow-500/30 px-4 py-3">
                <p className="text-xs font-semibold text-yellow-900 uppercase tracking-wide mb-1">Desk notes</p>
                {member.notes.map(n => (
                  <p key={n.id} className="text-sm text-yellow-900 leading-snug mt-1">
                    {n.text} <span className="text-yellow-400/70 text-xs">— {n.authorName}, {fmtDay(n.createdAt)}</span>
                  </p>
                ))}
              </div>
            )}
            {member.outsidePlanDays && !member.blockedUntil && (
              <div className="mt-4 rounded-xl bg-red-500/15 border border-red-500/30 px-4 py-3.5 flex items-start gap-3">
                <svg className="h-5 w-5 text-red-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                <div>
                  <p className="text-sm font-semibold text-red-900">Not a plan day — {planLabel(member.plan)} is {member.allowedDays}</p>
                  <p className="text-sm text-red-400 mt-0.5">
                    {member.offPlanVisits30 ? `${member.offPlanVisits30} off-plan visit${member.offPlanVisits30 === 1 ? '' : 's'} in the last 30 days. ` : ''}
                    Let them train only if they upgrade or pay for the session.
                  </p>
                </div>
              </div>
            )}
            {member.blockedUntil ? (
              <div className="mt-4 rounded-xl bg-amber-500/15 border border-amber-500/30 px-4 py-3.5 flex items-start gap-3">
                <svg className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                <div>
                  <p className="text-sm font-semibold text-amber-900">Already checked in · {fmtTime(member.checkedInToday || member.lastVisit || member.blockedUntil)}</p>
                  <p className="text-sm text-amber-400 mt-0.5">Can't check in again until {fmtTime(member.blockedUntil)}. They're either already in the gym, or they need their own membership.</p>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-white/10 border border-line px-4 py-3 flex items-center justify-between">
                <p className="text-sm text-muted">{pill(member.status).sub}</p>
                <button onClick={() => setShowCamera(true)} className="text-xs font-medium text-muted hover:text-ink underline shrink-0 ml-3">
                  {member.photo ? 'Retake photo' : 'Add photo'}
                </button>
                <p className="text-xs text-muted text-right">
                  {member.checkedInToday ? `Already in today · ${fmtTime(member.checkedInToday)}`
                    : member.lastVisit ? `Last visit ${fmtDay(member.lastVisit)}` : 'First visit'}
                  {typeof member.visits30 === 'number' && <><br />{member.visits30} visit{member.visits30 === 1 ? '' : 's'} in 30 days · {member.visitsTotal} total</>}
                </p>
              </div>
            )}
          </div>
          <div className="px-6 pb-6 flex gap-3">
            {member.blockedUntil ? (
              <button onClick={reset} className="h-12 flex-1 rounded-xl border border-line text-sm font-medium text-muted hover:bg-white/10 transition">Done</button>
            ) : (
              <>
                <button onClick={reset} className="h-12 px-5 rounded-xl border border-line text-sm font-medium text-muted hover:bg-white/10 transition">Cancel</button>
                <button onClick={doCheckin} disabled={busy}
                  className="h-12 flex-1 rounded-xl bg-ink text-onink font-medium hover:bg-ink/90 active:scale-[0.99] transition disabled:opacity-60">
                  {busy ? 'Checking in…' : 'Check in'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* confirmation */}
      {confirmed && member && (
        <div className="mt-20 flex flex-col items-center animate-in">
          <div className="h-20 w-20 rounded-full bg-green-500/15 grid place-items-center">
            <svg className="h-10 w-10 text-green-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-ink mt-5">You're in, {member.name.split(' ')[0]}</h2>
          <p className="text-sm text-muted mt-1">Checked in at {fmtTime(confirmed)}</p>
        </div>
      )}
      {showCamera && member && (
        <PhotoCapture userId={member.id} name={member.name} onClose={() => setShowCamera(false)}
          onSaved={(dataUrl) => setMember(m => m ? { ...m, photo: dataUrl } : m)} />
      )}
      <style jsx>{`.animate-in{animation:rise .22s ease-out}@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion: reduce){.animate-in{animation:none}}`}</style>
    </div>
  )
}

function Today() {
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const [data, setData] = useState<{ count: number; entries: Entry[] } | null>(null)
  const [windowH, setWindowH] = useState<number | null>(null)
  const [peek, setPeek] = useState<string | null>(null)
  const load = useCallback(() => {
    fetch(`/api/reception/attendance?date=${date}`).then(r => r.json()).then(setData).catch(() => {})
  }, [date])
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])
  const today = date === new Date().toLocaleDateString('sv-SE')
  const cutoff = windowH ? Date.now() - windowH * 3600_000 : null
  const shown = (data?.entries || []).filter(e => !cutoff || new Date(e.time).getTime() >= cutoff)
  return (
    <div className="w-full max-w-2xl">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-muted">{windowH ? `Checked in — last ${windowH}h` : today ? 'Checked in today' : `Attendance · ${date}`}</p>
          <p className="text-6xl font-semibold tracking-tight tabular-nums mt-1">{data ? shown.length : '—'}</p>
        </div>
        <input type="date" value={date} onChange={e => setDate(e.target.value)}
          className="h-10 px-3 rounded-xl border border-line bg-surface text-sm text-ink2 outline-none focus:border-aura" />
      </div>
      <div className="inline-flex items-center rounded-xl bg-white/15/70 p-1 mt-5 mb-5">
        {([[1, 'Last hour'], [2, '2h'], [3, '3h'], [null, 'All day']] as const).map(([h, label]) => (
          <button key={label} onClick={() => setWindowH(h as number | null)} disabled={!today && h !== null}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition ${windowH === h ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink2 disabled:opacity-30'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="bg-surface border border-line rounded-2xl shadow-sm divide-y divide-zinc-100 overflow-hidden">
        {shown.map((e, i) => (
          <div key={i} onClick={() => e.userId && setPeek(e.userId)} className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-white/10 transition">
            <span className="h-9 w-9 rounded-full bg-white/10 grid place-items-center text-xs font-semibold text-muted shrink-0">{initials(e.name)}</span>
            <span className="flex-1 min-w-0">
              <span className="block font-medium text-ink truncate">{e.name}</span>
              {e.outsidePlanDays && <span className="inline-flex items-center gap-1 mt-0.5 text-[11px] font-medium text-red-400 bg-red-500/15 border border-red-500/30 rounded-full px-2 py-0.5">Not a plan day · {planLabel(e.plan ?? null)}</span>}
            </span>
            <StatusPill status={e.status} />
            <span className="text-sm text-muted tabular-nums w-12 text-right">{fmtTime(e.time)}</span>
          </div>
        ))}
        {data && shown.length === 0 && <p className="text-sm text-muted text-center py-14">No check-ins {windowH ? `in the last ${windowH}h` : today ? 'yet today' : 'on this day'}.</p>}
      </div>
      {peek && <MemberPeek userId={peek} onClose={() => setPeek(null)} />}
    </div>
  )
}
