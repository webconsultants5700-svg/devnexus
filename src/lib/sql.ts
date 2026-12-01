
export type KeywordCase = 'upper' | 'lower' | 'preserve'
export type CommaStyle = 'trailing' | 'leading'
export type IndentStyle = '2' | '4' | 'tab'

export const MAX_INPUT_CHARS = 100_000

export type SqlFormatOptions = {
  keywordCase: KeywordCase
  commaStyle: CommaStyle
  indent: IndentStyle
  blankLineBetweenStatements: boolean
}

export const DEFAULT_SQL_OPTIONS: SqlFormatOptions = {
  keywordCase: 'upper',
  commaStyle: 'trailing',
  indent: '2',
  blankLineBetweenStatements: true,
}

export type TokenKind =
  | 'word'
  | 'number'
  | 'string'
  | 'quoted'
  | 'comment'
  | 'operator'
  | 'punctuation'

export type SqlToken = {
  kind: TokenKind
  raw: string
  upper: string
  newlinesBefore: number
  start: number
  end: number
}

export type TokenizeResult = {
  tokens: SqlToken[]
  problems: string[]
}

export type FormatSuccess = {
  ok: true
  text: string
  statements: number
  tokens: number
  problems: string[]
}

export type FormatFailure = {
  ok: false
  message: string
  problems: string[]
}

export type FormatResult = FormatSuccess | FormatFailure

const MULTI_OPERATORS = [
  '->>', '#>>', '::', '->', '#>', '>=', '<=', '<>', '!=', '||', '&&',
  '=>', ':=', '<<', '>>', '@>', '<@', '?|', '?&', '~~', '!~',
].sort((a, b) => b.length - a.length)

const SINGLE_OPERATORS = '+-*/%<>=!~^&|@?:'

const KEYWORDS = new Set(
  `SELECT FROM WHERE GROUP BY ORDER HAVING LIMIT OFFSET FETCH FIRST NEXT ROW ROWS ONLY
  INSERT INTO VALUES UPDATE SET DELETE MERGE USING RETURNING WITH RECURSIVE AS
  CREATE TABLE VIEW INDEX UNIQUE ALTER DROP TRUNCATE COLUMN ADD CONSTRAINT PRIMARY KEY
  FOREIGN REFERENCES DEFAULT CHECK
  JOIN INNER LEFT RIGHT FULL OUTER CROSS ON AND OR NOT IN EXISTS BETWEEN LIKE ILIKE
  IS NULL TRUE FALSE UNKNOWN
  CASE WHEN THEN ELSE END DISTINCT ALL ANY SOME UNION INTERSECT EXCEPT
  ASC DESC NULLS
  BEGIN COMMIT ROLLBACK SAVEPOINT TRANSACTION
  INT INTEGER SMALLINT BIGINT DECIMAL NUMERIC FLOAT REAL DOUBLE PRECISION CHAR VARCHAR
  TEXT BOOLEAN BOOL DATE TIME TIMESTAMP TIMESTAMPTZ INTERVAL UUID JSON JSONB BYTEA BLOB
  COUNT SUM AVG MIN MAX COALESCE NULLIF CAST EXTRACT OVER PARTITION WINDOW RANGE
  PRECEDING FOLLOWING CURRENT UNBOUNDED
  GRANT REVOKE TO EXPLAIN ANALYZE VACUUM
  DATABASE SCHEMA SEQUENCE FUNCTION PROCEDURE TRIGGER LATERAL NATURAL`
    .split(/\s+/)
    .filter(Boolean),
)

const CLAUSE_STARTERS = new Set([
  'SELECT', 'FROM', 'WHERE', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'OFFSET', 'FETCH',
  'UNION', 'INTERSECT', 'EXCEPT', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'FULL',
  'CROSS', 'ON', 'USING', 'VALUES', 'SET', 'RETURNING', 'WITH', 'INSERT', 'UPDATE',
  'DELETE', 'MERGE', 'CREATE', 'ALTER', 'DROP', 'TRUNCATE', 'GRANT', 'REVOKE',
  'WINDOW', 'EXPLAIN',
])

const FUNCTION_LIKE_CLAUSES = new Set([
  'LEFT', 'RIGHT', 'FULL', 'CROSS', 'INNER', 'OUTER',
])

function isDigit(char: string): boolean {
  return char >= '0' && char <= '9'
}

function isWordStart(char: string): boolean {
  return /[A-Za-z_]/.test(char)
}

