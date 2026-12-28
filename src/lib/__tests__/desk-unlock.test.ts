import { describe, it, expect } from 'vitest'
import { codeMatches, hashCode, isValidCodeShape, signUnlock, verifyUnlock } from '@/lib/desk-unlock'

describe('desk unlock', () => {
  it('hashes and verifies the staff code without storing it in clear', () => {
    const h = hashCode('4231')
    expect(h).not.toContain('4231')
    expect(codeMatches('4231', h)).toBe(true)
    expect(codeMatches('1234', h)).toBe(false)
    expect(codeMatches('4231', 'garbage')).toBe(false)
  })
  it('accepts 4–6 digit codes only', () => {
    expect(isValidCodeShape('4231')).toBe(true)
    expect(isValidCodeShape('123456')).toBe(true)
    expect(isValidCodeShape('123')).toBe(false)
    expect(isValidCodeShape('12345678')).toBe(false)
    expect(isValidCodeShape('42a1')).toBe(false)
    expect(isValidCodeShape(4231)).toBe(false)
  })
  it('unlock token is valid until expiry and rejects tampering', () => {
    const key = 'test-secret'
    const now = 1_700_000_000_000
    const tok = signUnlock(now + 60_000, key)
    expect(verifyUnlock(tok, now, key)).toBe(true)
    expect(verifyUnlock(tok, now + 61_000, key)).toBe(false)
    expect(verifyUnlock(tok, now, 'other-secret')).toBe(false)
    const [exp, sig] = tok.split('.')
    expect(verifyUnlock(`${Number(exp) + 999_999}.${sig}`, now, key)).toBe(false)
    expect(verifyUnlock(undefined, now, key)).toBe(false)
    expect(verifyUnlock(tok, now, '')).toBe(false)
  })
})
