import { useRef, type KeyboardEvent } from 'react'

type CodeEditorProps = {
  ariaLabel: string
  value: string
  onChange?: (next: string) => void
  readOnly?: boolean
  placeholder?: string
}

export default function CodeEditor({
  ariaLabel,
  value,
  onChange,
  readOnly = false,
  placeholder,
}: CodeEditorProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null)

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Shift+Tab is deliberately left alone so keyboard users can escape.
    if (readOnly || event.key !== 'Tab' || event.shiftKey) return

    event.preventDefault()
    const start = event.currentTarget.selectionStart
    const end = event.currentTarget.selectionEnd
    const next = `${value.slice(0, start)}  ${value.slice(end)}`

    onChange?.(next)

    requestAnimationFrame(() => {
      const element = ref.current
      if (!element) return
      element.selectionStart = start + 2
      element.selectionEnd = start + 2
    })
  }

  return (
    <textarea
      ref={ref}
      aria-label={ariaLabel}
      value={value}
      readOnly={readOnly}
      onChange={(event) => onChange?.(event.target.value)}
      onKeyDown={handleKeyDown}
      placeholder={placeholder}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      wrap="off"
      className="h-full w-full resize-none bg-transparent p-3 font-mono text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-faint scrollbar-slim"
    />
  )
}
