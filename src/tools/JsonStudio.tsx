
import { useMemo, useState } from 'react'
import { Braces, Copy, Minimize2, Sparkles, Trash2 } from 'lucide-react'
import CodeEditor from '../components/CodeEditor'
import Pane from '../components/Pane'
import { copyText } from '../lib/clipboard'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { useLocalDraft } from '../lib/useLocalDraft'
import {
  describeShape,
  formatJson,
  minifyJson,
  validateJson,
  type IndentOption,
  type JsonError,
  type ValidationResult,
} from '../lib/json'

const LIVE_VALIDATION_LIMIT = 2_000_000

const SAMPLE = `{
  "project": "devnexus",
  "version": "0.1.0",
  "localOnly": true,
  "tools": [
    { "id": "json-studio", "status": "built" },
    { "id": "jwt-inspector", "status": "planned" }
  ],
  "limits": { "maxDepth": 32, "timeoutMs": 5000 },
  "tags": ["local-first", "no-upload", "developer-tools"]
}`

const BROKEN_SAMPLE = `{
  "project": "devnexus",
  "tools": ["json-studio" "jwt-inspector"],
  "localOnly": true
}`

type StatusTone = 'idle' | 'ok' | 'err'

function pillClass(tone: StatusTone): string {
  const base =
    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium'
  if (tone === 'ok') return `${base} border-ok/40 bg-ok/10 text-ok`
  if (tone === 'err') return `${base} border-err/40 bg-err/10 text-err`
  return `${base} border-line bg-raised text-ink-soft`
}

