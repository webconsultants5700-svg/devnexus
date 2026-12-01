import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Regex, Sparkles, Trash2 } from 'lucide-react'
import CodeEditor from '../components/CodeEditor'
import Pane from '../components/Pane'
import { copyText } from '../lib/clipboard'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import { useLocalDraft } from '../lib/useLocalDraft'
import {
  FLAGS,
  MAX_MATCH_ROWS,
  MAX_RENDERED_SEGMENTS,
  buildSegments,
  toggleFlag,
  type FlagName,
} from '../lib/regex'
import { REGEX_TIMEOUT_MS, runRegexSafely, type RunnerResult } from '../lib/regexRunner'

type Sample = { label: string; pattern: string; flags: string; text: string; replacement: string }

const SAMPLES: Sample[] = [
  {
    label: 'Email addresses',
    pattern: '[a-z0-9._%+-]+@[a-z0-9.-]+\\.[a-z]{2,}',
    flags: 'gi',
    text: `Contact ada@example.com or grace@navy.mil for access.

Broken, should not match: not-an-email@ and @nope.com
Also valid: ops@sub.example.co.uk`,
    replacement: '<$&>',
  },
  {
    label: 'URLs',
    pattern: 'https?://[^\\s"\'<>]+',
    flags: 'g',
    text: `Docs live at https://developer.mozilla.org/en-US/docs/Web/JavaScript
Local app: http://localhost:5173/#/regex-lab
Not a URL: ftp://files.example.com and example.com`,
    replacement: '[$&]($&)',
  },
  {
    label: 'Named groups: dates',
    pattern: '(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})',
    flags: 'g',
    text: `Released 2026-12-01, reviewed 2026-11-14.
Impossible values still match the shape: 2026-13-45`,
    replacement: '$<day>/$<month>/$<year>',
  },
  {
  label: 'Pathological (hangs)',
  pattern: '^(a+)+$',
  flags: '',
  text: `${'a'.repeat(28)}!`,
  replacement: '',
  },
]

const secondaryButton =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink'

