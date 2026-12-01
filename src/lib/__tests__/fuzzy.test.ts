import { describe, expect, it } from 'vitest'
import { fuzzyMatch } from '../fuzzy'

describe('fuzzyMatch', () => {
  it('treats an empty query as a zero-score match with no indices', () => {
    expect(fuzzyMatch('', 'SQL Formatter')).toEqual({ score: 0, indices: [] })
    expect(fuzzyMatch('   ', 'SQL Formatter')).toEqual({ score: 0, indices: [] })
  })

  it('returns null when a query character is missing', () => {
    expect(fuzzyMatch('zzz', 'SQL Formatter')).toBeNull()
  })

  it('returns null when characters appear out of order', () => {
    expect(fuzzyMatch('jon', 'JWT Inspector')).toBeNull()
  })

  it('matches a prefix and reports the indices', () => {
    expect(fuzzyMatch('sql', 'SQL Formatter')?.indices).toEqual([0, 1, 2])
    expect(fuzzyMatch('json', 'JSON Studio')?.indices).toEqual([0, 1, 2, 3])
  })

  it('is case-insensitive', () => {
    expect(fuzzyMatch('SQL', 'sql formatter')).not.toBeNull()
    expect(fuzzyMatch('sql', 'SQL Formatter')).not.toBeNull()
  })

  it('scores a prefix match above a scattered match', () => {
    const prefix = fuzzyMatch('re', 'Regex Lab')
    const scattered = fuzzyMatch('re', 'SQL Formatter')

    expect(prefix).not.toBeNull()
    expect(scattered).not.toBeNull()
    expect(prefix!.score).toBeGreaterThan(scattered!.score)
  })

  it('matches characters spread across the string', () => {
    expect(fuzzyMatch('rlb', 'Regex Lab')?.indices).toEqual([0, 6, 8])
  })
})
