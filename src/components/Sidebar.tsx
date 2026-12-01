import { useEffect } from 'react'
import { Terminal, X } from 'lucide-react'
import { GROUP_ORDER, TOOLS } from '../tools/registry'

type SidebarProps = {
  activeId: string
  open: boolean
  onClose: () => void
  onNavigate: (id: string) => void
}

export default function Sidebar({
  activeId,
  open,
  onClose,
  onNavigate,
}: SidebarProps) {
  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-30 bg-black/50 backdrop-blur-sm transition-opacity duration-200 lg:hidden ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[268px] flex-col overflow-y-auto border-r border-line bg-panel transition-transform duration-200 ease-out scrollbar-slim lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand text-brand-ink">
            <Terminal size={18} strokeWidth={2.5} />
          </span>
          <span className="text-sm font-semibold tracking-tight">DEVNEXUS</span>
          <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-faint">
            v0.1
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-raised hover:text-ink lg:hidden"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="flex-1 py-2" aria-label="Tools">
          {GROUP_ORDER.map((group) => {
            const tools = TOOLS.filter((tool) => tool.group === group)
            if (tools.length === 0) return null

            return (
              <div key={group} className="px-3 py-2">
                <p className="px-2 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                  {group}
                </p>
                <ul className="space-y-0.5">
                  {tools.map((tool) => {
                    const Icon = tool.icon
                    const active = tool.id === activeId

                    return (
                      <li key={tool.id}>
                        <a
                          href={`#/${tool.id}`}
                          aria-current={active ? 'page' : undefined}
                          onClick={(event) => {
                            event.preventDefault()
                            onNavigate(tool.id)
                          }}
                          className={`group flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm transition-colors ${
                            active
                              ? 'bg-raised font-medium text-ink'
                              : 'text-ink-soft hover:bg-raised/70 hover:text-ink'
                          }`}
                        >
                          <Icon
                            size={16}
                            className={
                              active
                                ? 'text-brand'
                                : 'text-ink-faint group-hover:text-ink-soft'
                            }
                          />
                          <span className="truncate">{tool.label}</span>
                        </a>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </nav>

        <div className="mt-auto border-t border-line px-4 py-3">
          <p className="text-[11px] leading-relaxed text-ink-faint">
            Everything runs locally in your browser. Nothing is uploaded.
          </p>
        </div>
      </aside>
    </>
  )
}
