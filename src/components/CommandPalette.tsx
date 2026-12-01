import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CornerDownLeft, Search, Trash2, X } from 'lucide-react'
import { fuzzyMatch } from '../lib/fuzzy'

export type PaletteTool = {
  id: string
  label: string
  description: string
}

type Entry = {
  id: string
  label: string
  description: string
  isAction: boolean
  indices: number[]
  run: () => void
}

type CommandPaletteProps = {
  open: boolean
  tools: readonly PaletteTool[]
  onClose: () => void
  onSelectTool: (id: string) => void
  onClearDrafts: () => void
}

export default function CommandPalette({
  open,
  tools,
  onClose,
  onSelectTool,
  onClearDrafts,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const listRef = useRef<HTMLUListElement | null>(null)
  const restoreRef = useRef<Element | null>(null)

  const entries = useMemo<Entry[]>(() => {
    const base: Omit<Entry, 'indices'>[] = [
      ...tools.map((tool) => ({
        id: `tool:${tool.id}`,
        label: tool.label,
        description: tool.description,
        isAction: false,
        run: () => onSelectTool(tool.id),
      })),
      {
        id: 'action:clear-drafts',
        label: 'Clear saved drafts',
        description: 'Remove every draft this app stored in this browser.',
        isAction: true,
        run: onClearDrafts,
      },
    ]

    if (query.trim().length === 0) {
      return base.map((entry, index) => ({ ...entry, indices: [], rank: index }))
        .sort((a, b) => a.rank - b.rank)
        .map(({ rank: _rank, ...entry }) => entry)
    }

    const scored: (Entry & { rank: number })[] = []

    for (const entry of base) {
      const onLabel = fuzzyMatch(query, entry.label)
      const onDescription = onLabel === null ? fuzzyMatch(query, entry.description) : null
      const match = onLabel ?? onDescription
      if (match === null) continue

      scored.push({
        ...entry,
        indices: onLabel !== null ? match.indices : [],
        rank: match.score + (onLabel !== null ? 10 : 0),
      })
    }

    return scored
      .sort((a, b) => b.rank - a.rank)
      .map(({ rank: _rank, ...entry }) => entry)
  }, [query, tools, onSelectTool, onClearDrafts])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    if (!open) return

    restoreRef.current = document.activeElement
    setQuery('')
    setActiveIndex(0)

    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)

    return () => {
      window.clearTimeout(timer)
      const previous = restoreRef.current
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) return

    const option = listRef.current?.querySelector<HTMLElement>(`#palette-option-${activeIndex}`)
    option?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open, entries])

  const choose = useCallback(
    (entry: Entry | undefined) => {
      if (entry === undefined) return
      entry.run()
      onClose()
    },
    [onClose],
  )

  if (!open) return null

  const activeId = entries.length > 0 ? `palette-option-${activeIndex}` : undefined

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (entries.length === 0) return
      const delta = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((previous) => (previous + delta + entries.length) % entries.length)
      return
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      if (entries.length === 0) return
      setActiveIndex(event.key === 'Home' ? 0 : entries.length - 1)
      return
    }

    if (event.key === 'Enter') {
      event.preventDefault()
      choose(entries[activeIndex])
      return
    }

    if (event.key === 'Tab') {
      // Only two tab stops exist in this dialog: the search field and the close
      // button. Cycling between them keeps focus inside without a focus-trap lib.
      event.preventDefault()
      const target = document.activeElement === inputRef.current ? closeRef.current : inputRef.current
      target?.focus()
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh]"
      onKeyDown={onKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Search size={15} className="shrink-0 text-ink-faint" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to a tool or run an action…"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="h-12 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-faint"
          />
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-ink-faint transition-colors hover:bg-raised hover:text-ink"
          >
            <X size={14} />
          </button>
        </div>

        <ul
          id="palette-list"
          ref={listRef}
          role="listbox"
          aria-label="Results"
          className="max-h-[52vh] overflow-auto p-1.5 scrollbar-slim"
        >
          {entries.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-ink-faint">
              Nothing matches “{query}”. Try part of a tool name.
            </li>
          ) : (
            entries.map((entry, index) => {
              const active = index === activeIndex
              return (
                <li
                  key={entry.id}
                  id={`palette-option-${index}`}
                  role="option"
                  aria-selected={active}
                >
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseMove={() => setActiveIndex(index)}
                    onClick={() => choose(entry)}
                    className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                      active ? 'bg-raised' : 'hover:bg-raised/60'
                    }`}
                  >
                    <span className="mt-0.5 shrink-0 text-ink-faint">
                      {entry.isAction ? <Trash2 size={14} /> : <Search size={14} />}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-ink">
                          {entry.indices.length === 0
                            ? entry.label
                            : entry.label.split('').map((character, position) =>
                                entry.indices.includes(position) ? (
                                  <mark
                                    key={position}
                                    className="rounded-sm bg-brand/25 text-ink"
                                  >
                                    {character}
                                  </mark>
                                ) : (
                                  <span key={position}>{character}</span>
                                ),
                              )}
                        </span>
                        {entry.isAction ? (
                          <span className="shrink-0 rounded border border-line px-1 text-[10px] uppercase tracking-wide text-ink-faint">
                            action
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-ink-faint">
                        {entry.description}
                      </span>
                    </span>

                    {active ? (
                      <CornerDownLeft size={13} className="mt-1 shrink-0 text-ink-faint" />
                    ) : null}
                  </button>
                </li>
              )
            })
          )}
        </ul>

        <div className="flex items-center gap-3 border-t border-line px-3 py-2 text-[11px] text-ink-faint">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
          <span className="ml-auto">tab switches between search and close</span>
        </div>
      </div>
    </div>
  )
}
