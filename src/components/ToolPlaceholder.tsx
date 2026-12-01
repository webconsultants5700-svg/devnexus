import type { Tool } from '../tools/registry'

export default function ToolPlaceholder({ tool }: { tool: Tool }) {
  const Icon = tool.icon

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line bg-raised text-brand">
          <Icon size={18} />
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight">{tool.label}</h1>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            {tool.description}
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-line bg-panel p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          Planned for this tool
        </p>
        <ul className="mt-3 space-y-2">
          {tool.capabilities.map((capability) => (
            <li key={capability} className="flex gap-2.5 text-sm text-ink-soft">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-brand" />
              <span>{capability}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-ink-faint">
          Routing and layout are wired. The editor for this tool is built in a
          later step — nothing on this screen pretends to work yet.
        </p>
      </div>
    </div>
  )
}