export default function JsonStudio() {
  const [source, setSource] = useLocalDraft<string>('json-studio.source', '')
  const [output, setOutput] = useState('')
  const [lastRunSource, setLastRunSource] = useState('')
  const [error, setError] = useState<JsonError | null>(null)
  const [indent, setIndent] = useLocalDraft<IndentOption>('json-studio.indent', '2')
  const [notice, setNotice] = useState<string | null>(null)

  const debouncedSource = useDebouncedValue(source, 300)

  const live = useMemo<ValidationResult | null>(() => {
    if (debouncedSource.trim().length === 0) return null
    if (debouncedSource.length > LIVE_VALIDATION_LIMIT) return null
    return validateJson(debouncedSource)
  }, [debouncedSource])

  const isEmpty = source.trim().length === 0
  const isStale = output.length > 0 && source !== lastRunSource

  let statusTone: StatusTone = 'idle'
  let statusText = 'Waiting for input'

  if (!isEmpty) {
    if (live === null) {
      statusText = 'Live check paused — document too large'
    } else if (live.ok) {
      statusTone = 'ok'
      statusText = `Valid · ${describeShape(live.value)}`
    } else {
      statusTone = 'err'
      statusText =
        live.error.line !== null && live.error.column !== null
          ? `Invalid · line ${live.error.line}, column ${live.error.column}`
          : 'Invalid JSON'
    }
  }

  const excerptWithCaret = error?.excerpt
    ? `${error.excerpt.text}\n${' '.repeat(Math.max(0, error.excerpt.caret))}^`
    : null

  function runTransform(kind: 'format' | 'minify') {
    if (isEmpty) {
      setNotice('Nothing to process yet — paste JSON or load the sample.')
      return
    }

    const result = kind === 'format' ? formatJson(source, indent) : minifyJson(source)
    setLastRunSource(source)
    setNotice(null)

    if (!result.ok) {
      setError(result.error)
      setOutput('')
      return
    }

    setError(null)
    setOutput(result.output)
    setNotice(
      `${kind === 'format' ? 'Formatted' : 'Minified'} · ${result.stats.characters.toLocaleString()} chars, ${result.stats.bytes.toLocaleString()} bytes`,
    )
  }

  async function handleCopy() {
    if (output.length === 0) return
    const copied = await copyText(output)
    setNotice(
      copied
        ? 'Copied output to clipboard.'
        : 'Clipboard blocked by the browser — select the text and press ⌘C.',
    )
  }

  function reset(next: string) {
    setSource(next)
    setOutput('')
    setLastRunSource('')
    setError(null)
    setNotice(null)
  }

  const secondaryButton =
    'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink'

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">JSON Studio</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Format, minify and validate JSON locally. Validation reports the exact
          line and column of the first syntax error. Nothing leaves this tab.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-xs text-ink-soft">
          <span className="text-ink-faint">Indent</span>
          <select
            value={indent}
            onChange={(event) => setIndent(event.target.value as IndentOption)}
            className="bg-transparent text-xs font-medium text-ink outline-none"
          >
            <option value="2">2 spaces</option>
            <option value="4">4 spaces</option>
            <option value="tab">Tab</option>
          </select>
        </label>

        <button
          type="button"
          onClick={() => runTransform('format')}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-semibold text-brand-ink transition-colors hover:bg-brand/90"
        >
          <Braces size={14} />
          Format
        </button>

        <button
          type="button"
          onClick={() => runTransform('minify')}
          className={secondaryButton}
        >
          <Minimize2 size={14} />
          Minify
        </button>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => reset(SAMPLE)} className={secondaryButton}>
            <Sparkles size={14} />
            Sample
          </button>
          <button type="button" onClick={() => reset(BROKEN_SAMPLE)} className={secondaryButton}>
            Broken sample
          </button>
          <button type="button" onClick={() => reset('')} className={secondaryButton}>
            <Trash2 size={14} />
            Clear
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className={pillClass(statusTone)} aria-live="polite">
          {statusText}
        </span>

        {isStale ? (
          <span className="inline-flex items-center rounded-full border border-warn/40 bg-warn/10 px-2.5 py-1 text-[11px] font-medium text-warn">
            Input changed — output is out of date
          </span>
        ) : null}

        {notice ? <span className="text-xs text-ink-soft">{notice}</span> : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          label="Input"
          className="h-[340px] lg:h-[560px]"
          actions={
            <span className="text-[11px] tabular-nums text-ink-faint">
              {source.length.toLocaleString()} chars
            </span>
          }
          footer="Tab inserts two spaces; Shift+Tab leaves the editor. Validation runs ~300 ms after you stop typing."
        >
          <CodeEditor
            ariaLabel="JSON input"
            value={source}
            onChange={setSource}
            placeholder="Paste JSON here, or load the sample above…"
          />
        </Pane>

        <Pane
          label="Output"
          className="h-[340px] lg:h-[560px]"
          tone={error ? 'invalid' : 'default'}
          actions={
            <button
              type="button"
              onClick={handleCopy}
              disabled={output.length === 0}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Copy size={12} />
              Copy
            </button>
          }
          footer={
            error
              ? 'Fix the reported problem in the input, then run Format again.'
              : output.length > 0
                ? `${output.length.toLocaleString()} chars · ${output.split('\n').length.toLocaleString()} lines`
                : 'Output appears here after you run Format or Minify.'
          }
        >
          {error ? (
            <div role="alert" className="h-full overflow-auto p-3 scrollbar-slim">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-err">
                Syntax error
              </p>
              <p className="mt-2 text-sm text-ink">{error.message}</p>

              {error.line !== null && error.column !== null ? (
                <p className="mt-1 text-xs text-ink-faint">
                  Line {error.line}, column {error.column}
                </p>
              ) : (
                <p className="mt-1 text-xs text-ink-faint">
                  This browser did not report a position for the error, so no
                  caret is shown.
                </p>
              )}

              {excerptWithCaret ? (
                <pre className="mt-3 overflow-x-auto rounded-lg border border-line bg-raised p-3 font-mono text-[12px] leading-relaxed text-ink-soft scrollbar-slim">
                  {excerptWithCaret}
                </pre>
              ) : null}
            </div>
          ) : output.length > 0 ? (
            <CodeEditor ariaLabel="JSON output" value={output} readOnly />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center">
              <p className="max-w-xs text-xs leading-relaxed text-ink-faint">
                Nothing here yet. Load the sample, then press{' '}
                <span className="font-medium text-ink-soft">Format</span> to see
                it prettified.
              </p>
            </div>
          )}
        </Pane>
      </div>
    </div>
  )
}
