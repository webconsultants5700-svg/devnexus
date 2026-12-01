export type FlagName = 'g' | 'i' | 'm' | 's' | 'u'

export type FlagSpec = {
  name: FlagName
  title: string
  description: string
}

export const FLAG_ORDER: readonly FlagName[] = ['g', 'i', 'm', 's', 'u']

export const FLAGS: readonly FlagSpec[] = [
  {
    name: 'g',
    title: 'global',
    description:
      'Find every match. Without g only the first match is reported — that is JavaScript behaviour, not a shortcut in this tool.',
  },
  {
    name: 'i',
    title: 'ignore case',
    description: 'Match letters regardless of case.',
  },
  {
    name: 'm',
    title: 'multiline',
    description: '^ and $ also match at the start and end of every line.',
  },
  {
    name: 's',
    title: 'dotall',
    description: '. also matches line breaks.',
  },
  {
    name: 'u',
    title: 'unicode',
    description:
      'Full Unicode syntax: code-point escapes and astral characters are matched correctly.',
  },
]

export const MAX_MATCHES = 5_000
export const MAX_MATCH_ROWS = 300
export const MAX_RENDERED_SEGMENTS = 2_000

export type RegexMatch = {
  index: number
  end: number
  value: string
  groups: (string | undefined)[]
  named: Record<string, string | undefined>
}

export type RunSuccess = {
  ok: true
  matches: RegexMatch[]
  truncated: boolean
  zeroWidthCount: number
  ms: number
}

export type RunFailure = { ok: false; message: string }

export type RunResult = RunSuccess | RunFailure

export type CompileResult = { ok: true; regex: RegExp } | { ok: false; message: string }

export type Segment = {
  text: string
  matchIndex: number | null
  zeroWidth: boolean
}

export function normalizeFlags(input: string): string {
  const set = new Set<string>()
  for (const character of input) {
    if ((FLAG_ORDER as readonly string[]).includes(character)) set.add(character)
  }
  return FLAG_ORDER.filter((flag) => set.has(flag)).join('')
}

export function toggleFlag(flags: string, flag: FlagName): string {
  const set = new Set(normalizeFlags(flags).split('').filter(Boolean))
  if (set.has(flag)) set.delete(flag)
  else set.add(flag)
  return FLAG_ORDER.filter((entry) => set.has(entry)).join('')
}

function friendlyMessage(caught: unknown): string {
  const raw = caught instanceof Error ? caught.message : String(caught)

  let message = raw.replace(/^Invalid regular expression:\s*/i, '')

  // V8 and JavaScriptCore echo the pattern back as "/pattern/flags: reason".
  // Greedy by design: the pattern itself may contain "/: ".
  const echoed = message.match(/^\/[\s\S]*\/[a-z]*:\s*/)
  if (echoed) message = message.slice(echoed[0].length)

  const trimmed = message.trim()
  return trimmed.length > 0 ? trimmed : 'This is not a valid regular expression.'
}

export function compileRegex(pattern: string, flags: string): CompileResult {
  try {
    return { ok: true, regex: new RegExp(pattern, normalizeFlags(flags)) }
  } catch (caught) {
    return { ok: false, message: friendlyMessage(caught) }
  }
}

function toMatch(found: RegExpExecArray): RegexMatch {
  const groups: (string | undefined)[] = []
  for (let index = 1; index < found.length; index += 1) {
    groups.push(found[index])
  }

  return {
    index: found.index,
    end: found.index + found[0].length,
    value: found[0],
    groups,
    named: found.groups ? { ...found.groups } : {},
  }
}

export function runRegex(
  pattern: string,
  flags: string,
  text: string,
  limit: number = MAX_MATCHES,
): RunResult {
  const compiled = compileRegex(pattern, flags)
  if (!compiled.ok) return { ok: false, message: compiled.message }

  const { regex } = compiled
  const started = performance.now()
  const matches: RegexMatch[] = []
  let zeroWidthCount = 0

  if (!regex.global) {
    const single = regex.exec(text)
    if (single) {
      matches.push(toMatch(single))
      if (single[0].length === 0) zeroWidthCount = 1
    }
    return {
      ok: true,
      matches,
      truncated: false,
      zeroWidthCount,
      ms: Math.round(performance.now() - started),
    }
  }

  let truncated = false
  regex.lastIndex = 0

  for (;;) {
    const found = regex.exec(text)
    if (found === null) break

    matches.push(toMatch(found))
    if (found[0].length === 0) zeroWidthCount += 1

    if (matches.length >= limit) {
      truncated = true
      break
    }

    if (found[0].length === 0) {
      // A zero-length match does not advance lastIndex, so stepping it manually
      // is what prevents this loop from running forever.
      const next = regex.lastIndex + 1
      if (next > text.length) break
      regex.lastIndex = next
    }
  }

  return {
    ok: true,
    matches,
    truncated,
    zeroWidthCount,
    ms: Math.round(performance.now() - started),
  }
}

export function runReplace(
  pattern: string,
  flags: string,
  text: string,
  replacement: string,
): { ok: true; output: string } | { ok: false; message: string } {
  const compiled = compileRegex(pattern, flags)
  if (!compiled.ok) return { ok: false, message: compiled.message }

  try {
    return { ok: true, output: text.replace(compiled.regex, replacement) }
  } catch (caught) {
    return {
      ok: false,
      message: caught instanceof Error ? caught.message : 'Replacement failed.',
    }
  }
}

export function buildSegments(text: string, matches: RegexMatch[]): Segment[] {
  const segments: Segment[] = []
  let cursor = 0

  matches.forEach((match, position) => {
    // Overlapping matches cannot normally occur while lastIndex advances, but
    // guard anyway so rendering can never duplicate text.
    if (match.index < cursor) return

    if (match.index > cursor) {
      segments.push({ text: text.slice(cursor, match.index), matchIndex: null, zeroWidth: false })
    }

    if (match.value.length === 0) {
      segments.push({ text: '', matchIndex: position, zeroWidth: true })
      return
    }

    segments.push({ text: match.value, matchIndex: position, zeroWidth: false })
    cursor = match.end
  })

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), matchIndex: null, zeroWidth: false })
  }

  return segments
}