function isWordPart(char: string): boolean {
  return /[A-Za-z0-9_$]/.test(char)
}

function readQuoted(
  input: string,
  start: number,
  delimiter: string,
): { end: number; closed: boolean } {
  const length = input.length
  let cursor = start + 1

  while (cursor < length) {
    if (input.charAt(cursor) === delimiter) {
      if (input.charAt(cursor + 1) === delimiter) {
        cursor += 2
        continue
      }

      return { end: cursor + 1, closed: true }
    }

    cursor += 1
  }

  return { end: length, closed: false }
}

function readDollarTag(input: string, start: number): string | null {
  const length = input.length
  let cursor = start + 1
  const next = input.charAt(cursor)

  if (next === '$') return '$'
  if (!isWordStart(next)) return null

  while (
    cursor < length &&
    /[A-Za-z0-9_]/.test(input.charAt(cursor))
  ) {
    cursor += 1
  }

  if (input.charAt(cursor) !== '$') return null

  return input.slice(start, cursor + 1)
}

export function tokenize(input: string): TokenizeResult {
  const tokens: SqlToken[] = []
  const problems: string[] = []
  const seen = new Set<string>()
  const length = input.length

  let index = 0
  let newlines = 0

  const at = (position: number): string =>
    position >= 0 && position < length
      ? input.charAt(position)
      : ''

  const note = (message: string) => {
    if (seen.has(message)) return

    seen.add(message)
    problems.push(message)
  }

  const push = (kind: TokenKind, start: number, end: number) => {
    const raw = input.slice(start, end)

    tokens.push({
      kind,
      raw,
      upper: kind === 'word' ? raw.toUpperCase() : raw,
      newlinesBefore: newlines,
      start,
      end,
    })

    newlines = 0
  }

  while (index < length) {
    const char = at(index)

    if (char === '\n') {
      newlines += 1
      index += 1
      continue
    }

    if (
      char === ' ' ||
      char === '\t' ||
      char === '\r' ||
      char === '\f' ||
      char === '\v'
    ) {
      index += 1
      continue
    }

    if (char === '-' && at(index + 1) === '-') {
      let cursor = index

      while (cursor < length && at(cursor) !== '\n') {
        cursor += 1
      }

      while (cursor > index && at(cursor - 1) === '\r') {
        cursor -= 1
      }

      push('comment', index, cursor)
      index = cursor
      continue
    }

    if (char === '/' && at(index + 1) === '*') {
      let cursor = index + 2
      let depth = 1

      while (cursor < length && depth > 0) {
        if (at(cursor) === '/' && at(cursor + 1) === '*') {
          depth += 1
          cursor += 2
          continue
        }

        if (at(cursor) === '*' && at(cursor + 1) === '/') {
          depth -= 1
          cursor += 2
          continue
        }

        cursor += 1
      }

      if (depth > 0) {
        note('The input ends inside an unterminated /* block comment */.')
      }

      push('comment', index, cursor)
      index = cursor
      continue
    }

    if (char === "'" || char === '"' || char === '`') {
      const quoted = readQuoted(input, index, char)

      if (!quoted.closed) {
        note(
          char === "'"
            ? "The input ends inside an unterminated 'string literal'."
            : `The input ends inside an unterminated ${char} quoted identifier.`,
        )
      }

      push(char === "'" ? 'string' : 'quoted', index, quoted.end)
      index = quoted.end
      continue
    }

    if (char === '$') {
      const tag = readDollarTag(input, index)

      if (tag !== null) {
        const closeAt = input.indexOf(tag, index + tag.length)

        if (closeAt === -1) {
          note(
            `The input ends inside an unterminated ${tag} dollar-quoted block.`,
          )

          push('string', index, length)
          index = length
          continue
        }

        const end = closeAt + tag.length

        push('string', index, end)
        index = end
        continue
      }
    }

    if (isDigit(char)) {
      let cursor = index

      if (
        char === '0' &&
        (at(cursor + 1) === 'x' || at(cursor + 1) === 'X')
      ) {
        cursor += 2

        while (/[0-9A-Fa-f]/.test(at(cursor))) {
          cursor += 1
        }
      } else {
        while (isDigit(at(cursor))) {
          cursor += 1
        }

        if (at(cursor) === '.' && isDigit(at(cursor + 1))) {
          cursor += 1

          while (isDigit(at(cursor))) {
            cursor += 1
          }
        }

        if (at(cursor) === 'e' || at(cursor) === 'E') {
          let probe = cursor + 1

          if (at(probe) === '+' || at(probe) === '-') {
            probe += 1
          }

          if (isDigit(at(probe))) {
            cursor = probe

            while (isDigit(at(cursor))) {
              cursor += 1
            }
          }
        }
      }

      push('number', index, cursor)
      index = cursor
      continue
    }

    if (isWordStart(char)) {
      let cursor = index

      while (cursor < length && isWordPart(at(cursor))) {
        cursor += 1
      }

      const prefix = input.slice(index, cursor)

      if (
        (prefix === 'E' ||
          prefix === 'N' ||
          prefix === 'X' ||
          prefix === 'B') &&
        at(cursor) === "'"
      ) {
        const literal = readQuoted(input, cursor, "'")

        if (!literal.closed) {
          note('The input ends inside an unterminated string literal.')
        }

        push('string', index, literal.end)
        index = literal.end
        continue
      }

      push('word', index, cursor)
      index = cursor
      continue
    }

    const multi = MULTI_OPERATORS.find((operator) =>
      input.startsWith(operator, index),
    )

    if (multi !== undefined) {
      push('operator', index, index + multi.length)
      index += multi.length
      continue
    }

    if (SINGLE_OPERATORS.includes(char)) {
      push('operator', index, index + 1)
      index += 1
      continue
    }

    if ('(),;.'.includes(char)) {
      push('punctuation', index, index + 1)
      index += 1
      continue
    }

    note(
      `Encountered the unexpected character ${JSON.stringify(char)} at offset ${index}.`,
    )

    push('operator', index, index + 1)
    index += 1
  }

  return { tokens, problems }
}

