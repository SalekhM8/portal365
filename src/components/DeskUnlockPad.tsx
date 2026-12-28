'use client'

import { useEffect, useState } from 'react'

/** Staff code pad shown in place of member details while the desk is locked. */
export default function DeskUnlockPad({ onUnlocked, onCancel }: { onUnlocked: () => void; onCancel?: () => void }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (c: string) => {
    if (busy || c.length < 4) return
    setBusy(true); setErr('')
    const r = await fetch('/api/reception/unlock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (r.ok && j.success) { setCode(''); onUnlocked() }
    else { setCode(''); setErr(j.error || 'Wrong code') }
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) setCode(c => (c + e.key).slice(0, 6))
      else if (e.key === 'Backspace') setCode(c => c.slice(0, -1))
      else if (e.key === 'Enter') submit(code)
      else if (e.key === 'Escape' && onCancel) onCancel()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  return (
    <div className="flex flex-col items-center text-center py-2" onClick={e => e.stopPropagation()}>
      <p className="text-xs font-semibold uppercase tracking-[.12em] text-muted">Staff only</p>
      <h3 className="mt-1 text-lg font-semibold tracking-tight">Enter the desk code</h3>
      <p className="mt-1 text-sm text-muted max-w-[260px]">Member details stay locked until a staff member enters the code. It is asked every time a card is opened.</p>
      <div className="mt-5 flex gap-2" aria-label="code">
        {Array.from({ length: Math.max(4, code.length) }).map((_, i) => (
          <div key={i} className={`h-3 w-3 rounded-full transition-colors ${code[i] ? 'bg-ink' : 'bg-white/20'}`} />
        ))}
      </div>
      {err && <p className="mt-3 text-sm text-red-400">{err}</p>}
      <div className="mt-5 grid grid-cols-3 gap-2 w-full max-w-[240px]">
        {['1','2','3','4','5','6','7','8','9','del','0','go'].map(k => (
          <button key={k} type="button" disabled={busy}
            onClick={() => { if (k === 'del') setCode(c => c.slice(0, -1)); else if (k === 'go') submit(code); else setCode(c => (c + k).slice(0, 6)) }}
            className={`h-14 rounded-2xl text-xl font-semibold transition active:scale-[.97] disabled:opacity-50 ${k === 'go' ? 'bg-ink text-onink text-sm' : 'bg-white/10 text-ink hover:bg-white/15'}`}>
            {k === 'del' ? '⌫' : k === 'go' ? 'Unlock' : k}
          </button>
        ))}
      </div>
      {onCancel && <button type="button" onClick={onCancel} className="mt-4 text-sm text-muted hover:text-ink">Cancel</button>}
    </div>
  )
}
