"use client"

import Image from "next/image"
import Link from "next/link"
import { useState } from "react"
import { ArrowRight, Menu, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogTrigger,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog"
import { useClasses, usePlansByBusiness } from "@/hooks/use-dashboard-data"

const businesses = [
  {
    id: 'aura_mma',
    name: 'Aura MMA',
    kicker: 'Adults & kids',
    headline: 'BJJ · MMA · Striking · Wrestling',
    description: 'Professional fighters and coaches, a national-champion wrestling coach, and a world-class strength and conditioning floor.',
    offerings: ['World class grappling', 'Elite level striking coaching', 'Professional MMA fighters and coaches', 'National Champions Wrestling coach', 'World class Strength and Conditioning Facility'],
  },
  {
    id: 'aura_womens',
    name: "Women's Striking Classes",
    kicker: 'Women only',
    headline: 'Women-only Muay Thai',
    description: 'Technique-focused classes led by a qualified female instructor, in a women-only space.',
    offerings: ['Muay Thai Only', 'Women-Only Classes', 'Qualified Female Instructor', 'Technique-Focused Training'],
  },
]

export default function Home() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [timetableOpen, setTimetableOpen] = useState(false)
  const { classes: classesData, isLoading: loadingClasses } = useClasses()
  const { plans: auraPlans } = usePlansByBusiness('aura_mma')
  const { plans: womensPlans } = usePlansByBusiness('aura_womens')
  const classes = classesData.length > 0 ? classesData : getFallbackTimetable()
  const plansByBusiness: Record<string, any[]> = { aura_mma: auraPlans, aura_womens: womensPlans }
  const allPlans = [...auraPlans, ...womensPlans]
  const fromPrice = allPlans.length ? Math.min(...allPlans.map((p: any) => Number(p.monthlyPrice) || Infinity)) : 25

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Floating glass nav */}
      <header className="sticky top-3 z-50 px-3 sm:px-6">
        <nav className="glass mx-auto flex h-14 max-w-6xl items-center justify-between rounded-full pl-3 pr-2 sm:h-16 sm:pl-5">
          <Link href="/" className="flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight">
            <Image src="/images/auralogo.png" alt="Aura MMA" width={36} height={36} className="h-9 w-9 rounded-full object-cover" priority />
            <span>AURA MMA</span>
          </Link>
          <div className="hidden items-center gap-7 text-sm font-medium text-ink2 md:flex">
            <a href="#programmes" className="hover:text-ink">Programmes</a>
            <a href="#plans" className="hover:text-ink">Memberships</a>
            <button type="button" onClick={() => setTimetableOpen(true)} className="hover:text-ink">Timetable</button>
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            <Button asChild variant="secondary" size="sm" className="h-10 px-4"><Link href="/auth/signin">Log in</Link></Button>
            <Button asChild size="sm" className="h-10 px-5"><a href="#plans">Join</a></Button>
          </div>
          <Button variant="ghost" size="icon" className="sm:hidden" aria-label="Menu" onClick={() => setMobileMenuOpen(v => !v)}>
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </nav>
        {mobileMenuOpen && (
          <div className="glass mx-auto mt-2 flex max-w-6xl animate-rise flex-col gap-1 rounded-3xl p-2 sm:hidden">
            <a href="#programmes" onClick={() => setMobileMenuOpen(false)} className="rounded-2xl px-4 py-3 text-sm font-medium hover:bg-white/10">Programmes</a>
            <a href="#plans" onClick={() => setMobileMenuOpen(false)} className="rounded-2xl px-4 py-3 text-sm font-medium hover:bg-white/10">Memberships</a>
            <button type="button" onClick={() => { setMobileMenuOpen(false); setTimetableOpen(true) }} className="rounded-2xl px-4 py-3 text-left text-sm font-medium hover:bg-white/10">Timetable</button>
            <Link href="/auth/signin" className="rounded-2xl px-4 py-3 text-sm font-medium hover:bg-white/10">Log in</Link>
          </div>
        )}
      </header>

      {/* Hero — inverted Nike: white page, black type at poster scale, one red word */}
      <section className="mx-auto max-w-6xl px-5 pb-16 pt-20 sm:px-6 sm:pt-28">
        <p className="mb-5 text-xs font-semibold uppercase tracking-[.18em] text-aura">Birmingham · BJJ · MMA · Striking · Wrestling</p>
        <h1 className="font-display text-[15vw] font-extrabold uppercase leading-[.9] tracking-[-.045em] sm:text-[9rem]">
          Train like<br />you <span className="text-aura">mean it.</span>
        </h1>
        <div className="mt-10 flex flex-wrap items-end justify-between gap-6">
          <p className="max-w-lg text-lg leading-relaxed text-ink2 sm:text-xl">
            World-class grappling, elite striking coaching, and a strength facility built for fighters. Memberships from £{fromPrice} a month.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Button asChild variant="destructive" size="lg"><a href="#plans">Start today</a></Button>
            <Button variant="outline" size="lg" onClick={() => setTimetableOpen(true)}>See timetable</Button>
          </div>
        </div>
      </section>

      {/* Black poster block — the inverted panel. No photo needed, type does the work. */}
      <section className="px-3 sm:px-6">
        <div className="relative mx-auto max-w-[1392px] overflow-hidden rounded-[2rem] bg-ink px-6 py-20 text-onink sm:px-14 sm:py-28">
          <div aria-hidden="true" className="absolute right-[-6%] top-[-10%] h-[70%] w-[38%] -skew-x-[20deg] bg-aura" />
          <p className="font-display text-[22vw] font-extrabold uppercase leading-[.85] tracking-[-.05em] text-white sm:text-[12rem]">Aura</p>
          <p className="mt-2 max-w-md text-base text-white/80 sm:text-lg">A collaboration by friends to spread the martial arts lifestyle in the community. One of the UK's top martial arts facilities.</p>
          <div className="mt-10 inline-flex flex-wrap gap-8 rounded-3xl bg-black/[.06] px-6 py-5 text-onink shadow-[0_0_0_1px_rgba(0,0,0,.08)]">
            <div><div className="font-display text-4xl font-extrabold tracking-tight">900+</div><div className="mt-1 text-xs text-onink/70">active members</div></div>
            <div><div className="font-display text-4xl font-extrabold tracking-tight">7 days</div><div className="mt-1 text-xs text-onink/70">classes every week</div></div>
            <div><div className="font-display text-4xl font-extrabold tracking-tight">Ages 4+</div><div className="mt-1 text-xs text-onink/70">kids to masters</div></div>
          </div>
        </div>
      </section>

      {/* Programmes + live plans */}
      <section id="programmes" className="mx-auto max-w-6xl scroll-mt-24 px-5 pt-24 sm:px-6 sm:pt-32">
        <h2 className="font-display text-4xl font-extrabold leading-none tracking-[-.04em] sm:text-6xl">Two programmes.<br /><span className="text-muted">One standard.</span></h2>
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          {businesses.map(b => (
            <article key={b.id} className="glass lift flex flex-col gap-5 rounded-[1.75rem] p-7 sm:p-8">
              <span className="text-xs font-semibold uppercase tracking-[.14em] text-aura">{b.kicker}</span>
              <h3 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{b.headline}</h3>
              <p className="text-ink2">{b.description}</p>
              <ul className="grid gap-2 text-sm text-ink2">
                {b.offerings.map(o => (
                  <li key={o} className="flex items-start gap-2.5"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-aura" />{o}</li>
                ))}
              </ul>
              <div id={b.id === 'aura_mma' ? 'plans' : undefined} className="mt-2 space-y-2 scroll-mt-28">
                <h4 className="text-xs font-semibold uppercase tracking-[.14em] text-muted">Memberships</h4>
                {(plansByBusiness[b.id] || []).map((p: any) => (
                  <Link key={p.key} href={`/register/details?business=${b.id}&plan=${p.key}`} className="group flex items-center justify-between rounded-2xl bg-surface px-4 py-3.5 shadow-[0_0_0_1px_rgba(255,255,255,.14)] transition-all duration-180 ease-apple hover:-translate-y-[1px] hover:shadow-lift">
                    <span className="font-medium">{p.displayName}</span>
                    <span className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight">
                      £{p.monthlyPrice}<span className="text-sm font-medium text-muted">/mo</span>
                      <ArrowRight className="h-4 w-4 text-muted transition-transform duration-180 ease-apple group-hover:translate-x-1 group-hover:text-aura" />
                    </span>
                  </Link>
                ))}
                {(plansByBusiness[b.id] || []).length === 0 && <div className="rounded-2xl bg-white/[.06] px-4 py-3 text-sm text-muted">Loading plans…</div>}
              </div>
              <Button asChild className="mt-1 h-12 w-full text-[15px]"><Link href={`/register?business=${b.id}`}>Join {b.name}<ArrowRight className="h-4 w-4" /></Link></Button>
            </article>
          ))}
        </div>
        <p className="mt-6 text-sm text-ink2">Billed on the 1st. Join mid-month and you pay only for the days left. Cancel any time, no refunds for part months.</p>
      </section>

      {/* Timetable */}
      <section className="mx-auto max-w-6xl px-5 pt-24 sm:px-6 sm:pt-32">
        <div className="glass flex flex-wrap items-center justify-between gap-6 rounded-[1.75rem] p-7 sm:p-10">
          <div className="max-w-xl">
            <h2 className="font-display text-3xl font-extrabold leading-none tracking-[-.04em] sm:text-5xl">This week on the mats</h2>
            <p className="mt-3 text-ink2">Morning, evening and weekend sessions across BJJ, MMA, striking, wrestling and kids. Drop in with your membership, no booking needed.</p>
          </div>
          <AlertDialog open={timetableOpen} onOpenChange={setTimetableOpen}>
            <AlertDialogTrigger asChild><Button size="lg">Open full timetable</Button></AlertDialogTrigger>
            <AlertDialogContent className="max-w-5xl">
              <AlertDialogHeader>
                <div className="flex items-center justify-between gap-4">
                  <AlertDialogTitle className="font-display text-2xl font-extrabold tracking-tight">Class timetable</AlertDialogTitle>
                  <AlertDialogCancel className="h-9 px-4">Close</AlertDialogCancel>
                </div>
                <AlertDialogDescription>Drop-in classes available with your membership. No booking required.</AlertDialogDescription>
              </AlertDialogHeader>
              <div className="custom-scrollbar max-h-[72vh] overflow-y-auto pr-1">
                {loadingClasses ? <div className="py-10 text-center text-muted">Loading timetable…</div> : <TimetableAccordion classes={classes} />}
              </div>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </section>

      <footer className="mx-auto mt-24 flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-line px-5 py-10 text-sm text-muted sm:px-6">
        <span className="font-display text-base font-extrabold tracking-tight text-ink">AURA MMA</span>
        <div className="flex items-center gap-6">
          <Link href="/auth/signin" className="hover:text-ink">Customer login</Link>
          <Link href="/auth/signin" className="hover:text-ink">Admin login</Link>
          <Link href="/migrate" className="hover:text-ink" title="Migration portal for existing members">Existing member?</Link>
        </div>
        <span>Powered by Portal365</span>
      </footer>
    </div>
  )
}

