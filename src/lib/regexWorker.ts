import { runRegex, runReplace, type RegexMatch } from './regex'

export type RegexWorkerRequest = {
  id: number
  pattern: string
  flags: string
  text: string
  replacement: string
}

export type RegexWorkerSuccess = {
  id: number
  ok: true
  matches: RegexMatch[]
  truncated: boolean
  zeroWidthCount: number
  ms: number
  replaceOutput: string | null
}

export type RegexWorkerFailure = {
  id: number
  ok: false
  message: string
}

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<RegexWorkerRequest>) => void) | null
  postMessage: (value: RegexWorkerSuccess | RegexWorkerFailure) => void
}

scope.onmessage = (event) => {
  const { id, pattern, flags, text, replacement } = event.data

  const matched = runRegex(pattern, flags, text)
  if (!matched.ok) {
    scope.postMessage({ id, ok: false, message: matched.message })
    return
  }

  const replaced = runReplace(pattern, flags, text, replacement)

  scope.postMessage({
    id,
    ok: true,
    matches: matched.matches,
    truncated: matched.truncated,
    zeroWidthCount: matched.zeroWidthCount,
    ms: matched.ms,
    replaceOutput: replaced.ok ? replaced.output : null,
  })
}
