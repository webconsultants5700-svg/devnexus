import { Menu, Search } from 'lucide-react'

type TopBarProps = {
  title: string
  onOpenMenu: () => void
  onOpenPalette: () => void
}

export default function TopBar({ title, onOpenMenu, onOpenPalette }: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2.5 border-b border-line bg-canvas/85 px-4 backdrop-blur sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onOpenMenu}
        aria-label="Open tool menu"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line text-ink-soft transition-colors hover:bg-raised hover:text-ink lg:hidden"
      >
        <Menu size={17} />
      </button>

      <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{title}</p>

      <button
        type="button"
        onClick={onOpenPalette}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line bg-panel px-2.5 text-xs font-medium text-ink-soft transition-colors hover:bg-raised hover:text-ink"
      >
        <Search size={14} />
        <span className="hidden sm:inline">Search</span>
        <span className="hidden items-center gap-0.5 sm:inline-flex">
          <kbd className="rounded border border-line bg-canvas px-1 font-mono text-[10px] text-ink-faint">
            ⌘
          </kbd>
          <kbd className="rounded border border-line bg-canvas px-1 font-mono text-[10px] text-ink-faint">
            K
          </kbd>
        </span>
      </button>
    </header>
  )
}
