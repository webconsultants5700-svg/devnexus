
import { useMemo, useState } from 'react'
import { Copy, FileCode2, Sparkles, Trash2 } from 'lucide-react'
import CodeEditor from '../components/CodeEditor'
import Pane from '../components/Pane'
import { copyText } from '../lib/clipboard'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { useLocalDraft } from '../lib/useLocalDraft'
import {
  DEFAULT_SQL_OPTIONS,
  MAX_INPUT_CHARS,
  formatSql,
  type CommaStyle,
  type IndentStyle,
  type KeywordCase,
  type SqlFormatOptions,
} from '../lib/sql'

const SAMPLE = `-- Monthly revenue per account with at least one session
with recent as (
  select account_id, sum(amount) as total
  from invoices
  where paid_at >= date_trunc('month', now())
  group by account_id
)
select a.id, a.name, r.total, count(s.id) as sessions
from accounts a
join recent r on r.account_id = a.id
left join sessions s on s.account_id = a.id and s.started_at > '2026-01-01'
where a.status = 'active' and a.name not like '%test%'
group by a.id, a.name, r.total
having r.total > 1000
order by r.total desc
limit 25;
`

const KEYWORD_CASES: { value: KeywordCase; label: string }[] = [
  { value: 'upper', label: 'UPPER' },
  { value: 'lower', label: 'lower' },
  { value: 'preserve', label: 'As written' },
]

const INDENTS: { value: IndentStyle; label: string }[] = [
  { value: '2', label: '2 spaces' },
  { value: '4', label: '4 spaces' },
  { value: 'tab', label: 'Tab' },
]

const COMMA_STYLES: { value: CommaStyle; label: string }[] = [
  { value: 'trailing', label: 'Trailing ,' },
  { value: 'leading', label: 'Leading ,' },
]

const secondaryButton =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink'

const selectClass =
  'h-8 rounded-lg border border-line bg-panel px-2 text-xs font-medium text-ink outline-none focus:border-brand/60'

