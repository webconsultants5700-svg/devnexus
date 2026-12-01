import {
  MAX_MATCHES,
  compileRegex,
  runRegex,
  runReplace,
  type RegexMatch,
} from './regex'
import type {
  RegexWorkerRequest,
  RegexWorkerSuccess,
} from './regexWorker'

export const REGEX_TIMEOUT_MS = 1_500
export const FALLBACK_TEXT_LIMIT = 10_000

export type RunnerResult = {
  ok: boolean
  matches: RegexMatch[]
  truncated: boolean
  zeroWidthCount: number
  ms: number
  replaceOutput: string | null
  message: string | null
  timedOut: boolean
  usedFallback: boolean
}

function emptyResult(overrides: Partial<RunnerResult>): RunnerResult {
  return {
    ok: false,
    matches: [],
    truncated: false,
    zeroWidthCount: 0,
    ms: 0,
    replaceOutput: null,
    message: null,
    timedOut: false,
    usedFallback: false,
    ...overrides,
  }
}

let sequence = 0

function runOnMainThread(input: RegexWorkerRequest): RunnerResult {
  const capped =
    input.text.length > FALLBACK_TEXT_LIMIT
      ? input.text.slice(0, FALLBACK_TEXT_LIMIT)
      : input.text

  const matched = runRegex(input.pattern, input.flags, capped)
  if (!matched.ok) {
    return emptyResult({ message: matched.message, usedFallback: true })
  }

  const replaced = runReplace(input.pattern, input.flags, capped, input.replacement)

  return {
    ok: true,
    matches: matched.matches,
    truncated: matched.truncated || capped.length !== input.text.length,
    zeroWidthCount: matched.zeroWidthCount,
    ms: matched.ms,
    replaceOutput: replaced.ok ? replaced.output : null,
    message: null,
    timedOut: false,
    usedFallback: true,
  }
}

export async function runRegexSafely(input: {
  pattern: string
  flags: string
  text: string
  replacement: string
}): Promise<RunnerResult> {
  // Syntax errors surface instantly, so they never need a worker round trip.
  const compiled = compileRegex(input.pattern, input.flags)
  if (!compiled.ok) {
    return emptyResult({ message: compiled.message })
  }

  const request: RegexWorkerRequest = {
    id: (sequence += 1),
    pattern: input.pattern,
    flags: input.flags,
    text: input.text,
    replacement: input.replacement,
  }

  let worker: Worker
  try {
    worker = new Worker(new URL('./regexWorker.ts', import.meta.url), {
      type: 'module',
    })
  } catch {
    return runOnMainThread(request)
  }

  return new Promise<RunnerResult>((resolve) => {
    let settled = false

    const finish = (result: RunnerResult) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      worker.terminate()
      resolve(result)
    }

    const timer = window.setTimeout(() => {
      finish(
        emptyResult({
          timedOut: true,
          ms: REGEX_TIMEOUT_MS,
          message: `Matching stopped after ${REGEX_TIMEOUT_MS} ms. The pattern is very likely backtracking catastrophically on this input — the worker was killed so this tab stayed responsive.`,
        }),
      )
    }, REGEX_TIMEOUT_MS)

    worker.onmessage = (event: MessageEvent<RegexWorkerSuccess | { id: number; ok: false; message: string }>) => {
      const data = event.data
      if (data.id !== request.id) return

      if (!data.ok) {
        finish(emptyResult({ message: data.message }))
        return
      }

      finish({
        ok: true,
        matches: data.matches,
        truncated: data.truncated,
        zeroWidthCount: data.zeroWidthCount,
        ms: data.ms,
        replaceOutput: data.replaceOutput,
        message: null,
        timedOut: false,
        usedFallback: false,
      })
    }

    worker.onerror = () => {
      finish(runOnMainThread(request))
    }

    worker.postMessage(request)
  })
}

export const MATCH_LIMIT = MAX_MATCHES
