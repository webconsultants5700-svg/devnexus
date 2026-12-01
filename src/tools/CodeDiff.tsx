
import { useMemo, useState } from 'react'
import { ArrowLeftRight, Copy, Sparkles, Trash2 } from 'lucide-react'
import CodeEditor from '../components/CodeEditor'
import Pane from '../components/Pane'
import { copyText } from '../lib/clipboard'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { useLocalDraft } from '../lib/useLocalDraft'
import {
  CONTEXT_OPTIONS,
  MAX_RENDER_ROWS,
  buildHunks,
  computeDiff,
  toUnifiedPatch,
  type DiffRow,
  type WhitespaceMode,
} from '../lib/diff'

type ViewMode = 'unified' | 'split'

const SAMPLE_LEFT = `export const config = {
  name: 'devnexus',
  version: '0.1.0',
  tools: ['json-studio', 'jwt-inspector'],
}

export function describe(tool) {
  return \`Tool: \${tool.id}\`
}

export const limits = {
  maxDepth: 32,
  timeoutMs: 5000,
}
`

const SAMPLE_RIGHT = `export const config = {
  name: 'devnexus',
  version: '0.2.0',
  tools: ['json-studio', 'jwt-inspector', 'api-playground', 'regex-lab'],
  localOnly: true,
}

export function describe(tool) {
  return \`\${tool.id} — \${tool.status}\`
}

export const limits = {
  maxDepth: 64,
  timeoutMs: 15000,
  retries: 2,
}
`

const WHITESPACE_OPTIONS: { value: WhitespaceMode; label: string }[] = [
  { value: 'exact', label: 'Exact' },
  { value: 'trim', label: 'Ignore leading/trailing' },
  { value: 'all', label: 'Ignore all whitespace' },
]

const secondaryButton =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink'

function tintFor(op: DiffRow['op'], side: 'left' | 'right'): string {
  if (op === 'delete') return side === 'left' ? 'bg-err/10' : 'bg-err/5'
  if (op === 'insert') return side === 'right' ? 'bg-ok/10' : 'bg-ok/5'
  return ''
}

function markerFor(op: DiffRow['op'], side: 'left' | 'right'): string {
  if (op === 'delete' && side === 'left') return '−'
  if (op === 'insert' && side === 'right') return '+'
  return ' '
}

