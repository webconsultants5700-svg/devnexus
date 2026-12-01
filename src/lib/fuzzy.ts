export type FuzzyResult = {
  score: number
  indices: number[]
}

function isBoundary(target: string, index: number): boolean {
  if (index === 0) return true

  const previous = target.charAt(index - 1)
  const current = target.charAt(index)

  if (/[\s\-_/.]/.test(previous)) return true
  if (/[a-z]/.test(previous) && /[A-Z]/.test(current)) return true
  if (/[0-9]/.test(previous) && /[A-Za-z]/.test(current)) return true

  return false
}

/**
 * Greedy subsequence match. Every query character must appear in order; longer
 * runs, word starts and camel-case boundaries score higher, and gaps cost a
 * little. This is not an optimal alignment — it takes the leftmost occurrence of
 * each character — so a contrived query can score lower than a smarter matcher
 * would. Predictability was chosen over elegance.
 *
 * Indices are computed against the lowercased string, so they only line up with
 * the original for ASCII labels (which is all this registry uses).
 */
export function fuzzyMatch(query: string, target: string): FuzzyResult | null {
  const needle = query.trim().toLowerCase()
  if (needle.length === 0) return { score: 0, indices: [] }

  const haystack = target.toLowerCase()
  const indices: number[] = []

  let score = 0
  let cursor = 0
  let previousIndex = -1

  for (const character of needle) {
    const found = haystack.indexOf(character, cursor)
    if (found === -1) return null

    indices.push(found)
    score += 1

    if (previousIndex !== -1 && found === previousIndex + 1) score += 6
    if (isBoundary(target, found)) score += 8
    if (previousIndex !== -1 && found > previousIndex + 1) {
      score -= Math.min(6, found - previousIndex - 1)
    }

    previousIndex = found
    cursor = found + 1
  }

  score -= Math.max(0, target.length - needle.length) * 0.05

  return { score, indices }
}
