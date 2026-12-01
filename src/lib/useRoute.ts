import { useCallback, useEffect, useState } from 'react'

function readHashRoute(): string {
  const raw = window.location.hash.replace(/^#\/?/, '')
  return raw.split('?')[0] ?? ''
}

/**
 * Minimal hash router. `validIds` must be a stable reference (module-level
 * constant) or the subscription effect will re-run on every render.
 */
export function useRoute(validIds: readonly string[], fallback: string) {
  const [route, setRoute] = useState<string>(() => {
    const initial = readHashRoute()
    return validIds.includes(initial) ? initial : fallback
  })

  useEffect(() => {
    function sync() {
      const raw = readHashRoute()
      const next = validIds.includes(raw) ? raw : fallback

      // Normalise unknown or empty hashes so the URL always matches the view.
      if (raw !== next) {
        window.location.hash = `#/${next}`
      }

      setRoute(next)
      window.scrollTo({ top: 0, left: 0 })
    }

    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [validIds, fallback])

  const navigate = useCallback((id: string) => {
    if (readHashRoute() !== id) {
      window.location.hash = `#/${id}`
    }
  }, [])

  return { route, navigate }
}
