
import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Plus, Send, Sparkles, Square, Trash2, X } from 'lucide-react'
import CodeEditor from '../components/CodeEditor'
import Pane from '../components/Pane'
import { copyText } from '../lib/clipboard'
import {
  METHODS,
  formatBytes,
  formatDuration,
  methodHasBody,
  performRequest,
  statusTone,
  tryFormatJson,
  validateHeaderRows,
  type HttpMethod,
  type RequestOutcome,
} from '../lib/http'

type HeaderRow = { id: string; name: string; value: string }

let rowSeq = 0
function newRow(name = '', value = ''): HeaderRow {
  rowSeq += 1
  return { id: `h${rowSeq}`, name, value }
}

type HistoryEntry = {
  id: string
  method: HttpMethod
  url: string
  status: number | null
  ms: number
  at: number
}

const GET_SAMPLE = {
  method: 'GET' as HttpMethod,
  url: 'https://api.github.com/repos/facebook/react',
  headers: [newRow('Accept', 'application/vnd.github+json')],
  body: '',
}

const POST_SAMPLE = {
  method: 'POST' as HttpMethod,
  url: 'https://httpbin.org/post',
  headers: [newRow('Content-Type', 'application/json')],
  body: `{\n  "tool": "devnexus",\n  "localOnly": true,\n  "tags": ["json", "jwt", "regex"]\n}`,
}

const secondaryButton =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink'

function pillFor(status: number): string {
  const base =
    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums'
  const tone = statusTone(status)
  if (tone === 'ok') return `${base} border-ok/40 bg-ok/10 text-ok`
  if (tone === 'warn') return `${base} border-warn/40 bg-warn/10 text-warn`
  if (tone === 'err') return `${base} border-err/40 bg-err/10 text-err`
  return `${base} border-line bg-raised text-ink-soft`
}