export default function RegexLab() {
  const [pattern, setPattern] = useLocalDraft<string>('regex-lab.pattern', '')
  const [flags, setFlags] = useLocalDraft<string>('regex-lab.flags', 'g')
  const [text, setText] = useLocalDraft<string>('regex-lab.text', '')
  const [replacement, setReplacement] = useLocalDraft<string>('regex-lab.replacement', '')
  const [notice, setNotice] = useState<string | null>(null)
  const [computed, setComputed] = useState<RunnerResult | null>(null)
  const [pending, setPending] = useState(false)

  const runToken = useRef(0)

  const debouncedPattern = useDebouncedValue(pattern, 300)
  const debouncedText = useDebouncedValue(text, 300)
  const debouncedReplacement = useDebouncedValue(replacement, 300)

  useEffect(() => {
    if (debouncedPattern.length === 0 || debouncedText.length === 0) {
      runToken.current += 1
      setComputed(null)
      setPending(false)
      return
    }

    const token = (runToken.current += 1)
    setPending(true)

    void runRegexSafely({
      pattern: debouncedPattern,
      flags,
      text: debouncedText,
      replacement: debouncedReplacement,
    }).then((result) => {
      if (runToken.current !== token) return
      setComputed(result)
      setPending(false)
    })
  }, [debouncedPattern, debouncedText, debouncedReplacement, flags])

  const segments = useMemo(() => {
    if (!computed?.ok || computed.matches.length === 0) return null
    return buildSegments(debouncedText, computed.matches)
  }, [computed, debouncedText])

  const hasInput = pattern.length > 0 && text.length > 0
  const literal = `/${pattern}/${flags}`

  function loadSample(sample: Sample) {
    setPattern(sample.pattern)
    setFlags(sample.flags)
    setText(sample.text)
    setReplacement(sample.replacement)
    setNotice(
      sample.label === 'Pathological (hangs)'
        ? 'This pattern is exponential on purpose. Expect the worker to be killed at 1.5 s — that is the protection working.'
        : `Loaded the "${sample.label}" sample.`,
    )
  }

  function reset() {
    setPattern('')
    setText('')
    setReplacement('')
    setComputed(null)
    setNotice(null)
  }

  async function copy(value: string, message: string) {
    const copied = await copyText(value)
    setNotice(
      copied ? message : 'Clipboard blocked by the browser — select the text and press ⌘C.',
    )
  }

  let statusTone = 'border-line bg-raised text-ink-soft'
  let statusText = 'Enter a pattern and some test text'

  if (pending) {
    statusText = 'Matching…'
  } else if (computed) {
    if (computed.timedOut) {
      statusTone = 'border-err/40 bg-err/10 text-err'
      statusText = `Stopped after ${REGEX_TIMEOUT_MS} ms`
    } else if (!computed.ok) {
      statusTone = 'border-err/40 bg-err/10 text-err'
      statusText = 'Pattern error'
    } else if (computed.matches.length === 0) {
      statusTone = 'border-warn/40 bg-warn/10 text-warn'
      statusText = 'No matches'
    } else {
      statusTone = 'border-ok/40 bg-ok/10 text-ok'
      statusText = `${computed.matches.length.toLocaleString()} match${
        computed.matches.length === 1 ? '' : 'es'
      } · ${computed.ms} ms`
    }
  } else if (hasInput) {
    statusText = 'Waiting…'
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Regex Lab</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Test a JavaScript regular expression against sample text with live
          highlighting, capture groups and a replacement preview. Matching runs in
          a worker that is killed after {REGEX_TIMEOUT_MS} ms, so a runaway pattern
          cannot freeze this tab.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        {SAMPLES.map((sample) => (
          <button
            key={sample.label}
            type="button"
            onClick={() => loadSample(sample)}
            className={secondaryButton}
          >
            <Sparkles size={14} />
            {sample.label}
          </button>
        ))}
        <button type="button" onClick={reset} className={secondaryButton}>
          <Trash2 size={14} />
          Clear
        </button>
      </div>

      <section className="rounded-2xl border border-line bg-panel p-3">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-sm text-ink-faint">/</span>
          <input
            value={pattern}
            aria-label="Regular expression pattern"
            onChange={(event) => setPattern(event.target.value)}
            placeholder="\\d{4}-\\d{2}-\\d{2}"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 font-mono text-xs text-ink outline-none placeholder:text-ink-faint focus:border-brand/60"
          />
          <span className="font-mono text-sm text-ink-faint">/</span>
          <span className="w-10 shrink-0 font-mono text-xs text-ink-soft">
            {flags || '—'}
          </span>
          <button
            type="button"
            onClick={() => void copy(literal, 'Pattern copied as a /regex/flags literal.')}
            disabled={pattern.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Copy size={12} />
            Copy
          </button>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {FLAGS.map((flag) => {
            const active = flags.includes(flag.name)
            return (
              <button
                key={flag.name}
                type="button"
                aria-pressed={active}
                title={flag.description}
                onClick={() => setFlags((previous) => toggleFlag(previous, flag.name as FlagName))}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-brand/50 bg-brand/10 text-brand'
                    : 'border-line bg-panel text-ink-faint hover:bg-raised hover:text-ink-soft'
                }`}
              >
                <span className="font-mono text-xs">{flag.name}</span>
                {flag.title}
              </button>
            )
          })}
        </div>

        <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
          Hover a flag for what it actually changes. Without{' '}
          <span className="font-mono">g</span> you get one match, because that is
          what <span className="font-mono">RegExp</span> does — not a limitation
          added here.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <span
          aria-live="polite"
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${statusTone}`}
        >
          <Regex size={12} />
          {statusText}
        </span>

        {computed?.truncated ? (
          <span className="text-[11px] text-warn">
            Result truncated at the match cap — narrow the pattern.
          </span>
        ) : null}

        {computed?.zeroWidthCount ? (
          <span className="text-[11px] text-ink-faint">
            {computed.zeroWidthCount} zero-width match
            {computed.zeroWidthCount === 1 ? '' : 'es'} shown as thin markers.
          </span>
        ) : null}

        {computed?.usedFallback ? (
          <span className="text-[11px] text-warn">
            Worker unavailable — matching ran on the main thread with the input
            capped at 10,000 characters, so a pathological pattern could stall the
            page.
          </span>
        ) : null}
      </div>

      {computed?.timedOut ? (
        <div role="alert" className="rounded-2xl border border-err/40 bg-err/5 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-err">
            Runaway pattern
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink">{computed.message}</p>
          <p className="mt-2 text-xs leading-relaxed text-ink-soft">
            Nested quantifiers such as <span className="font-mono">(a+)+</span> make
            the engine try exponentially many splits of the same input. Rewriting it
            as <span className="font-mono">a+</span> usually removes the blow-up
            entirely.
          </p>
        </div>
      ) : null}

      {computed && !computed.ok && !computed.timedOut ? (
        <div role="alert" className="rounded-2xl border border-err/40 bg-err/5 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-err">
            Pattern error
          </p>
          <p className="mt-2 text-sm text-ink">{computed.message}</p>
        </div>
      ) : null}

      {notice ? (
        <p aria-live="polite" className="text-xs text-ink-soft">
          {notice}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          label="Test text"
          className="h-[260px]"
          actions={
            <span className="text-[11px] tabular-nums text-ink-faint">
              {text.length.toLocaleString()} chars
            </span>
          }
          footer="Matching re-runs ~300 ms after you stop typing. Highlight updates only when the pattern or text changes."
        >
          <CodeEditor
            ariaLabel="Test text"
            value={text}
            onChange={setText}
            placeholder="Paste the text you want to match against…"
          />
        </Pane>

        <Pane
          label="Highlighted matches"
          className="h-[260px]"
          footer={
            segments
              ? 'Alternating shades separate matches that sit next to each other.'
              : 'Matches are highlighted here once the pattern produces results.'
          }
        >
          {text.length === 0 ? (
            <div className="flex h-full items-center justify-center p-6 text-center">
              <p className="max-w-xs text-xs leading-relaxed text-ink-faint">
                Add test text on the left, then a pattern above.
              </p>
            </div>
          ) : (
            <pre
              aria-hidden="true"
              className="h-full overflow-auto whitespace-pre-wrap break-words p-3 font-mono text-[13px] leading-relaxed text-ink-soft scrollbar-slim"
            >
              {(segments ?? [{ text, matchIndex: null, zeroWidth: false }])
                .slice(0, MAX_RENDERED_SEGMENTS)
                .map((segment, index) => {
                  if (segment.matchIndex === null) {
                    return <span key={index}>{segment.text}</span>
                  }
                  if (segment.zeroWidth) {
                    return (
                      <span
                        key={index}
                        className="mx-[1px] inline-block h-[1.05em] w-[2px] translate-y-[2px] bg-brand"
                      />
                    )
                  }
                  const even = segment.matchIndex % 2 === 0
                  return (
                    <mark
                      key={index}
                      className={`rounded-sm text-ink ${
                        even ? 'bg-brand/25' : 'bg-brand/10'
                      }`}
                    >
                      {segment.text}
                    </mark>
                  )
                })}
              {segments && segments.length > MAX_RENDERED_SEGMENTS ? (
                <span className="text-ink-faint">
                  {'\n'}… rendering stopped after {MAX_RENDERED_SEGMENTS} segments.
                </span>
              ) : null}
            </pre>
          )}
        </Pane>
      </div>

      {computed?.ok && computed.matches.length > 0 ? (
        <section className="overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              Matches
            </p>
            <span className="text-[11px] text-ink-faint">
              {computed.matches.length.toLocaleString()} found
              {computed.matches.length > MAX_MATCH_ROWS
                ? ` · first ${MAX_MATCH_ROWS} listed`
                : ''}
            </span>
          </div>

          <ul className="divide-y divide-line">
            {computed.matches.slice(0, MAX_MATCH_ROWS).map((match, index) => {
              const namedEntries = Object.entries(match.named)
              return (
                <li key={`${match.index}-${index}`} className="px-3 py-2">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="w-8 shrink-0 font-mono text-[11px] text-ink-faint">
                      #{index + 1}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-ink-faint">
                      {match.value.length === 0
                        ? `zero-width @ ${match.index}`
                        : `${match.index}–${match.end}`}
                    </span>
                    <span className="min-w-0 break-all font-mono text-xs text-ink">
                      {match.value.length === 0 ? '(empty)' : match.value}
                    </span>
                  </div>

                  {match.groups.length > 0 || namedEntries.length > 0 ? (
                    <ul className="mt-1 space-y-0.5 pl-11">
                      {match.groups.map((group, groupIndex) => (
                        <li
                          key={`group-${groupIndex}`}
                          className="font-mono text-[11px] text-ink-faint"
                        >
                          <span className="text-ink-soft">${groupIndex + 1}</span>{' '}
                          {group === undefined ? (
                            <span className="italic">did not participate</span>
                          ) : group.length === 0 ? (
                            <span className="italic">empty string</span>
                          ) : (
                            group
                          )}
                        </li>
                      ))}
                      {namedEntries.map(([name, value]) => (
                        <li
                          key={`named-${name}`}
                          className="font-mono text-[11px] text-ink-faint"
                        >
                          <span className="text-ink-soft">${name}</span>{' '}
                          {value === undefined ? (
                            <span className="italic">did not participate</span>
                          ) : value.length === 0 ? (
                            <span className="italic">empty string</span>
                          ) : (
                            value
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-line bg-panel">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            Replacement preview
          </p>
          <button
            type="button"
            onClick={() =>
              void copy(
                computed?.replaceOutput ?? '',
                'Replaced text copied to clipboard.',
              )
            }
            disabled={!computed?.replaceOutput}
            className="ml-auto inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-[11px] font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Copy size={12} />
            Copy
          </button>
        </div>

        <div className="p-3">
          <input
            value={replacement}
            aria-label="Replacement string"
            onChange={(event) => setReplacement(event.target.value)}
            placeholder="$<day>/$<month>/$<year>"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="h-9 w-full rounded-lg border border-line bg-canvas px-3 font-mono text-xs text-ink outline-none placeholder:text-ink-faint focus:border-brand/60"
          />
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            JavaScript replacement patterns:{' '}
            <span className="font-mono">$&</span> whole match ·{' '}
            <span className="font-mono">$1</span> first group ·{' '}
            <span className="font-mono">$name</span> named group ·{' '}
            <span className="font-mono">$</span> literal dollar. Without{' '}
            <span className="font-mono">g</span> only the first match is replaced —
            again, real <span className="font-mono">String.replace</span> behaviour.
          </p>
        </div>

        <div className="h-[170px] border-t border-line">
          {computed?.replaceOutput ? (
            <CodeEditor
              ariaLabel="Replacement result"
              value={computed.replaceOutput}
              readOnly
            />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center">
              <p className="max-w-sm text-xs leading-relaxed text-ink-faint">
                The replaced text appears here once the pattern matches something.
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
