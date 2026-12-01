export type IndentOption = '2' | '4' | 'tab'

export type JsonError = {
  message: string
  index: number | null
  line: number | null
  column: number | null
  excerpt: { text: string; caret: number } | null
}

export type ValidationResult =
  | { ok: true; value: unknown; error: null }
  | { ok: false; value: null; error: JsonError }

export type JsonStats = {
  characters: number
  bytes: number
  lines: number
  shape: string
}

export type TransformResult =
  | { ok: true; output: string; stats: JsonStats }
  | { ok: false; error: JsonError }

const MAX_EXCERPT = 108

export function positionToLineColumn(source: string, index: number) {
  const clamped = Math.max(0, Math.min(index, source.length))
  let line = 1
  let lineStart = 0

  for (let cursor = 0; cursor < clamped; cursor += 1) {
    if (source.charCodeAt(cursor) === 10) {
      line += 1
      lineStart = cursor + 1
    }
  }

  return { line, column: clamped - lineStart + 1 }
}

export function lineColumnToIndex(
  source: string,
  line: number,
  column: number,
): number | null {
  if (line < 1 || column < 1) return null

  const lines = source.split('\n')
  if (line > lines.length) return null

  let index = 0
  for (let cursor = 0; cursor < line - 1; cursor += 1) {
    index += lines[cursor].length + 1
  }

  return Math.min(index + column - 1, source.length)
}

function buildExcerpt(source: string, index: number) {
  const clamped = Math.max(0, Math.min(index, source.length))
  const lineStart = source.lastIndexOf('\n', clamped - 1) + 1
  const lineEndRaw = source.indexOf('\n', clamped)
  const lineEnd = lineEndRaw === -1 ? source.length : lineEndRaw

  // Tabs are swapped 1:1 for spaces so the caret stays aligned.
  const raw = source.slice(lineStart, lineEnd).replace(/\t/g, ' ')
  const caret = clamped - lineStart

  if (raw.length <= MAX_EXCERPT) {
    return { text: raw, caret }
  }

  const windowStart = Math.max(0, Math.min(caret - 40, raw.length - MAX_EXCERPT))
  const windowEnd = Math.min(raw.length, windowStart + MAX_EXCERPT)
  const prefix = windowStart > 0 ? '…' : ''
  const suffix = windowEnd < raw.length ? '…' : ''

  return {
    text: prefix + raw.slice(windowStart, windowEnd) + suffix,
    caret: caret - windowStart + prefix.length,
  }
}

export function describeJsonError(caught: unknown, source: string): JsonError {
  const raw = caught instanceof Error ? caught.message : String(caught)

  const message = raw
    .replace(/^JSON\.parse:\s*/i, '')
    .replace(/^JSON Parse error:\s*/i, '')
    .replace(/\s+in JSON at position \d+.*$/i, '')
    .trim()

  let index: number | null = null
  const positionMatch = raw.match(/at position (\d+)/i)
  if (positionMatch) {
    const parsed = Number(positionMatch[1])
    if (Number.isFinite(parsed)) index = parsed
  }

  let line: number | null = null
  let column: number | null = null

  if (index !== null) {
    const computed = positionToLineColumn(source, index)
    line = computed.line
    column = computed.column
  } else {
    const lineColumnMatch = raw.match(/line (\d+) column (\d+)/i)
    if (lineColumnMatch) {
      line = Number(lineColumnMatch[1])
      column = Number(lineColumnMatch[2])
      index = lineColumnToIndex(source, line, column)
    }
  }

  return {
    message: message.length > 0 ? message : 'The document is not valid JSON.',
    index,
    line,
    column,
    excerpt: index !== null ? buildExcerpt(source, index) : null,
  }
}

export function validateJson(source: string): ValidationResult {
  if (source.trim().length === 0) {
    return {
      ok: false,
      value: null,
      error: {
        message: 'Nothing to validate yet — paste a JSON document or load the sample.',
        index: null,
        line: null,
        column: null,
        excerpt: null,
      },
    }
  }

  try {
    return { ok: true, value: JSON.parse(source), error: null }
  } catch (caught) {
    return { ok: false, value: null, error: describeJsonError(caught, source) }
  }
}

export function describeShape(value: unknown): string {
  if (value === null) return 'Null'

  if (Array.isArray(value)) {
    return `Array · ${value.length} item${value.length === 1 ? '' : 's'}`
  }

  switch (typeof value) {
    case 'object': {
      const keys = Object.keys(value as Record<string, unknown>).length
      return `Object · ${keys} key${keys === 1 ? '' : 's'}`
    }
    case 'string':
      return 'String'
    case 'number':
      return 'Number'
    case 'boolean':
      return 'Boolean'
    default:
      return 'Value'
  }
}

function buildStats(value: unknown, output: string): JsonStats {
  return {
    characters: output.length,
    bytes: new TextEncoder().encode(output).length,
    lines: output.split('\n').length,
    shape: describeShape(value),
  }
}

export function formatJson(source: string, indent: IndentOption): TransformResult {
  const validated = validateJson(source)
  if (!validated.ok) return { ok: false, error: validated.error }

  const space = indent === 'tab' ? '\t' : indent === '4' ? 4 : 2
  const output = JSON.stringify(validated.value, null, space)

  return { ok: true, output, stats: buildStats(validated.value, output) }
}

export function minifyJson(source: string): TransformResult {
  const validated = validateJson(source)
  if (!validated.ok) return { ok: false, error: validated.error }

  const output = JSON.stringify(validated.value)

  return { ok: true, output, stats: buildStats(validated.value, output) }
}
