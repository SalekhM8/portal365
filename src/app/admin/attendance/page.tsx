'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

type Entry = { userId?: string; time: string; name: string; status: string; plan?: string | null; outsidePlanDays?: string | null }
const planLabel = (p: string | null | undefined) => (p || '—').replace(/^MIG_/, '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
const badge = (s: string) =>
  s === 'ACTIVE' || s === 'TRIALING' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
  : s === 'PAST_DUE' ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
  : 'bg-slate-500/15 text-slate-400 border-slate-500/30'

export default function AdminAttendancePage() {
  const router = useRouter()
  const [date, setDate] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const [data, setData] = useState<{ count: number; entries: Entry[] } | null>(null)
  const [denied, setDenied] = useState(false)
  const [windowH, setWindowH] = useState<number | null>(null)
  const [showCode, setShowCode] = useState(false)
  const [newCode, setNewCode] = useState('')
  const [newCode2, setNewCode2] = useState('')
  const [codeBusy, setCodeBusy] = useState(false)
  const [codeMsg, setCodeMsg] = useState('')
  const saveCode = async (e: React.FormEvent) => {
    e.preventDefault()
    if (codeBusy || newCode.length < 4 || newCode !== newCode2) return
    setCodeBusy(true); setCodeMsg('')
    const r = await fetch('/api/admin/reception-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: newCode }) })
    const j = await r.json().catch(() => ({}))
    setCodeBusy(false)
    if (r.ok && j.success) { setCodeMsg('Saved — the tablet now asks for the new code.'); setNewCode(''); setNewCode2('') }
    else setCodeMsg(j.error || 'Could not save the code')
  }

  const load = useCallback(() => {
    fetch(`/api/reception/attendance?date=${date}`).then(async r => {
      if (r.status === 403 || r.status === 401) { setDenied(true); return }
      setData(await r.json())
    }).catch(() => {})
  }, [date])
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t) }, [load])

  if (denied) return <main className="min-h-screen bg-canvas text-muted grid place-items-center">Admin access required</main>
  const today = date === new Date().toLocaleDateString('sv-SE')
  const cutoff = windowH ? Date.now() - windowH * 3600_000 : null
  const shown = (data?.entries || []).filter(e => !cutoff || new Date(e.time).getTime() >= cutoff)
  return (
    <main className="min-h-screen bg-canvas text-ink px-6 py-8">
      <div className="max-w-3xl mx-auto">
        <button onClick={() => router.push('/admin')} className="text-ink/45 hover:text-ink text-sm mb-6">← Back to admin</button>
        <div className="flex items-end justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Attendance</h1>
            <p className="text-ink/45 text-sm mt-1">{windowH ? `Last ${windowH}h` : today ? 'Today' : date} · <span className="text-ink font-semibold">{data ? shown.length : '—'} checked in</span></p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setShowCode(v => !v)} className="h-[38px] px-3.5 rounded-2xl border border-line bg-white/[.06] text-sm text-ink2 hover:bg-white/10 hover:text-ink transition">Desk code</button>
            <input type="date" value={date} onChange={e => setDate(e.target.value)}
              className="bg-white/[.06] border border-line rounded-2xl px-3 py-2 text-sm [color-scheme:dark]" />
          </div>
        </div>
        {showCode && (
          <form onSubmit={saveCode} className="glass rounded-2xl p-4 mb-5 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <p className="text-sm font-semibold">Reception desk code</p>
              <p className="text-xs text-muted mt-0.5">Staff enter this on the tablet to open a member's card (address, phone, PIN, notes). 4–6 digits. Asked every time a card is opened.</p>
            </div>
            <input inputMode="numeric" pattern="[0-9]*" maxLength={6} value={newCode} onChange={e => setNewCode(e.target.value.replace(/\D/g, ''))} placeholder="New code"
              className="h-10 w-32 rounded-xl border border-line bg-white/[.06] px-3 text-sm tracking-[.3em] text-ink placeholder:tracking-normal placeholder:text-muted outline-none focus:border-aura" />
            <input inputMode="numeric" pattern="[0-9]*" maxLength={6} value={newCode2} onChange={e => setNewCode2(e.target.value.replace(/\D/g, ''))} placeholder="Repeat"
              className="h-10 w-32 rounded-xl border border-line bg-white/[.06] px-3 text-sm tracking-[.3em] text-ink placeholder:tracking-normal placeholder:text-muted outline-none focus:border-aura" />
            <button type="submit" disabled={codeBusy || newCode.length < 4 || newCode !== newCode2} className="h-10 px-4 rounded-xl bg-ink text-onink text-sm font-semibold disabled:opacity-40">{codeBusy ? 'Saving…' : 'Save code'}</button>
            {codeMsg && <p className={`w-full text-xs ${codeMsg.startsWith('Saved') ? 'text-emerald-400' : 'text-red-400'}`}>{codeMsg}</p>}
          </form>
        )}
        <div className="flex gap-1.5 mb-5">
          {([[1, 'Last hour'], [2, 'Last 2h'], [3, 'Last 3h'], [null, 'All day']] as const).map(([h, label]) => (
            <button key={label} onClick={() => setWindowH(h as number | null)} disabled={!today && h !== null}
              className={`px-3 py-1 rounded-full text-xs border transition ${windowH === h ? 'bg-ink text-onink border-ink' : 'text-muted border-line hover:text-ink disabled:opacity-30'}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="space-y-1.5">
          {shown.map((e, i) => (
            <div key={i} onClick={() => e.userId && router.push(`/admin?tab=customers&customer=${e.userId}`)} title="Open member summary" className="flex items-center gap-4 px-4 py-3 rounded-2xl bg-white/[0.04] border border-ink/[0.07] cursor-pointer hover:bg-white/10/[0.07]">
              <span className="text-ink/45 text-sm tabular-nums w-12">{new Date(e.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
              <span className="flex-1 min-w-0">
                <span className="block truncate">{e.name}</span>
                {e.outsidePlanDays && <span className="text-[11px] text-red-400 bg-red-500/15 border border-red-500/30 rounded px-1.5 py-0.5">Not a plan day · {planLabel(e.plan)}</span>}
              </span>
              <span className={`text-xs px-2 py-0.5 rounded border ${badge(e.status)}`}>{e.status}</span>
            </div>
          ))}
          {data && shown.length === 0 && <p className="text-ink/25 text-center py-16">No check-ins {windowH ? `in the last ${windowH}h` : today ? 'yet today' : 'on this day'}</p>}
        </div>
      </div>
    </main>
  )
}
