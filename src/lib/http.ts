export const MAX_DISPLAY_CHARS = 200_000

export const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD'

export const METHODS: readonly HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
]

export function methodHasBody(method: HttpMethod): boolean {
  return method === 'POST' || method === 'PUT' || method === 'PATCH'
}

export type RequestInput = {
  method: HttpMethod
  url: string
  headers: Record<string, string>
  body: string | null
  timeoutMs: number
}

export type ResponseHeader = { name: string; value: string }

export type SuccessOutcome = {
  ok: true
  status: number
  statusText: string
  headers: ResponseHeader[]
  bodyText: string
  bytes: number
  ms: number
  truncated: boolean
  contentType: string | null
  redirected: boolean
  finalUrl: string
}

export type FailureKind =
  | 'timeout'
  | 'aborted'
  | 'network'
  | 'invalid-url'
  | 'invalid-headers'
  | 'unknown'

export type FailureOutcome = {
  ok: false
  kind: FailureKind
  message: string
  detail: string | null
  ms: number
}

export type RequestOutcome = SuccessOutcome | FailureOutcome

export function statusTone(status: number): 'ok' | 'warn' | 'err' | 'neutral' {
  if (status >= 200 && status < 300) return 'ok'
  if (status >= 300 && status < 400) return 'warn'
  if (status >= 400) return 'err'
  return 'neutral'
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

export function tryFormatJson(text: string): {
  text: string
  isJson: boolean
  error: string | null
} {
  const trimmed = text.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
    return { text, isJson: false, error: null }
  }

  try {
    return { text: JSON.stringify(JSON.parse(trimmed), null, 2), isJson: true, error: null }
  } catch (error) {
    return {
      text,
      isJson: false,
      error: error instanceof Error ? error.message : 'the body could not be parsed as JSON',
    }
  }
}

export function validateHeaderRows(
  rows: { name: string; value: string }[],
): { headers: Record<string, string> } | { error: string } {
  const headers: Record<string, string> = {}

  for (const row of rows) {
    const name = row.name.trim()
    if (name.length === 0) continue

    if (!HEADER_NAME_PATTERN.test(name)) {
      return {
        error: `"${name}" is not a valid header name. Header names may only contain letters, digits and ! # $ % & ' * + - . ^ _ \` | ~`,
      }
    }

    headers[name] = row.value
  }

  return { headers }
}

export async function performRequest(
  input: RequestInput,
  external: AbortSignal,
): Promise<RequestOutcome> {
  let target: URL
  try {
    target = new URL(input.url.trim())
  } catch {
    return {
      ok: false,
      kind: 'invalid-url',
      message: 'That is not a valid absolute URL.',
      detail: 'Include the scheme and host, for example https://api.example.com/items.',
      ms: 0,
    }
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return {
      ok: false,
      kind: 'invalid-url',
      message: `Only http and https URLs can be requested, but this one uses ${target.protocol}`,
      detail: null,
      ms: 0,
    }
  }

  const controller = new AbortController()
  let timedOut = false

  const onExternalAbort = () => controller.abort()
  if (external.aborted) {
    controller.abort()
  } else {
    external.addEventListener('abort', onExternalAbort, { once: true })
  }

  const timeoutId = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, input.timeoutMs)

  const started = performance.now()

  try {
    const response = await fetch(target.toString(), {
      method: input.method,
      headers: input.headers,
      body: methodHasBody(input.method) ? input.body ?? undefined : undefined,
      signal: controller.signal,
      mode: 'cors',
      credentials: 'omit',
      redirect: 'follow',
      cache: 'no-store',
    })

    const buffer = await response.arrayBuffer()
    const ms = Math.round(performance.now() - started)
    const bytes = buffer.byteLength
    const decoded = new TextDecoder('utf-8').decode(buffer)
    const truncated = decoded.length > MAX_DISPLAY_CHARS

    const headers: ResponseHeader[] = []
    response.headers.forEach((value, name) => {
      headers.push({ name, value })
    })
    headers.sort((a, b) => a.name.localeCompare(b.name))

    return {
      ok: true,
      status: response.status,
      statusText: response.statusText,
      headers,
      bodyText: truncated ? decoded.slice(0, MAX_DISPLAY_CHARS) : decoded,
      bytes,
      ms,
      truncated,
      contentType: response.headers.get('content-type'),
      redirected: response.redirected,
      finalUrl: response.url,
    }
  } catch (error) {
    const ms = Math.round(performance.now() - started)

    if (timedOut) {
      return {
        ok: false,
        kind: 'timeout',
        message: `No response within ${Math.round(input.timeoutMs / 1000)} s — the request was cancelled.`,
        detail: 'The server may be slow, unreachable, or waiting on a TCP timeout the browser cannot shorten.',
        ms,
      }
    }

    if (external.aborted) {
      return {
        ok: false,
        kind: 'aborted',
        message: 'Request cancelled.',
        detail: null,
        ms,
      }
    }

    const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error)

    return {
      ok: false,
      kind: 'network',
      message: 'The request did not produce a readable response.',
      detail,
      ms,
    }
  } finally {
    window.clearTimeout(timeoutId)
    external.removeEventListener('abort', onExternalAbort)
  }
}