function getDayName(dayOfWeek: number): string {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return days[dayOfWeek] || 'Unknown';
}

function TimetableGrid({ classes }: { classes: any[] }) {
  const days = [1,2,3,4,5,6,0]; // Mon..Sun
  const byDay = days.map(d => ({
    day: d,
    label: fullDayName(d),
    items: classes
      .filter(c => c.dayOfWeek === d)
      .sort((a,b) => a.startTime.localeCompare(b.startTime))
  }))

  return (
    <div className="md:grid md:gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-7">
      {/* Mobile: horizontal scroll columns with snap */}
      <div className="md:hidden overflow-x-auto -mx-2 px-2 snap-x snap-mandatory flex gap-3">
        {byDay.map(col => (
          <DayColumn key={col.day} label={col.label} items={col.items} className="min-w-[74%] snap-start" />
        ))}
      </div>

      {/* Desktop grid */}
      <div className="hidden md:contents">
        {byDay.map(col => (
          <DayColumn key={col.day} label={col.label} items={col.items} />
        ))}
      </div>

      <LegendBar />
    </div>
  )
}

function TimetableAccordion({ classes }: { classes: any[] }) {
  const days = [1,2,3,4,5,6,0]
  const byDay = days.map(d => ({
    day: d,
    label: fullDayName(d),
    items: classes.filter(c => c.dayOfWeek === d).sort((a,b) => a.startTime.localeCompare(b.startTime))
  }))

  return (
    <div className="space-y-3">
      {byDay.map(col => (
        <details key={col.day} className="group rounded-2xl bg-surface shadow-[0_0_0_1px_rgba(255,255,255,.14)]">
          <summary className="list-none cursor-pointer select-none flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 hover:bg-white/10 transition-colors">
            <div className="flex items-center gap-2">
              <span className="bg-ink text-onink text-xs font-semibold px-2.5 py-1 rounded-full">{col.label}</span>
              <span className="text-xs text-muted">{col.items.length} classes</span>
            </div>
            <span className="text-muted text-xs group-open:rotate-180 transition-transform duration-180">▾</span>
          </summary>
          <div className="px-3 pb-3 pt-1 space-y-2">
            {col.items.length === 0 ? (
              <div className="text-sm text-muted py-2">No classes</div>
            ) : (
              col.items.map((c: any) => (
                <div key={c.id} className="rounded-2xl bg-canvas p-3 hover:bg-white/10 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold leading-tight truncate">{c.name}</div>
                      <div className="text-xs text-ink2 mt-1 truncate">{c.location} • {c.instructorName}</div>
                    </div>
                    <span className="bg-aura text-white text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap">{c.startTime}–{c.endTime}</span>
                  </div>
                  {parseTags(c).length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {parseTags(c).map((t: any) => (
                        <span key={t.key} className={`text-[10px] px-2 py-0.5 rounded-full ${t.variant === 'red' ? 'bg-aura text-white' : 'bg-white/10 text-ink2'}`}>{t.label}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </details>
      ))}
      <LegendBar />
    </div>
  )
}

function DayColumn({ label, items, className }: { label: string; items: any[]; className?: string }) {
  return (
    <div className={`rounded-2xl bg-surface shadow-[0_0_0_1px_rgba(255,255,255,.14)] overflow-hidden ${className || ''}`}>
      <div className="bg-ink text-onink px-3 py-2 font-semibold text-sm sticky top-0 z-10">{label}</div>
      <div className="divide-y divide-line">
        {items.length === 0 ? (
          <div className="p-4 text-sm text-muted">No classes</div>
        ) : (
          items.map((c: any) => <ClassCard key={c.id} c={c} />)
        )}
      </div>
    </div>
  )
}

function ClassCard({ c }: { c: any }) {
  const tags = parseTags(c);
  return (
    <div className="p-3 hover:bg-white/10 transition-colors">
      <div className="flex items-center justify-between gap-3">
        <div className="font-medium leading-tight truncate">{c.name}</div>
        <span className="bg-aura text-white text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap">{c.startTime}–{c.endTime}</span>
      </div>
      <div className="text-xs text-ink2 mt-1 flex items-center gap-1">
        <span className="truncate">{c.location}</span>
        <span>•</span>
        <span className="truncate">{c.instructorName}</span>
      </div>
      {tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {tags.map((t: any) => (
            <span key={t.key} className={`text-[10px] px-2 py-0.5 rounded-full ${t.variant === 'red' ? 'bg-aura text-white' : 'bg-white/10 text-ink2'}`}>{t.label}</span>
          ))}
        </div>
      )}
    </div>
  )
}

function LegendBar() {
  const items = [
    { label: 'PRO', desc: 'Pro practice', variant: 'red' },
    { label: '6M+', desc: '6 months experience', variant: 'neutral' },
    { label: 'Ages 7+', desc: 'Kids eligibility', variant: 'neutral' },
    { label: 'Invite', desc: 'Invite only', variant: 'neutral' },
    { label: 'Beginners', desc: 'Beginners friendly', variant: 'neutral' },
    { label: 'All levels', desc: 'All levels welcome', variant: 'neutral' },
  ]
  return (
    <div className="col-span-full mt-4 rounded-2xl bg-canvas p-3">
      <div className="flex flex-wrap gap-2 items-center">
        {items.map(i => (
          <div key={i.label} className="flex items-center gap-2 text-xs text-ink2">
            <span className={`text-[10px] px-2 py-0.5 rounded-full ${i.variant === 'red' ? 'bg-aura text-white' : 'bg-white/10 text-ink2'}`}>{i.label}</span>
            <span className="hidden sm:inline">{i.desc}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function parseTags(c: any) {
  const source = `${c.description || ''} ${c.name || ''}`.toLowerCase()
  const tags: Array<{ key: string; label: string; variant: 'red' | 'neutral' }> = []
  if (/(^|\s)pro(\s|$)/.test(source) || source.includes('pro ')) tags.push({ key: 'pro', label: 'PRO', variant: 'red' })
  if (source.includes('6m+') || source.includes('6 months')) tags.push({ key: '6m', label: '6M+', variant: 'neutral' })
  if (source.includes('ages 7')) tags.push({ key: 'ages', label: 'Ages 7+', variant: 'neutral' })
  if (source.includes('invite')) tags.push({ key: 'invite', label: 'Invite', variant: 'neutral' })
  if (source.includes('beginner')) tags.push({ key: 'beg', label: 'Beginners', variant: 'neutral' })
  if (source.includes('all levels')) tags.push({ key: 'all', label: 'All levels', variant: 'neutral' })
  return tags
}

function fullDayName(n: number) {
  const map = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  return map[n] || ''
}

function getFallbackTimetable() {
  // Representative static schedule matching your shared image (minimal)
  const to = (d: number, name: string, start: string, end: string, instructor: string, location: string) => ({
    id: `${d}-${name}-${start}`,
    name,
    description: '',
    instructorName: instructor,
    dayOfWeek: d,
    startTime: start,
    endTime: end,
    duration: 60,
    maxParticipants: 30,
    location,
    serviceName: 'Martial Arts'
  })

  return [
    // Monday
    to(1,'Morning Class','06:30','07:30','Staff','Main Gym'),
    to(1,'Kids Striking','17:30','18:30','Kids Coach','Main Gym'),
    to(1,'Beginners No Gi BJJ','18:30','19:30','Coach','Mat Area 1'),
    to(1,'Intermediate No Gi BJJ','18:30','19:30','Coach','Mat Area 2'),
    to(1,'Gi BJJ','19:30','21:00','Coach','Mat Area 1'),
    // Tuesday
    to(2,'Morning Class','06:30','07:30','Staff','Main Gym'),
    to(2,'No Gi BJJ','11:00','12:30','Dani','Mat Area 1'),
    to(2,'Submission Grappling','18:30','19:45','Dani','Mat Area 1'),
    to(2,'Adult MMA','19:45','21:00','Qudrat','Main Gym'),
    to(2,'Masters BJJ','21:30','22:30','Top Black Belt','Mat Area 1'),
    // Wednesday
    to(3,'Beginners No Gi Sparring','18:00','19:00','Coach','Mat Area 1'),
    to(3,'Adult Striking','19:00','20:00','Qudrat','Main Gym'),
    // Thursday
    to(4,'Submission Grappling','18:30','19:45','Dani','Mat Area 1'),
    to(4,'Adult MMA','19:45','21:00','Qudrat','Main Gym'),
    to(4,'Masters BJJ','21:30','22:30','Top Black Belt','Mat Area 2'),
    // Friday
    to(5,'Kids Gi BJJ','17:30','18:30','Kids Coach','Mat Area 1'),
    to(5,'Beginners No Gi BJJ','18:30','19:30','Coach','Mat Area 1'),
    to(5,'Gi BJJ','19:30','21:00','Dani','Mat Area 1'),
    // Saturday
    to(6,'Kids Striking','10:00','11:00','Kids Coach','Main Gym'),
    to(6,'10 Rounds BJJ Sparring','19:00','20:00','Coach','Mat Area 1'),
    // Sunday
    to(0,'Adult Striking','19:00','20:00','Qudrat','Main Gym'),
  ]
}
