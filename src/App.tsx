import { useCallback, useEffect, useState } from 'react'
import CommandPalette from './components/CommandPalette'
import Sidebar from './components/Sidebar'
import TopBar from './components/TopBar'
import ToolPlaceholder from './components/ToolPlaceholder'
import ApiPlayground from './tools/ApiPlayground'
import CodeDiff from './tools/CodeDiff'
import JsonStudio from './tools/JsonStudio'
import JwtInspector from './tools/JwtInspector'
import RegexLab from './tools/RegexLab'
import SqlFormatter from './tools/SqlFormatter'
import { TOOL_IDS, TOOLS } from './tools/registry'
import { useRoute } from './lib/useRoute'
import { clearAllDrafts, countDrafts } from './lib/useLocalDraft'

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [draftCount, setDraftCount] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)

  const { route, navigate } = useRoute(TOOL_IDS, TOOL_IDS[0])
  const tool = TOOLS.find((entry) => entry.id === route) ?? TOOLS[0]

  useEffect(() => {
    setMenuOpen(false)
  }, [route])

  useEffect(() => {
    setDraftCount(countDrafts())
  }, [route, paletteOpen])

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [menuOpen])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return

      const key = event.key.toLowerCase()
      // Ctrl+K alone is taken by the address bar on Chrome and Edge for Windows
      // and Linux, so Ctrl+Shift+K is bound as the reliable alternative.
      const isPalette = key === 'k' || (key === 'k' && event.shiftKey)
      if (!isPalette) return

      event.preventDefault()
      setPaletteOpen((previous) => !previous)
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleNavigate = useCallback(
    (id: string) => {
      setMenuOpen(false)
      setPaletteOpen(false)
      navigate(id)
    },
    [navigate],
  )

  const handleClearDrafts = useCallback(() => {
    const removed = clearAllDrafts()
    setDraftCount(0)
    setNotice(
      removed === 0
        ? 'There were no saved drafts to remove.'
        : `Removed ${removed} saved draft${removed === 1 ? '' : 's'}. Open tools kept their on-screen content.`,
    )
  }, [])

  let view
  if (tool.id === 'json-studio') {
    view = <JsonStudio />
  } else if (tool.id === 'jwt-inspector') {
    view = <JwtInspector />
  } else if (tool.id === 'api-playground') {
    view = <ApiPlayground />
  } else if (tool.id === 'regex-lab') {
    view = <RegexLab />
  } else if (tool.id === 'code-diff') {
    view = <CodeDiff />
  } else if (tool.id === 'sql-formatter') {
    view = <SqlFormatter />
  } else {
    view = <ToolPlaceholder key={tool.id} tool={tool} />
  }

  return (
    <div className="min-h-full lg:grid lg:grid-cols-[268px_1fr]">
      <Sidebar
        activeId={tool.id}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        onNavigate={handleNavigate}
      />

      <div className="flex min-h-full min-w-0 flex-col">
        <TopBar
          title={tool.label}
          onOpenMenu={() => setMenuOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
        />

        <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">{view}</main>

        <footer className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line px-4 py-4 text-[11px] text-ink-faint sm:px-6 lg:px-8">
          <span>DEVNEXUS v0.1 · Local-first developer utilities</span>
          <span className="text-ink-faint/70">
            Drafts are stored unencrypted in this browser only — {draftCount} saved
          </span>
          {notice ? (
            <span aria-live="polite" className="text-ink-soft">
              {notice}
            </span>
          ) : null}
        </footer>
      </div>

      <CommandPalette
        open={paletteOpen}
        tools={TOOLS}
        onClose={() => setPaletteOpen(false)}
        onSelectTool={handleNavigate}
        onClearDrafts={handleClearDrafts}
      />
    </div>
  )
}
