import type { ReactNode } from 'react'

type PaneProps = {
  label: string
  actions?: ReactNode
  footer?: ReactNode
  tone?: 'default' | 'invalid'
  className?: string
  children: ReactNode
}

export default function Pane({
  label,
  actions,
  footer,
  tone = 'default',
  className = '',
  children,
}: PaneProps) {
  const border = tone === 'invalid' ? 'border-err/50' : 'border-line'

  return (
    <section
      className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border bg-panel ${border} ${className}`}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          {label}
        </p>
        <div className="ml-auto flex items-center gap-1.5">{actions}</div>
      </div>

      <div className="min-h-0 flex-1">{children}</div>

      {footer ? (
        <div className="shrink-0 border-t border-line px-3 py-2 text-[11px] leading-relaxed text-ink-faint">
          {footer}
        </div>
      ) : null}
    </section>
  )
}
