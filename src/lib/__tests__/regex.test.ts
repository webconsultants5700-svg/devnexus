
import { describe, expect, it } from 'vitest'
import {
  normalizeFlags,
  toggleFlag,
  compileRegex,
  runRegex,
  runReplace,
  buildSegments,
} from '../regex'

describe('normalizeFlags', () => {
  it('sorts flags into canonical order and removes duplicates', () => {
    expect(normalizeFlags('uig')).toBe('giu')
    expect(normalizeFlags('ggii')).toBe('gi')
  })
})

describe('toggleFlag', () => {
  it('adds and removes flags in canonical order', () => {
    expect(toggleFlag('g', 'i')).toBe('gi')
    expect(toggleFlag('gi', 'g')).toBe('i')
  })
})

describe('compileRegex', () => {
  it('returns a compiled regex for valid patterns', () => {
    const result = compileRegex('hello', 'gi')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.regex).toBeInstanceOf(RegExp)
  })

  it('returns a friendly error for invalid patterns', () => {
    const result = compileRegex('(', 'g')
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.message).toBeTruthy()
      expect(result.message).not.toContain('Invalid regular expression')
    }
  })
})

describe('runRegex', () => {
  it('returns all matches when global mode is enabled', () => {
    const result = runRegex('a', 'g', 'banana')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.matches).toHaveLength(3)
  })

  it('returns only the first match without global mode', () => {
    const result = runRegex('a', '', 'banana')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.matches).toHaveLength(1)
  })

  it('handles zero-width matches', () => {
    const result = runRegex('(?=a)', 'g', 'aa')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.matches).toHaveLength(2)
      expect(result.zeroWidthCount).toBe(2)
    }
  })

  it('respects the match limit and reports truncation', () => {
    const result = runRegex('a', 'g', 'a'.repeat(20), 5)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.matches).toHaveLength(5)
      expect(result.truncated).toBe(true)
    }
  })
})

describe('runReplace', () => {
  it('uses native replacement-string semantics', () => {
    const result = runReplace('x', '', 'axb', '<&>')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.output).toBe('a<&>b')
  })
})

describe('buildSegments', () => {
  it('splits text around a normal match', () => {
    const result = runRegex('cat', 'g', 'a cat here')

    expect(result.ok).toBe(true)
    if (result.ok) {
      const segments = buildSegments('a cat here', result.matches)
      expect(segments.map(segment => segment.text)).toEqual(['a ', 'cat', ' here'])
    }
  })

  it('preserves empty segments for zero-width match markers', () => {
    const result = runRegex('(?=a)', 'g', 'aa')

    expect(result.ok).toBe(true)
    if (result.ok) {
      const segments = buildSegments('aa', result.matches)
      expect(segments.some(segment => segment.text === '')).toBe(true)
    }
  })
})
