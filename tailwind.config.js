/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        display: ['var(--font-inter-tight)', 'var(--font-inter)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-geist-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        // Brand (from the Aura MMA logo): black, red, white.
        ink: { DEFAULT: '#f5f5f7', 2: '#c7c7cc' },
        onink: '#0a0a0a',
        ink2: '#c7c7cc',
        muted: '#8e8e93',
        canvas: '#000000',
        surface: '#111113',
        line: 'rgba(255,255,255,0.10)',
        aura: { DEFAULT: '#d62222', dark: '#b91c1c', soft: 'rgba(214,34,34,0.10)' },
        // shadcn semantic tokens → plain CSS vars (the old hsl(var()) wrapping
        // never resolved because the vars were hex/rgba)
        border: 'var(--border)',
        input: 'var(--input)',
        ring: 'var(--ring)',
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        popover: { DEFAULT: 'var(--popover)', foreground: 'var(--popover-foreground)' },
        primary: { DEFAULT: 'var(--primary)', foreground: 'var(--primary-foreground)' },
        secondary: { DEFAULT: 'var(--secondary)', foreground: 'var(--secondary-foreground)' },
        destructive: { DEFAULT: 'var(--destructive)', foreground: 'var(--destructive-foreground)' },
        muted2: { DEFAULT: 'var(--muted)', foreground: 'var(--muted-foreground)' },
        accent: { DEFAULT: 'var(--accent)', foreground: 'var(--accent-foreground)' },
        card: { DEFAULT: 'var(--card)', foreground: 'var(--card-foreground)' },
      },
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 4px)', sm: 'calc(var(--radius) - 8px)', '4xl': '2rem' },
      boxShadow: {
        glass: 'inset 0 1px 0 rgba(255,255,255,.10), 0 8px 32px rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.08)',
        'glass-lg': 'inset 0 1px 0 rgba(255,255,255,.12), 0 18px 48px rgba(0,0,0,.6), 0 0 0 1px rgba(255,255,255,.10)',
        lift: '0 10px 24px rgba(0,0,0,.5)',
      },
      transitionTimingFunction: { apple: 'cubic-bezier(.2,.8,.2,1)' },
      transitionDuration: { 180: '180ms', 220: '220ms' },
      keyframes: {
        fadeIn: { '0%': { opacity: '0' }, '100%': { opacity: '1' } },
        rise: { '0%': { opacity: '0', transform: 'translateY(8px) scale(.985)' }, '100%': { opacity: '1', transform: 'translateY(0) scale(1)' } },
        sink: { '0%': { opacity: '1', transform: 'translateY(0) scale(1)' }, '100%': { opacity: '0', transform: 'translateY(6px) scale(.985)' } },
      },
      animation: {
        'fade-in': 'fadeIn .22s cubic-bezier(.2,.8,.2,1)',
        rise: 'rise .26s cubic-bezier(.2,.8,.2,1)',
        sink: 'sink .18s cubic-bezier(.2,.8,.2,1)',
        'slide-up': 'rise .3s cubic-bezier(.2,.8,.2,1)',
        'scale-in': 'rise .22s cubic-bezier(.2,.8,.2,1)',
      },
    },
  },
  plugins: [],
}
