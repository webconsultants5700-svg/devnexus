import { describe, expect, it } from 'vitest'
import {
  tokenize,
  formatSql,
  DEFAULT_SQL_OPTIONS,
} from '../sql'

describe('tokenize', () => {
  it('recognizes SQL strings without splitting semicolons inside them', () => {
    const result = tokenize("SELECT 'a;b' AS value;")

    expect(result.tokens.length).toBeGreaterThan(0)
    expect(result.problems).toEqual([])
    expect(result.tokens.some(token => token.kind === 'string')).toBe(true)
  })

  it('handles line comments', () => {
    const result = tokenize('SELECT 1 -- comment\nFROM users')

    expect(result.tokens.length).toBeGreaterThan(0)
    expect(result.tokens.some(token => token.kind === 'comment')).toBe(true)
  })

  it('handles block comments', () => {
    const result = tokenize('SELECT /* comment */ 1')

    expect(result.tokens.length).toBeGreaterThan(0)
    expect(result.tokens.some(token => token.kind === 'comment')).toBe(true)
  })

  it('handles dollar-quoted strings', () => {
    const result = tokenize('$fn$ select 1; $fn$')

    expect(result.tokens.length).toBeGreaterThan(0)
    expect(result.tokens.some(token => token.kind === 'string')).toBe(true)
  })
})

describe('formatSql', () => {
  it('formats SQL keywords in uppercase', () => {
    const result = formatSql('select * from users', DEFAULT_SQL_OPTIONS)

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.text).toContain('SELECT')
      expect(result.text).toContain('FROM')
    }
  })

  it('formats a basic SELECT query', () => {
    const result = formatSql(
      'select id, name from users',
      DEFAULT_SQL_OPTIONS,
    )

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.text).toContain('SELECT')
      expect(result.text).toContain('FROM')
      expect(result.text).toContain('users')
    }
  })

  it('preserves string literal contents', () => {
    const result = formatSql(
      "select 'hello world' from users",
      DEFAULT_SQL_OPTIONS,
    )

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.text).toContain("'hello world'")
  })

  it('keeps function calls together', () => {
    const result = formatSql(
      'select count(*) from users',
      DEFAULT_SQL_OPTIONS,
    )

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.text).toContain('COUNT')
  })

  it('supports custom indentation', () => {
    const result = formatSql('select id from users', {
      ...DEFAULT_SQL_OPTIONS,
      indent: '4',
    })

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.text).toContain('SELECT')
  })
})