class SqlWriter {
  private readonly unit: string
  private readonly lines: string[] = []
  private buffer = ''
  private depth = 0

  constructor(unit: string) {
    this.unit = unit
  }

  get atLineStart(): boolean {
    return this.buffer.trim().length === 0
  }

  space(): void {
    if (this.buffer.length > 0 && !this.buffer.endsWith(' ')) {
      this.buffer += ' '
    }
  }

  trimEnd(): void {
    this.buffer = this.buffer.replace(/[ \t]+$/, '')
  }

  indent(): void {
    if (this.buffer.length === 0) {
      this.buffer = this.unit.repeat(this.depth)
    }
  }

  write(text: string): void {
    if (!text.includes('\n')) {
      this.buffer += text
      return
    }

    const parts = text.split('\n')

    parts.forEach((part, position) => {
      if (position > 0) this.newline(false)
      this.buffer += part
    })
  }

  newline(trim = true): void {
    if (trim && this.buffer.trim().length === 0) {
      this.buffer = ''
      return
    }

    this.lines.push(
      trim ? this.buffer.replace(/[ \t]+$/, '') : this.buffer,
    )

    this.buffer = ''
  }

  blankLine(): void {
    if (this.buffer.trim().length > 0) {
      this.newline()
    }

    if (
      this.lines.length > 0 &&
      this.lines[this.lines.length - 1] !== ''
    ) {
      this.lines.push('')
    }
  }

  open(): void {
    this.depth += 1
  }

  close(): void {
    this.depth = Math.max(0, this.depth - 1)

    if (this.atLineStart) {
      this.buffer = ''
    }
  }

  resetDepth(): void {
    this.depth = 0
  }

  toString(): string {
    if (this.buffer.length > 0) {
      this.lines.push(this.buffer.replace(/[ \t]+$/, ''))
    }

    while (
      this.lines.length > 0 &&
      this.lines[this.lines.length - 1] === ''
    ) {
      this.lines.pop()
    }

    return this.lines.join('\n')
  }
}

function renderToken(
  token: SqlToken,
  options: SqlFormatOptions,
): string {
  if (token.kind !== 'word') return token.raw
  if (!KEYWORDS.has(token.upper)) return token.raw

  if (options.keywordCase === 'upper') return token.upper

  if (options.keywordCase === 'lower') {
    return token.upper.toLowerCase()
  }

  return token.raw
}

function isSubqueryParen(
  tokens: SqlToken[],
  index: number,
): boolean {
  for (let cursor = index + 1; cursor < tokens.length; cursor += 1) {
    const token = tokens[cursor]

    if (token === undefined) return false
    if (token.kind === 'comment') continue

    return (
      token.kind === 'word' &&
      (token.upper === 'SELECT' ||
        token.upper === 'WITH' ||
        token.upper === 'VALUES')
    )
  }

  return false
}