export default function CodeDiff() {
  const [left, setLeft] = useLocalDraft<string>('code-diff.left', '')
  const [right, setRight] = useLocalDraft<string>('code-diff.right', '')
  const [whitespace, setWhitespace] = useLocalDraft<WhitespaceMode>(
    'code-diff.whitespace',
    'exact',
  )
  const [view, setView] = useState<ViewMode>('unified')
  const [context, setContext] = useState<number>(3)
  const [notice, setNotice] = useState<string | null>(null)

  const debouncedLeft = useDebouncedValue(left, 250)
  const debouncedRight = useDebouncedValue(right, 250)

  const outcome = useMemo(() => {
    if (debouncedLeft.length === 0 && debouncedRight.length === 0) return null
    return computeDiff(debouncedLeft, debouncedRight, whitespace)
  }, [debouncedLeft, debouncedRight, whitespace])

  const hunks = useMemo(() => {
    if (!outcome || !outcome.ok) return []
    return buildHunks(outcome.rows, context)
  }, [outcome, context])

  const patch = useMemo(
    () => toUnifiedPatch('left', 'right', hunks),
    [hunks],
  )

  const hasInput = left.length > 0 || right.length > 0
  const normalizedPatch = whitespace !== 'exact'

  let statusTone = 'border-line bg-raised text-ink-soft'
  let statusText = 'Paste two versions to compare'

  if (outcome) {
    if (!outcome.ok) {
      statusTone = 'border-err/40 bg-err/10 text-err'
      statusText = 'Input too large'
    } else if (outcome.identical) {
      statusTone = 'border-ok/40 bg-ok/10 text-ok'
      statusText = 'No differences'
    } else {
      statusTone = 'border-warn/40 bg-warn/10 text-warn'
      statusText = `+${outcome.additions.toLocaleString()} −${outcome.deletions.toLocaleString()}`
    }
  } else if (hasInput) {
    statusText = 'Waiting for both sides'
  }

  function loadSample() {
    setLeft(SAMPLE_LEFT)
    setRight(SAMPLE_RIGHT)
    setNotice('Loaded the sample pair — three separate changes, so you can see hunk grouping.')
  }

  function swap() {
    setLeft(right)
    setRight(left)
    setNotice('Left and right swapped.')
  }

  function reset() {
    setLeft('')
    setRight('')
    setNotice(null)
  }

  async function copyPatch() {
    if (patch.length === 0) return
    const copied = await copyText(patch)
    setNotice(
      copied
        ? normalizedPatch
          ? 'Copied. Note this patch was produced with whitespace normalization, so equal lines carry the left side text.'
          : 'Unified patch copied to clipboard.'
        : 'Clipboard blocked by the browser — select the text and press ⌘C.',
    )
  }

  const renderedRows = outcome && outcome.ok ? outcome.rows.slice(0, MAX_RENDER_ROWS) : []
  const rowsTruncated = outcome && outcome.ok ? outcome.rows.length > MAX_RENDER_ROWS : false

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Code Diff</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Compare two versions line by line. The diff is a real longest-common-subsequence
          computation — not a naive row-by-row comparison — so unchanged lines are matched
          even when material was inserted above them.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={loadSample} className={secondaryButton}>
          <Sparkles size={14} />
          Sample
        </button>
        <button type="button" onClick={swap} className={secondaryButton}>
          <ArrowLeftRight size={14} />
          Swap
        </button>
        <button type="button" onClick={reset} className={secondaryButton}>
          <Trash2 size={14} />
          Clear
        </button>

        <label className="inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-xs text-ink-soft">
          <span className="text-ink-faint">Whitespace</span>
          <select
            value={whitespace}
            onChange={(event) => setWhitespace(event.target.value as WhitespaceMode)}
            className="bg-transparent text-xs font-medium text-ink outline-none"
          >
            {WHITESPACE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <div className="inline-flex overflow-hidden rounded-lg border border-line">
          {(['unified', 'split'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              aria-pressed={view === mode}
              onClick={() => setView(mode)}
              className={`px-2.5 py-1.5 text-[11px] font-medium capitalize transition-colors ${
                view === mode ? 'bg-raised text-ink' : 'text-ink-faint hover:text-ink-soft'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        {view === 'unified' ? (
          <label className="inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-xs text-ink-soft">
            <span className="text-ink-faint">Context</span>
            <select
              value={context}
              onChange={(event) => setContext(Number(event.target.value))}
              className="bg-transparent text-xs font-medium text-ink outline-none"
            >
              {CONTEXT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option} line{option === 1 ? '' : 's'}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span
          aria-live="polite"
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums ${statusTone}`}
        >
          {statusText}
        </span>

        {outcome && outcome.ok && outcome.mode === 'coarse' ? (
          <span className="text-[11px] text-warn">
            Coarse diff — the changed region was too large for an exact comparison, so it
            is reported as one replaced block.
          </span>
        ) : null}

        {outcome && outcome.ok && !outcome.identical ? (
          <span className="text-[11px] text-ink-faint">
            {outcome.leftLines.toLocaleString()} → {outcome.rightLines.toLocaleString()} lines
            {' · '}
            {hunks.length} hunk{hunks.length === 1 ? '' : 's'}
          </span>
        ) : null}

        {notice ? <span className="text-xs text-ink-soft">{notice}</span> : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          label="Original"
          className="h-[260px]"
          actions={
            <span className="text-[11px] tabular-nums text-ink-faint">
              {left.length.toLocaleString()} chars
            </span>
          }
          footer="The left-hand version. Line numbers here are the ones shown in deletions."
        >
          <CodeEditor
            ariaLabel="Original text"
            value={left}
            onChange={setLeft}
            placeholder="Paste the original version…"
          />
        </Pane>

        <Pane
          label="Changed"
          className="h-[260px]"
          actions={
            <span className="text-[11px] tabular-nums text-ink-faint">
              {right.length.toLocaleString()} chars
            </span>
          }
          footer="The right-hand version. Line numbers here are the ones shown in additions."
        >
          <CodeEditor
            ariaLabel="Changed text"
            value={right}
            onChange={setRight}
            placeholder="Paste the changed version…"
          />
        </Pane>
      </div>

      <section className="overflow-hidden rounded-2xl border border-line bg-panel">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            {view === 'unified' ? 'Unified diff' : 'Side-by-side diff'}
          </p>
          <button
            type="button"
            onClick={() => void copyPatch()}
            disabled={patch.length === 0}
            className="ml-auto inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Copy size={12} />
            Copy patch
          </button>
        </div>

        <div
          aria-live="polite"
          className="max-h-[560px] overflow-auto scrollbar-slim"
        >
          {!outcome ? (
            <div className="flex min-h-[160px] items-center justify-center p-6 text-center">
              <p className="max-w-sm text-xs leading-relaxed text-ink-faint">
                Nothing to compare yet. Paste both versions, or press{' '}
                <span className="font-medium text-ink-soft">Sample</span>.
              </p>
            </div>
          ) : !outcome.ok ? (
            <div role="alert" className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-err">
                Comparison refused
              </p>
              <p className="mt-2 text-sm leading-relaxed text-ink">{outcome.message}</p>
            </div>
          ) : outcome.identical ? (
            <div className="flex min-h-[160px] items-center justify-center p-6 text-center">
              <p className="max-w-sm text-xs leading-relaxed text-ink-soft">
                No differences with{' '}
                <span className="font-medium text-ink">
                  {WHITESPACE_OPTIONS.find((option) => option.value === whitespace)?.label}
                </span>{' '}
                whitespace handling.
              </p>
            </div>
          ) : view === 'unified' ? (
            <div className="min-w-full w-max font-mono text-[12px] leading-5">
              {hunks.map((hunk) => (
                <div key={hunk.header}>
                  <div className="border-y border-line bg-raised px-2 py-0.5 text-[11px] text-ink-faint">
                    {hunk.header}
                  </div>
                  {hunk.rows.map((row, index) => (
                    <div
                      key={`${hunk.header}-${index}`}
                      className={`flex items-start ${tintFor(row.op, 'left')}`}
                    >
                      <span className="w-10 shrink-0 select-none pr-1 text-right text-ink-faint tabular-nums">
                        {row.leftNumber ?? ''}
                      </span>
                      <span className="w-10 shrink-0 select-none pr-1 text-right text-ink-faint tabular-nums">
                        {row.rightNumber ?? ''}
                      </span>
                      <span
                        className={`w-4 shrink-0 select-none text-center font-semibold ${
                          row.op === 'insert'
                            ? 'text-ok'
                            : row.op === 'delete'
                              ? 'text-err'
                              : 'text-ink-faint'
                        }`}
                      >
                        {row.op === 'insert' ? '+' : row.op === 'delete' ? '−' : ' '}
                      </span>
                      <span className="whitespace-pre px-1 text-ink-soft">
                        {row.op === 'insert' ? row.rightText : row.leftText}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
              {rowsTruncated ? (
                <p className="border-t border-line px-2 py-1.5 text-[11px] text-warn">
                  Showing the first {MAX_RENDER_ROWS.toLocaleString()} rows of{' '}
                  {outcome.rows.length.toLocaleString()}. Copy the patch for the full set.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="min-w-full w-max font-mono text-[12px] leading-5">
              {renderedRows.map((row, index) => (
                <div key={index} className="grid grid-cols-2">
                  <div
                    className={`flex items-start border-r border-line/60 ${tintFor(row.op, 'left')}`}
                  >
                    <span className="w-4 shrink-0 select-none text-center font-semibold text-err">
                      {markerFor(row.op, 'left') === '+' ? '' : markerFor(row.op, 'left')}
                    </span>
                    <span className="w-10 shrink-0 select-none pr-1 text-right text-ink-faint tabular-nums">
                      {row.leftNumber ?? ''}
                    </span>
                    <span className="whitespace-pre px-1 text-ink-soft">
                      {row.leftText ?? ''}
                    </span>
                  </div>

                  <div className={`flex items-start ${tintFor(row.op, 'right')}`}>
                    <span className="w-4 shrink-0 select-none text-center font-semibold text-ok">
                      {markerFor(row.op, 'right') === '+' ? '+' : ''}
                    </span>
                    <span className="w-10 shrink-0 select-none pr-1 text-right text-ink-faint tabular-nums">
                      {row.rightNumber ?? ''}
                    </span>
                    <span className="whitespace-pre px-1 text-ink-soft">
                      {row.rightText ?? ''}
                    </span>
                  </div>
                </div>
              ))}
              {rowsTruncated ? (
                <p className="border-t border-line px-2 py-1.5 text-[11px] text-warn">
                  Showing the first {MAX_RENDER_ROWS.toLocaleString()} rows of{' '}
                  {outcome.rows.length.toLocaleString()}.
                </p>
              ) : null}
            </div>
          )}
        </div>

        <p className="border-t border-line px-3 py-2 text-[11px] leading-relaxed text-ink-faint">
          Line-level LCS. Hunk boundaries can differ from <span className="font-mono">git diff</span>{' '}
          because git uses Myers and this uses LCS — same change set, possibly different grouping.
          Word-level highlighting is not built. CRLF is normalized to LF, and no
          &quot;no newline at end of file&quot; marker is emitted.
        </p>
      </section>

      {whitespace !== 'exact' ? (
        <p className="text-[11px] leading-relaxed text-warn">
          Whitespace normalization is on, so some &quot;equal&quot; rows differ in their actual
          text, and the patch carries the original (left) text for those rows.
        </p>
      ) : null}
    </div>
  )
}
