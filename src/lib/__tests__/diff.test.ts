import { describe, expect, it } from 'vitest'
import {
  splitLines,
  computeDiff,
  buildHunks,
} from '../diff'

describe('splitLines', () => {
  it('normalizes line endings', () => {
    expect(splitLines('a\r\nb\rc')).toEqual(['a', 'b', 'c'])
  })

  it('does not add an extra line for a trailing newline', () => {
    expect(splitLines('a\nb\n')).toEqual(['a', 'b'])
  })

  it('handles empty input', () => {
    expect(splitLines('')).toEqual([])
  })
})

describe('computeDiff', () => {
  it('detects a pure insertion', () => {
    const result = computeDiff('a\nb\nc', 'x\na\nb\nc', 'exact')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.additions).toBe(1)
      expect(result.deletions).toBe(0)
    }
  })

  it('detects changed lines', () => {
    const result = computeDiff('before', 'after', 'exact')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.additions).toBe(1)
      expect(result.deletions).toBe(1)
    }
  })

  it('supports whitespace normalization', () => {
    const result = computeDiff('hello   world', 'hello world', 'all')

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.additions).toBe(0)
      expect(result.deletions).toBe(0)
      expect(result.identical).toBe(true)
    }
  })

  it('uses LCS mode for inputs within the cell limit', () => {
    const left = Array.from({ length: 1000 }, (_, i) => `left-${i}`).join('\n')
    const right = Array.from({ length: 1000 }, (_, i) => `right-${i}`).join('\n')

    const result = computeDiff(left, right, 'exact')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.mode).toBe('lcs')
  })

  it('uses coarse mode for inputs beyond the cell limit', () => {
    const left = Array.from({ length: 1300 }, (_, i) => `left-${i}`).join('\n')
    const right = Array.from({ length: 1300 }, (_, i) => `right-${i}`).join('\n')

    const result = computeDiff(left, right, 'exact')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.mode).toBe('coarse')
  })
})

describe('buildHunks', () => {
  it('merges nearby changes when their context overlaps', () => {
    const result = computeDiff(
      'a\nb\nc\nd\ne\nf\ng',
      'A\nb\nc\nd\ne\nf\nG',
      'exact',
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      const hunks = buildHunks(result.rows, 3)
      expect(hunks).toHaveLength(1)
    }
  })

  it('keeps distant changes in separate hunks', () => {
    const left = 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk'
    const right = 'A\nb\nc\nd\ne\nf\ng\nh\ni\nj\nK'

    const result = computeDiff(left, right, 'exact')
    expect(result.ok).toBe(true)
    if (result.ok) {
      const hunks = buildHunks(result.rows, 1)
      expect(hunks).toHaveLength(2)
    }
  })
})