export default function ApiPlayground() {
  const [method, setMethod] = useState<HttpMethod>('GET')
  const [url, setUrl] = useState('')
  const [rows, setRows] = useState<HeaderRow[]>([newRow()])
  const [body, setBody] = useState('')
  const [timeoutMs, setTimeoutMs] = useState(15000)

  const [running, setRunning] = useState(false)
  const [outcome, setOutcome] = useState<RequestOutcome | null>(null)
  const [view, setView] = useState<'pretty' | 'raw'>('pretty')
  const [notice, setNotice] = useState<string | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])

  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => abortRef.current?.abort()
  }, [])

  const pretty = useMemo(() => {
    if (!outcome || !outcome.ok) return null
    return tryFormatJson(outcome.bodyText)
  }, [outcome])

  const shownBody = useMemo(() => {
    if (!outcome || !outcome.ok) return ''
    if (view === 'raw' || !pretty) return outcome.bodyText
    return pretty.text
  }, [outcome, view, pretty])

  async function send() {
    if (running) return

    if (url.trim().length === 0) {
      setNotice('Enter a URL first — for example https://api.github.com/repos/facebook/react')
      return
    }

    const headers = validateHeaderRows(rows)
    if ('error' in headers) {
      setNotice(headers.error)
      return
    }

    const controller = new AbortController()
    abortRef.current = controller
    setRunning(true)
    setNotice(null)

    const startedAt = Date.now()
    const result = await performRequest(
      {
        method,
        url,
        headers: headers.headers,
        body: methodHasBody(method) ? body : null,
        timeoutMs,
      },
      controller.signal,
    )

    abortRef.current = null
    setRunning(false)
    setOutcome(result)
    setView('pretty')

   if (!('kind' in result) || result.kind !== 'aborted')  {
      setHistory((previous) =>
        [
          {
            id: `r${startedAt}-${previous.length}`,
            method,
            url: url.trim(),
            status: result.ok ? result.status : null,
            ms: result.ms,
            at: startedAt,
          },
          ...previous,
        ].slice(0, 8),
      )
    }
  }

  const sendRef = useRef<() => void>(() => {})
  useEffect(() => {
    sendRef.current = () => void send()
  })

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault()
        sendRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function loadSample(kind: 'get' | 'post') {
    const sample = kind === 'get' ? GET_SAMPLE : POST_SAMPLE
    setMethod(sample.method)
    setUrl(sample.url)
    setRows(sample.headers.map((row) => newRow(row.name, row.value)))
    setBody(sample.body)
    setOutcome(null)
    setNotice(`Loaded the ${kind.toUpperCase()} sample. Press Send when ready.`)
  }

  function restore(entry: HistoryEntry) {
    setMethod(entry.method)
    setUrl(entry.url)
    setNotice('Restored the URL and method from history. Headers and body were not stored.')
  }

  function reset() {
    setUrl('')
    setRows([newRow()])
    setBody('')
    setOutcome(null)
    setNotice(null)
  }

  async function copyBody() {
    if (shownBody.length === 0) return
    const copied = await copyText(shownBody)
    setNotice(
      copied
        ? 'Response body copied to clipboard.'
        : 'Clipboard blocked by the browser — select the text and press ⌘C.',
    )
  }

  const canSend = !running && url.trim().length > 0

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">API Playground</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Send an HTTP request straight from this tab and read the response.
          Nothing is proxied — the request goes directly from your browser to the
          URL you type.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => loadSample('get')} className={secondaryButton}>
          <Sparkles size={14} />
          GET sample
        </button>
        <button type="button" onClick={() => loadSample('post')} className={secondaryButton}>
          POST sample
        </button>
        <button type="button" onClick={reset} className={secondaryButton}>
          <Trash2 size={14} />
          Clear
        </button>
      </div>

      <section className="rounded-2xl border border-line bg-panel p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            value={method}
            aria-label="HTTP method"
            onChange={(event) => setMethod(event.target.value as HttpMethod)}
            className="h-9 shrink-0 rounded-lg border border-line bg-canvas px-2 font-mono text-xs font-semibold text-ink outline-none focus:border-brand/60"
          >
            {METHODS.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </select>

          <input
            type="url"
            value={url}
            aria-label="Request URL"
            onChange={(event) => setUrl(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void send()
              }
            }}
            placeholder="https://api.example.com/items"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 font-mono text-xs text-ink outline-none placeholder:text-ink-faint focus:border-brand/60"
          />

          {running ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-err/50 bg-err/10 px-3.5 text-xs font-semibold text-err transition-colors hover:bg-err/15"
            >
              <Square size={13} />
              Cancel
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void send()}
              disabled={!canSend}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-brand px-3.5 text-xs font-semibold text-brand-ink transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send size={13} />
              Send
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-ink-faint">
          <label className="inline-flex items-center gap-1.5">
            <span>Timeout</span>
            <select
              value={timeoutMs}
              onChange={(event) => setTimeoutMs(Number(event.target.value))}
              className="rounded border border-line bg-canvas px-1.5 py-0.5 text-[11px] text-ink-soft outline-none focus:border-brand/60"
            >
              <option value={5000}>5 s</option>
              <option value={15000}>15 s</option>
              <option value={30000}>30 s</option>
            </select>
          </label>
          <span className="hidden sm:inline">⌘/Ctrl + Enter sends</span>
          <span className="hidden sm:inline">Cookies are never attached</span>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-line bg-panel">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Headers
          </p>
          <span className="text-[11px] text-ink-faint">
            {rows.filter((row) => row.name.trim().length > 0).length} set
          </span>
          <button
            type="button"
            onClick={() => setRows((previous) => [...previous, newRow()])}
            className="ml-auto inline-flex h-7 items-center gap-1 rounded-md border border-line px-2 text-[11px] font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink"
          >
            <Plus size={12} />
            Add row
          </button>
        </div>

        <div className="space-y-1.5 p-2">
          {rows.map((row) => (
            <div key={row.id} className="flex items-center gap-1.5">
              <input
                value={row.name}
                aria-label="Header name"
                onChange={(event) =>
                  setRows((previous) =>
                    previous.map((entry) =>
                      entry.id === row.id ? { ...entry, name: event.target.value } : entry,
                    ),
                  )
                }
                placeholder="Header name"
                spellCheck={false}
                className="h-8 min-w-0 flex-[2] rounded-md border border-line bg-canvas px-2 font-mono text-[11px] text-ink outline-none placeholder:text-ink-faint focus:border-brand/60"
              />
              <input
                value={row.value}
                aria-label="Header value"
                onChange={(event) =>
                  setRows((previous) =>
                    previous.map((entry) =>
                      entry.id === row.id ? { ...entry, value: event.target.value } : entry,
                    ),
                  )
                }
                placeholder="Value"
                spellCheck={false}
                className="h-8 min-w-0 flex-[3] rounded-md border border-line bg-canvas px-2 font-mono text-[11px] text-ink outline-none placeholder:text-ink-faint focus:border-brand/60"
              />
              <button
                type="button"
                aria-label="Remove header"
                onClick={() =>
                  setRows((previous) =>
                    previous.length === 1
                      ? [newRow()]
                      : previous.filter((entry) => entry.id !== row.id),
                  )
                }
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-line text-ink-faint transition-colors hover:bg-raised hover:text-ink"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>

        <p className="border-t border-line px-3 py-2 text-[11px] leading-relaxed text-ink-faint">
          Browsers silently drop forbidden headers such as{' '}
          <span className="font-mono">Host</span>,{' '}
          <span className="font-mono">Content-Length</span>,{' '}
          <span className="font-mono">Origin</span> and{' '}
          <span className="font-mono">Cookie</span>. If a header seems ignored,
          that is why.
        </p>
      </section>

      {methodHasBody(method) ? (
        <Pane
          label="Request body"
          className="h-[200px]"
          actions={
            <span className="text-[11px] tabular-nums text-ink-faint">
              {body.length.toLocaleString()} chars
            </span>
          }
          footer="Sent verbatim. Set Content-Type yourself — this tool does not guess it."
        >
          <CodeEditor
            ariaLabel="Request body"
            value={body}
            onChange={setBody}
            placeholder={'{\n  "key": "value"\n}'}
          />
        </Pane>
      ) : (
        <p className="text-[11px] text-ink-faint">
          {method} requests carry no body in this tool. Switch to POST, PUT or
          PATCH to add one.
        </p>
      )}

      {notice ? (
        <p aria-live="polite" className="text-xs text-ink-soft">
          {notice}
        </p>
      ) : null}

      <Pane
        label="Response"
        className="h-[360px]"
        tone={outcome && !outcome.ok ? 'invalid' : 'default'}
        actions={
          <div className="flex items-center gap-1.5">
            {outcome && outcome.ok ? (
              <>
                <div className="inline-flex overflow-hidden rounded-md border border-line">
                  {(['pretty', 'raw'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setView(mode)}
                      className={`px-2 py-1 text-[11px] font-medium capitalize transition-colors ${
                        view === mode
                          ? 'bg-raised text-ink'
                          : 'text-ink-faint hover:text-ink-soft'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void copyBody()}
                  disabled={shownBody.length === 0}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Copy size={12} />
                  Copy
                </button>
              </>
            ) : null}
          </div>
        }
        footer={
          outcome && outcome.ok
            ? `${formatDuration(outcome.ms)} · ${formatBytes(outcome.bytes)} · ${
                outcome.contentType ?? 'no content-type'
              }${outcome.redirected ? ` · redirected to ${outcome.finalUrl}` : ''}`
            : 'The response body appears here. Pretty view only claims JSON when the body actually parses.'
        }
      >
        {!outcome ? (
          <div className="flex h-full items-center justify-center p-6 text-center">
            <p className="max-w-sm text-xs leading-relaxed text-ink-faint">
              {running
                ? 'Waiting for a response…'
                : 'No request sent yet. Load a sample, or type a URL and press Send.'}
            </p>
          </div>
        ) : outcome.ok ? (
          <div className="flex h-full flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
              <span className={pillFor(outcome.status)}>
                {outcome.status} {outcome.statusText || ''}
              </span>
              <span className="text-[11px] tabular-nums text-ink-faint">
                {formatDuration(outcome.ms)} · {formatBytes(outcome.bytes)}
              </span>
              {pretty && !pretty.isJson && view === 'pretty' ? (
                <span className="text-[11px] text-warn">
                  Body looks like JSON but did not parse — showing it raw.
                </span>
              ) : null}
              {outcome.truncated ? (
                <span className="text-[11px] text-warn">
                  Showing the first 200,000 characters only.
                </span>
              ) : null}
            </div>

            <div className="min-h-0 flex-1">
              <CodeEditor
                ariaLabel="Response body"
                value={
                  shownBody.length > 0
                    ? shownBody
                    : '(empty response body)'
                }
                readOnly
              />
            </div>

            <details className="shrink-0 border-t border-line">
              <summary className="cursor-pointer px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint hover:text-ink-soft">
                Response headers ({outcome.headers.length})
              </summary>
              <ul className="max-h-40 overflow-auto px-3 pb-2 scrollbar-slim">
                {outcome.headers.length === 0 ? (
                  <li className="py-1 text-[11px] text-ink-faint">
                    None exposed. Cross-origin responses only reveal an allowlisted
                    subset of headers.
                  </li>
                ) : (
                  outcome.headers.map((header) => (
                    <li
                      key={header.name}
                      className="flex gap-2 border-b border-line/60 py-1 last:border-b-0"
                    >
                      <span className="w-40 shrink-0 truncate font-mono text-[11px] text-ink-soft">
                        {header.name}
                      </span>
                      <span className="min-w-0 break-all font-mono text-[11px] text-ink-faint">
                        {header.value}
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </details>
          </div>
        ) : (
          <div role="alert" className="h-full overflow-auto p-3 scrollbar-slim">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-err">
              Request failed
            </p>
            <p className="mt-2 text-sm text-ink">{outcome.message}</p>
            {outcome.detail ? (
              <p className="mt-1 font-mono text-[11px] text-ink-faint">{outcome.detail}</p>
            ) : null}

            {outcome.kind === 'network' ? (
              <div className="mt-3 rounded-lg border border-line bg-raised p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                  Most likely causes
                </p>
                <ul className="mt-2 space-y-1 text-xs leading-relaxed text-ink-soft">
                  <li>
                    <span className="font-medium text-ink">CORS</span> — the API did
                    not send{' '}
                    <span className="font-mono text-[11px]">
                      Access-Control-Allow-Origin
                    </span>{' '}
                    for this origin. Browsers hide the real reason, so a bare
                    &quot;Failed to fetch&quot; usually means this.
                  </li>
                  <li>
                    <span className="font-medium text-ink">Mixed content</span> — an{' '}
                    <span className="font-mono text-[11px]">http://</span> URL from a
                    page served over https.
                  </li>
                  <li>
                    <span className="font-medium text-ink">DNS or offline</span> — the
                    host does not resolve, or the network dropped.
                  </li>
                  <li>
                    <span className="font-medium text-ink">Private network</span> —{' '}
                    <span className="font-mono text-[11px]">localhost</span> APIs are
                    reachable; a server on your LAN usually is not.
                  </li>
                </ul>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
                  A proxy would bypass this, and it is deliberately not built: your
                  request would then leave your machine.
                </p>
              </div>
            ) : null}
          </div>
        )}
      </Pane>

      {history.length > 0 ? (
        <section className="overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              Session history
            </p>
            <span className="text-[11px] text-ink-faint">
              in memory only — cleared on reload
            </span>
            <button
              type="button"
              onClick={() => setHistory([])}
              className="ml-auto text-[11px] text-ink-faint transition-colors hover:text-ink"
            >
              Clear
            </button>
          </div>
          <ul className="divide-y divide-line">
            {history.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => restore(entry)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-raised"
                >
                  <span className="w-14 shrink-0 font-mono text-[11px] font-semibold text-ink-soft">
                    {entry.method}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-soft">
                    {entry.url}
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[11px] tabular-nums ${
                      entry.status === null
                        ? 'text-err'
                        : entry.status >= 400
                          ? 'text-err'
                          : 'text-ok'
                    }`}
                  >
                    {entry.status ?? 'ERR'}
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-ink-faint">
                    {formatDuration(entry.ms)}
                  </span>
                  <span className="shrink-0 text-[11px] text-ink-faint">
                    {new Date(entry.at).toLocaleTimeString()}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
