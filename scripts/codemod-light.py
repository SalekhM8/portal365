# One-off: dark-theme Tailwind classes → light / liquid-glass equivalents. Usage: python3 scripts/codemod-light.py <files>
import re, sys
T = r"[^\s\"'`]+"
def grad(m): return 'bg-aura' if ('red' in m.group(0) or 'pink' in m.group(0)) else 'bg-ink'
ordered = [
 (r'bg-gradient-to-\w+(?:\s+from-'+T+r')?(?:\s+via-'+T+r')?(?:\s+to-'+T+r')?\s+bg-clip-text\s+text-transparent', 'text-aura'),
 (r'bg-gradient-to-\w+(?:\s+from-'+T+r')?(?:\s+via-'+T+r')?(?:\s+to-'+T+r')?', grad),
 (r'\bbg-white text-black hover:bg-white/90\b', 'bg-ink text-white hover:bg-ink/90'),
 (r'\bbg-white text-black\b', 'bg-ink text-white'),
 (r'\bhover:bg-white hover:text-black\b', 'hover:bg-ink hover:text-white'),
 (r'\bmin-h-screen bg-black\b', 'min-h-screen bg-canvas'),
 (r'\bbg-black border border-white/20\b', 'glass-strong'),
 (r'\bbg-black border-white/20\b', 'glass-pop'),
 (r'\bbg-black/80 backdrop-blur-sm\b', 'bg-black/20 backdrop-blur-sm'),
 (r'\bbg-black/85\b', 'bg-black/70'), (r'\bbg-black/(?:70|60)\b', 'bg-black/30'),
 (r'\bbg-black/(?:50|40|30|20)\b', 'bg-white/70'),
 (r'\bbg-black\b', 'bg-ink'),
 (r'\bbg-\[#0b0b0b\]', 'glass-strong'),
 (r'\btext-white/90\b', 'text-ink'), (r'\btext-white/80\b', 'text-ink/80'), (r'\btext-white/70\b', 'text-ink2'),
 (r'\btext-white/(?:60|50)\b', 'text-muted'), (r'\btext-white/40\b', 'text-ink/45'), (r'\btext-white/30\b', 'text-ink/35'),
 (r'\bhover:text-white/80\b', 'hover:text-ink2'), (r'\bhover:text-white\b', 'hover:text-ink'), (r'\bhover:text-black\b', 'hover:text-ink'),
 (r'\bgroup-hover:text-white\b', 'group-hover:text-ink'),
 (r'\bborder-white/(?:20|15|10|5)\b', 'border-line'), (r'\bhover:border-white/\d+\b', 'hover:border-black/20'), (r'\bfocus:border-white/\d+\b', 'focus:border-aura'),
 (r'\bborder-white\b', 'border-ink'), (r'\bdivide-white/\d+\b', 'divide-line'), (r'\bring-white/\d+\b', 'ring-black/5'),
 (r'\bbg-white/5\b', 'bg-white/70'), (r'\bbg-white/10\b', 'bg-black/5'), (r'\bbg-white/20\b', 'bg-black/10'), (r'\bbg-white/15\b', 'bg-black/[.07]'),
 (r'\bhover:bg-white/5\b', 'hover:bg-black/[.03]'), (r'\bhover:bg-white/10\b', 'hover:bg-black/5'), (r'\bhover:bg-white/20\b', 'hover:bg-black/10'),
 (r'\bhover:bg-white/90\b', 'hover:bg-ink/90'), (r'\bhover:bg-white\b', 'hover:bg-black/5'),
 (r'\bplaceholder:text-white/\d+\b', 'placeholder:text-muted'),
 (r'\bfocus:ring-white\b', 'focus:ring-aura/30'), (r'\bfocus-visible:ring-white/\d+\b', 'focus-visible:ring-aura/40'), (r'\bfocus:ring-offset-black\b', 'focus:ring-offset-canvas'),
 (r'\bbg-zinc-900\b', 'bg-ink'), (r'\bbg-gray-900\b', 'bg-ink'), (r'\bbg-neutral-900\b', 'bg-ink'),
 (r'\btext-(?:zinc|gray|neutral)-(?:300|400)\b', 'text-muted'), (r'\bborder-(?:zinc|gray)-(?:100|200)\b', 'border-line'),
 (r'\btext-(red|green|amber|blue|emerald|yellow|orange|purple|pink|rose)-(?:300|400)\b', r'text-\1-700'),
 (r'\btext-(red|green|amber|blue|emerald|yellow|orange|purple|pink|rose)-200\b', r'text-\1-800'),
 (r'\bshadow-2xl\b', 'shadow-glass-lg'), (r'\bshadow-xl\b', 'shadow-glass'),
 (r'\brounded-xl\b', 'rounded-3xl'), (r'\brounded-lg\b', 'rounded-2xl'), (r'\brounded-md\b', 'rounded-xl'),
 (r'\bbackdrop-blur-md\b', 'backdrop-blur-xl'),
]
COLORED_BG = re.compile(r'(?<![:\w-])bg-(?:ink|aura|black|red|green|blue|amber|emerald|zinc-900|gray-900|neutral-900|orange|purple|pink|rose|yellow)\b(?!/(?:5|10|\[))|(?<![:\w-])bg-(?:red|green|blue|amber|emerald|orange|purple|pink|rose|yellow)-\d00\b(?!/(?:5|10|20|30))')
STR = re.compile(r'(["\'`])([^"\'`\n]*)\1')
def fix_text_white(src):
    def repl(m):
        q, body = m.group(1), m.group(2)
        if 'text-white' not in body or COLORED_BG.search(body): return m.group(0)
        return f'{q}{re.sub(r"\btext-white\b", "text-ink", body)}{q}'
    return STR.sub(repl, src)
for f in sys.argv[1:]:
    s = open(f).read()
    for pat, rep in ordered: s = re.sub(pat, rep, s)
    s = fix_text_white(s); s = re.sub(r'\btext-black\b', 'text-ink', s)
    open(f,'w').write(s)
print('codemod applied to', len(sys.argv)-1, 'files')