export function formatSql(
  input: string,
  options: SqlFormatOptions,
): FormatResult {
  if (input.trim().length === 0) {
    return {
      ok: false,
      message: 'There is no SQL to format yet.',
      problems: [],
    }
  }

  if (input.length > MAX_INPUT_CHARS) {
    return {
      ok: false,
      message: `This formatter is capped at ${MAX_INPUT_CHARS.toLocaleString()} characters. Split the script or format a single statement at a time.`,
      problems: [],
    }
  }

  const { tokens, problems } = tokenize(input)

  if (tokens.length === 0) {
    return {
      ok: false,
      message: 'No SQL tokens were found in the input.',
      problems,
    }
  }

  const unit =
    options.indent === 'tab'
      ? '\t'
      : ' '.repeat(Number(options.indent))

  const writer = new SqlWriter(unit)
  const parens: { subquery: boolean }[] = []

  let semicolons = 0
  let glueNext = false

  const compact = (): boolean =>
    parens.some((frame) => !frame.subquery)

  const startLine = () => {
    if (writer.atLineStart) writer.indent()
  }

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]

    if (token === undefined) continue

    const previous =
      index > 0 ? tokens[index - 1] ?? null : null

    const adjacent =
      previous !== null && previous.end === token.start

    if (token.kind === 'comment') {
      const ownLine =
        token.newlinesBefore > 0 ||
        token.raw.startsWith('--')

      if (ownLine) {
        if (!writer.atLineStart) writer.newline()

        if (token.newlinesBefore > 1) {
          writer.blankLine()
        }

        startLine()
        writer.write(token.raw)
        writer.newline()
      } else {
        startLine()

        if (!writer.atLineStart) {
          writer.space()
        }

        writer.write(token.raw)
        writer.space()
      }

      continue
    }

    if (token.raw === ';') {
      writer.trimEnd()
      writer.write(';')
      writer.newline()

      semicolons += 1
      parens.length = 0
      writer.resetDepth()

      if (options.blankLineBetweenStatements) {
        writer.blankLine()
      }

      continue
    }

    if (token.raw === ',') {
      writer.trimEnd()

      if (compact()) {
        writer.write(',')
        writer.space()
      } else if (options.commaStyle === 'trailing') {
        writer.write(',')
        writer.newline()
      } else {
        writer.newline()
        startLine()
        writer.write(',')
        writer.space()
      }

      continue
    }

    if (token.raw === '(') {
      startLine()

      if (!writer.atLineStart && !adjacent) {
        writer.space()
      }

      writer.write('(')
      parens.push({
        subquery: isSubqueryParen(tokens, index),
      })

      writer.open()
      continue
    }

    if (token.raw === ')') {
      const frame = parens.pop()

      writer.close()

      if (frame !== undefined && frame.subquery) {
        if (!writer.atLineStart) {
          writer.newline()
        }
      }

      startLine()
      writer.trimEnd()
      writer.write(')')
      continue
    }

    if (token.raw === '.') {
      startLine()
      writer.trimEnd()
      writer.write('.')
      continue
    }

    const isClause =
      token.kind === 'word' &&
      CLAUSE_STARTERS.has(token.upper) &&
      !compact() &&
      !writer.atLineStart &&
      !(
        FUNCTION_LIKE_CLAUSES.has(token.upper) &&
        tokens[index + 1]?.raw === '(' &&
        tokens[index + 1]?.start === token.end
      )

    if (isClause) {
      writer.newline()
    }

    startLine()

    const hugging =
      glueNext ||
      previous === null ||
      previous.raw === '.' ||
      previous.raw === '(' ||
      previous.raw === '::'

    glueNext = false

    if (token.raw === '::') {
      writer.trimEnd()
      writer.write(token.raw)
      glueNext = true
      continue
    }

    if (!hugging && !writer.atLineStart) {
      writer.space()
    }

    writer.write(renderToken(token, options))

    if (
      (token.raw === '-' || token.raw === '+') &&
      (previous === null ||
        previous.kind === 'operator' ||
        previous.raw === '(' ||
        previous.raw === ',')
    ) {
      glueNext = true
    }
  }

  const formattedText = writer.toString()

  const endsWithSemicolon =
    tokens[tokens.length - 1]?.raw === ';'

  const statements = Math.max(
    1,
    semicolons + (endsWithSemicolon ? 0 : 1),
  )

  return {
    ok: true,
    text: formattedText,
    statements,
    tokens: tokens.length,
    problems,
  }
}