export default function SqlFormatter() {
  const [sql, setSql] = useLocalDraft<string>('sql-formatter.text', '')
  const [options, setOptions] = useLocalDraft<SqlFormatOptions>(
    'sql-formatter.options',
    DEFAULT_SQL_OPTIONS,
  )
  const [notice, setNotice] = useState<string | null>(null)

  const debounced = useDebouncedValue(sql, 250)
  const tooLarge = debounced.length > MAX_INPUT_CHARS

  const result = useMemo(() => {
    if (debounced.trim().length === 0) return null
    return formatSql(debounced, options)
  }, [debounced, options])

  function patch(change: Partial<SqlFormatOptions>) {
    setOptions((previous) => ({ ...previous, ...change }))
  }

  function loadSample() {
    setSql(SAMPLE)
    setNotice('Loaded the sample query — a CTE, a join, a string literal, a comment and a subquery-free WHERE clause.')
  }

  function reset() {
    setSql('')
    setNotice(null)
  }

  async function copyOutput() {
    if (!result || !result.ok || result.text.length === 0) return
    const copied = await copyText(result.text)
    setNotice(
      copied
        ? 'Formatted SQL copied to clipboard.'
        : 'Clipboard blocked by the browser — select the text and press ⌘C.',
    )
  }

  let statusTone = 'border-line bg-raised text-ink-soft'
  let statusText = 'Paste SQL to format'

  if (result) {
    if (!result.ok) {
      statusTone = 'border-err/40 bg-err/10 text-err'
      statusText = 'Cannot format'
    } else {
      statusTone = 'border-ok/40 bg-ok/10 text-ok'
      statusText = `${result.statements} statement${result.statements === 1 ? '' : 's'} · ${result.tokens.toLocaleString()} tokens`
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">SQL Formatter</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Reflow a SQL script: keyword casing, clause breaks, indentation and comma
          style. The tokenizer understands string literals, quoted identifiers,
          comments and dollar-quoted blocks, so it never reformats the inside of
          your data.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={loadSample} className={secondaryButton}>
          <Sparkles size={14} />
          Sample
        </button>
        <button type="button" onClick={reset} className={secondaryButton}>
          <Trash2 size={14} />
          Clear
        </button>

        <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-faint">
          Keywords
          <select
            value={options.keywordCase}
            onChange={(event) => patch({ keywordCase: event.target.value as KeywordCase })}
            aria-label="Keyword case"
            className={selectClass}
          >
            {KEYWORD_CASES.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-faint">
          Indent
          <select
            value={options.indent}
            onChange={(event) => patch({ indent: event.target.value as IndentStyle })}
            aria-label="Indent width"
            className={selectClass}
          >
            {INDENTS.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-faint">
          Commas
          <select
            value={options.commaStyle}
            onChange={(event) => patch({ commaStyle: event.target.value as CommaStyle })}
            aria-label="Comma style"
            className={selectClass}
          >
            {COMMA_STYLES.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-[11px] text-ink-soft">
          <input
            type="checkbox"
            checked={options.blankLineBetweenStatements}
            onChange={(event) => patch({ blankLineBetweenStatements: event.target.checked })}
            className="h-3 w-3 accent-[var(--brand,currentColor)]"
          />
          Blank line between statements
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span
          aria-live="polite"
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums ${statusTone}`}
        >
          <FileCode2 size={12} />
          {statusText}
        </span>
        {tooLarge ? (
          <span className="text-[11px] text-err">
            Input exceeds the {MAX_INPUT_CHARS.toLocaleString()} character cap — formatting
            is paused rather than run on a truncated script.
          </span>
        ) : null}
        {notice ? <span className="text-xs text-ink-soft">{notice}</span> : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          label="SQL input"
          className="h-[340px]"
          actions={
            <span className="text-[11px] tabular-nums text-ink-faint">
              {sql.length.toLocaleString()} chars
            </span>
          }
          footer="Formatted automatically ~250 ms after you stop typing. Nothing is sent anywhere."
        >
          <CodeEditor
            ariaLabel="SQL input"
            value={sql}
            onChange={setSql}
            placeholder="select * from users where id = 1;"
          />
        </Pane>

        <Pane
          label="Formatted"
          className="h-[340px]"
          actions={
            <button
              type="button"
              onClick={() => void copyOutput()}
              disabled={!result || !result.ok || result.text.length === 0}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Copy size={12} />
              Copy
            </button>
          }
          footer="Tokens are emitted verbatim — only whitespace between them and the casing of unquoted keywords change."
        >
          {result && result.ok ? (
            <CodeEditor ariaLabel="Formatted SQL" value={result.text} readOnly />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center">
              <p className="max-w-sm text-xs leading-relaxed text-ink-faint">
                {result && !result.ok
                  ? result.message
                  : 'Formatted SQL appears here. Load the sample to see how clauses, the CTE body and the join condition are laid out.'}
              </p>
            </div>
          )}
        </Pane>
      </div>

      {result && result.problems.length > 0 ? (
        <div className="rounded-2xl border border-warn/40 bg-warn/5 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-warn">
            {result.problems.length} tokenizer warning
            {result.problems.length === 1 ? '' : 's'}
          </p>
          <ul className="mt-2 space-y-1.5">
            {result.problems.map((problem) => (
              <li key={problem} className="text-xs leading-relaxed text-ink-soft">
                {problem}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            The output above is a best effort over what could be read. Warnings are
            reported rather than swallowed, because a mis-tokenized literal is how a
            formatter silently corrupts a query.
          </p>
        </div>
      ) : null}

      <details className="rounded-2xl border border-line bg-panel px-4 py-3">
        <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint hover:text-ink-soft">
          What this formatter does not do
        </summary>
        <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-ink-soft">
          <li>
            <span className="font-medium text-ink">It does not parse.</span> There is no
            grammar here, so a typo such as <span className="font-mono">SELCT</span> is
            reflowed happily — nothing validates your statement.
          </li>
          <li>
            <span className="font-medium text-ink">It is not dialect-aware.</span> Postgres,
            MySQL and SQL Server get identical treatment.
          </li>
          <li>
            <span className="font-medium text-ink">Backslash is not an escape.</span> This
            follows standard SQL, so a MySQL-style{' '}
            <span className="font-mono">'it\'s'</span> mis-tokenizes and is reported above.
          </li>
          <li>
            <span className="font-medium text-ink">No column alignment.</span> Continuation
            lines indent one level; they are not aligned under the first column.
          </li>
          <li>
            <span className="font-medium text-ink">Bracketed identifiers</span> such as{' '}
            <span className="font-mono">[Order Date]</span> are not recognised as
            identifiers.
          </li>
          <li>
            <span className="font-medium text-ink">Procedure bodies stay untouched.</span> A{' '}
            <span className="font-mono">$ … $</span> block is a single literal token, so
            its contents are preserved exactly as written, not formatted.
          </li>
          <li>
            <span className="font-medium text-ink">Capped at{' '}
              {MAX_INPUT_CHARS.toLocaleString()} characters.</span> Formatting pauses above
            that instead of truncating your script.
          </li>
        </ul>
      </details>
    </div>
  )
}
