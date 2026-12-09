'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Loader2, ArrowLeft } from 'lucide-react'
import Link from 'next/link'

export default function SignInPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  })

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    try {
      // Allow bare staff usernames (e.g. "tracker365") — map to their account email
      const loginEmail = formData.email.includes('@') ? formData.email : `${formData.email.trim()}@portal365.local`
      const result = await signIn('credentials', {
        email: loginEmail,
        password: formData.password,
        redirect: false
      })

      if (result?.error) {
        setError('Invalid email or password')
      } else if (result?.ok) {
        // Get user session to determine redirect
        const response = await fetch('/api/auth/session')
        if (response.ok) {
          const sessionData = await response.json()
          const userRole = sessionData?.user?.role
          
          // Redirect based on user role
          if (userRole === 'RECEPTIONIST') {
            router.push('/reception')
          } else if (userRole === 'ADMIN' || userRole === 'SUPER_ADMIN') {
            router.push('/admin')
          } else {
            router.push('/dashboard')
          }
          router.refresh()
        } else {
          // Fallback to admin if we can't determine role
          router.push('/admin')
          router.refresh()
        }
      }
    } catch (error) {
      setError('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-2">
      {/* Left: black poster panel */}
      <aside className="relative hidden overflow-hidden bg-ink p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden="true" className="absolute right-[-10%] top-[-8%] h-[60%] w-[40%] -skew-x-[20deg] bg-aura" />
        <Link href="/" className="relative flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight">
          <Image src="/images/auralogo.png" alt="Aura MMA" width={36} height={36} className="h-9 w-9 rounded-full object-cover" />
          AURA MMA
        </Link>
        <p className="relative font-display text-7xl font-extrabold uppercase leading-[.9] tracking-[-.045em] xl:text-8xl">
          Show up.<br /><span className="text-aura">Every time.</span>
        </p>
        <p className="relative max-w-sm text-sm text-white/70">Members, parents and staff all sign in here. Staff can use their username without the email part.</p>
      </aside>

      {/* Right: glass form */}
      <main className="flex min-h-screen items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-[440px]">
          <Link href="/" className="mb-8 flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight lg:hidden">
            <Image src="/images/auralogo.png" alt="Aura MMA" width={36} height={36} className="h-9 w-9 rounded-full object-cover" />
            AURA MMA
          </Link>
          <form onSubmit={handleSubmit} className="glass animate-rise flex flex-col gap-5 rounded-[1.75rem] p-7 sm:p-10">
            <div>
              <h1 className="font-display text-3xl font-extrabold tracking-[-.035em] sm:text-4xl">Welcome back</h1>
              <p className="mt-1.5 text-[15px] text-ink2">Sign in to your account.</p>
            </div>

            {error && (
              <Alert className="rounded-2xl border-aura/20 bg-aura/10 text-aura-dark">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-[13px] font-semibold text-ink2">Email or username</Label>
              <Input
                id="email"
                type="text"
                autoComplete="username"
                value={formData.email}
                onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                placeholder="you@example.com"
                className="h-12"
                required
                disabled={loading}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-[13px] font-semibold text-ink2">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={formData.password}
                onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))}
                placeholder="••••••••"
                className="h-12"
                required
                disabled={loading}
              />
            </div>

            <Button type="submit" size="lg" className="mt-1 w-full" disabled={loading}>
              {loading ? (<><Loader2 className="h-5 w-5 animate-spin" />Signing in…</>) : 'Sign in'}
            </Button>

            <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-black/10" />or<span className="h-px flex-1 bg-black/10" /></div>

            <Button asChild variant="outline" size="lg" className="w-full"><Link href="/register">New here? Join Aura MMA</Link></Button>

            <Link href="/" className="mx-auto mt-1 inline-flex items-center gap-2 text-sm text-muted hover:text-ink">
              <ArrowLeft className="h-4 w-4" /> Back to site
            </Link>
          </form>
        </div>
      </main>
    </div>
  )
}
