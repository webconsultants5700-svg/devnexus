import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'

const PREFIX = 'devnexus.draft.v1.'
const CLEARED_EVENT = 'devnexus:drafts-cleared'

export type DraftStatus = 'idle' | 'saved' | 'unavailable'

type DraftOptions<T> = {
  enabled?: boolean
  serialize?: (value: T) => unknown
  deserialize?: (raw: unknown, fallback: T) => T
  delayMs?: number
}

function storage(): Storage | null {
  if (typeof window === 'undefined') return null

  try {
    const probe = `${PREFIX}__probe__`
    window.localStorage.setItem(probe, '1')
    window.localStorage.removeItem(probe)
    return window.localStorage
  } catch {
    // Private mode, disabled storage, or a SecurityError from a sandboxed frame.
    return null
  }
}

function defaultDeserialize<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback

  // Without a schema this cannot fully validate, but refusing a primitive whose
  // type does not match catches the common "stale shape" case.
  if (typeof fallback !== 'object' && typeof raw !== typeof fallback) return fallback

  return raw as T
}

export function useLocalDraft<T>(
  key: string,
  initial: T,
  options: DraftOptions<T> = {},
): [T, Dispatch<SetStateAction<T>>, DraftStatus] {
  const { enabled = true, delayMs = 400 } = options

  const initialRef = useRef(initial)
  const serializeRef = useRef(options.serialize ?? ((value: T) => value as unknown))
  const deserializeRef = useRef(options.deserialize ?? defaultDeserialize)
  serializeRef.current = options.serialize ?? ((value: T) => value as unknown)
  deserializeRef.current = options.deserialize ?? defaultDeserialize

  const [value, setValue] = useState<T>(() => {
    if (!enabled) return initialRef.current

    const store = storage()
    if (!store) return initialRef.current

    const raw = store.getItem(PREFIX + key)
    if (raw === null) return initialRef.current

    try {
      return deserializeRef.current(JSON.parse(raw), initialRef.current)
    } catch {
      return initialRef.current
    }
  })

  const [status, setStatus] = useState<DraftStatus>(enabled ? 'idle' : 'unavailable')
  const skipNextWrite = useRef(false)

  useEffect(() => {
    if (!enabled) {
      setStatus('unavailable')
      return
    }

    if (skipNextWrite.current) {
      skipNextWrite.current = false
      return
    }

    const store = storage()
    if (!store) {
      setStatus('unavailable')
      return
    }

    const timer = window.setTimeout(() => {
      try {
        store.setItem(PREFIX + key, JSON.stringify(serializeRef.current(value)))
        setStatus('saved')
      } catch {
        // Most often QuotaExceededError from a large pasted document.
        setStatus('unavailable')
      }
    }, delayMs)

    return () => window.clearTimeout(timer)
  }, [key, value, enabled, delayMs])

  useEffect(() => {
    if (!enabled) return

    const onCleared = () => {
      skipNextWrite.current = true
      setValue(initialRef.current)
    }

    window.addEventListener(CLEARED_EVENT, onCleared)
    return () => window.removeEventListener(CLEARED_EVENT, onCleared)
  }, [enabled])

  return [value, setValue, status]
}

export function countDrafts(): number {
  const store = storage()
  if (!store) return 0

  let total = 0
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index)
    if (key !== null && key.startsWith(PREFIX)) total += 1
  }
  return total
}

export function clearAllDrafts(): number {
  const store = storage()
  if (!store) return 0

  const keys: string[] = []
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index)
    if (key !== null && key.startsWith(PREFIX)) keys.push(key)
  }

  for (const key of keys) store.removeItem(key)
  window.dispatchEvent(new Event(CLEARED_EVENT))

  return keys.length
}
