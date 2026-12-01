export type WhitespaceMode = 'exact' | 'trim' | 'all'

export type LineOp = 'equal' | 'insert' | 'delete'

export type DiffMode = 'lcs' | 'coarse'

export type DiffRow = {
  op: LineOp
  leftNumber: number | null
  rightNumber: number | null
  leftText: string | null
  rightText: string | null
}

export type DiffSuccess = {
  ok: true
  rows: DiffRow[]
  additions: number
  deletions: number
  mode: DiffMode
  leftLines: number
  rightLines: number
  identical: boolean
}

export type DiffFailure = { ok: false; message: string }

export type DiffOutcome = DiffSuccess | DiffFailure

export type Hunk = {
  header: string
  rows: DiffRow[]
  leftStart: number
  rightStart: number
  leftCount: number
  rightCount: number
}

export const MAX_TOTAL_LINES = 20_000
export const MAX_RENDER_ROWS = 3_000
export const CONTEXT_OPTIONS = [1, 3, 5] as const

// Above these bounds the quadratic LCS table is not worth building, so the
// comparison degrades to a coarse diff instead of allocating gigabytes.
const MAX_LCS_LINES = 1_200
const MAX_LCS_CELLS = 1_500_000

export function splitLines(text: string): string[] {
  if (text.length === 0) return []

  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = normalized.split('\n')

  // A trailing newline produces a final empty element that is not a real line.
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()

  return lines
}

function normalizeLine(line: string, mode: WhitespaceMode): string {
  if (mode === 'trim') return line.replace(/^[ \t]+/, '').replace(/[ \t]+$/, '')
  if (mode === 'all') return line.replace(/\s+/g, '')
  return line
}

function commonEdges(a: Int32Array, b: Int32Array): { prefix: number; suffix: number } {
  const limit = Math.min(a.length, b.length)

  let prefix = 0
  while (prefix < limit && a[prefix] === b[prefix]) prefix += 1

  let suffix = 0
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1
  }

  return { prefix, suffix }
}

/**
 * Classic LCS table over the trimmed middle sections. dp[i][j] holds the LCS
 * length of a[i..] and b[j..], so the forward walk below is a straight greedy
 * descent through the table.
 */
function computeOps(a: Int32Array, b: Int32Array): LineOp[] {
  const n = a.length
  const m = b.length

  if (n === 0) return new Array<LineOp>(m).fill('insert')
  if (m === 0) return new Array<LineOp>(n).fill('delete')

  const width = m + 1
  const dp = new Uint32Array((n + 1) * width)

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      const cell = i * width + j
      if (a[i] === b[j]) {
        dp[cell] = dp[(i + 1) * width + (j + 1)] + 1
      } else {
        const down = dp[(i + 1) * width + j]
        const right = dp[i * width + (j + 1)]
        dp[cell] = down >= right ? down : right
      }
    }
  }

  const ops: LineOp[] = []
  let i = 0
  let j = 0

  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push('equal')
      i += 1
      j += 1
    } else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
      // Deletions are emitted before insertions inside a changed block, which is
      // the order unified patches expect.
      ops.push('delete')
      i += 1
    } else {
      ops.push('insert')
      j += 1
    }
  }

  while (i < n) {
    ops.push('delete')
    i += 1
  }
  while (j < m) {
    ops.push('insert')
    j += 1
  }

  return ops
}

function buildRows(left: string[], right: string[], ops: LineOp[]): DiffRow[] {
  const rows: DiffRow[] = []
  let leftIndex = 0
  let rightIndex = 0

  for (const op of ops) {
    if (op === 'equal') {
      rows.push({
        op,
        leftNumber: leftIndex + 1,
        rightNumber: rightIndex + 1,
        leftText: left[leftIndex] ?? '',
        rightText: right[rightIndex] ?? '',
      })
      leftIndex += 1
      rightIndex += 1
    } else if (op === 'delete') {
      rows.push({
        op,
        leftNumber: leftIndex + 1,
        rightNumber: null,
        leftText: left[leftIndex] ?? '',
        rightText: null,
      })
      leftIndex += 1
    } else {
      rows.push({
        op,
        leftNumber: null,
        rightNumber: rightIndex + 1,
        leftText: null,
        rightText: right[rightIndex] ?? '',
      })
      rightIndex += 1
    }
  }

  return rows
}

export function computeDiff(
  leftText: string,
  rightText: string,
  whitespace: WhitespaceMode,
): DiffOutcome {
  const left = splitLines(leftText)
  const right = splitLines(rightText)

  if (left.length > MAX_TOTAL_LINES || right.length > MAX_TOTAL_LINES) {
    return {
      ok: false,
      message: `This comparison is capped at ${MAX_TOTAL_LINES.toLocaleString()} lines per side. You have ${left.length.toLocaleString()} on the left and ${right.length.toLocaleString()} on the right — trim the inputs or compare a smaller file.`,
    }
  }

  const interned = new Map<string, number>()
  const intern = (lines: string[]) => {
    const out = new Int32Array(lines.length)
    for (let index = 0; index < lines.length; index += 1) {
      const key = normalizeLine(lines[index] ?? '', whitespace)
      let id = interned.get(key)
      if (id === undefined) {
        id = interned.size
        interned.set(key, id)
      }
      out[index] = id
    }
    return out
  }

  const aIds = intern(left)
  const bIds = intern(right)
  const { prefix, suffix } = commonEdges(aIds, bIds)

  const midA = aIds.length - prefix - suffix
  const midB = bIds.length - prefix - suffix

  const trivial = midA === 0 || midB === 0
  const feasible =
    trivial ||
    (midA <= MAX_LCS_LINES && midB <= MAX_LCS_LINES && midA * midB <= MAX_LCS_CELLS)

  let mode: DiffMode = 'lcs'
  let ops: LineOp[]

  if (feasible) {
    ops = [
      ...new Array<LineOp>(prefix).fill('equal'),
      ...computeOps(
        aIds.subarray(prefix, aIds.length - suffix),
        bIds.subarray(prefix, bIds.length - suffix),
      ),
      ...new Array<LineOp>(suffix).fill('equal'),
    ]
  } else {
    mode = 'coarse'
    ops = [
      ...new Array<LineOp>(prefix).fill('equal'),
      ...new Array<LineOp>(midA).fill('delete'),
      ...new Array<LineOp>(midB).fill('insert'),
      ...new Array<LineOp>(suffix).fill('equal'),
    ]
  }

  const rows = buildRows(left, right, ops)
  const additions = rows.filter((row) => row.op === 'insert').length
  const deletions = rows.filter((row) => row.op === 'delete').length

  return {
    ok: true,
    rows,
    additions,
    deletions,
    mode,
    leftLines: left.length,
    rightLines: right.length,
    identical: additions === 0 && deletions === 0,
  }
}

function precedingNumber(
  rows: DiffRow[],
  index: number,
  key: 'leftNumber' | 'rightNumber',
): number {
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const value = rows[cursor][key]
    if (value !== null) return value
  }
  return 0
}

export function buildHunks(rows: DiffRow[], context: number): Hunk[] {
  const changed: number[] = []
  rows.forEach((row, index) => {
    if (row.op !== 'equal') changed.push(index)
  })

  if (changed.length === 0) return []

  const safeContext = Math.max(0, context)
  const ranges: { start: number; end: number }[] = []

  let start = Math.max(0, changed[0] - safeContext)
  let end = Math.min(rows.length - 1, changed[0] + safeContext)

  for (let cursor = 1; cursor < changed.length; cursor += 1) {
    const index = changed[cursor]
    if (index - safeContext <= end) {
      end = Math.min(rows.length - 1, index + safeContext)
    } else {
      ranges.push({ start, end })
      start = Math.max(0, index - safeContext)
      end = Math.min(rows.length - 1, index + safeContext)
    }
  }
  ranges.push({ start, end })

  return ranges.map((range) => {
    const slice = rows.slice(range.start, range.end + 1)

    const leftNumbers = slice
      .map((row) => row.leftNumber)
      .filter((value): value is number => value !== null)
    const rightNumbers = slice
      .map((row) => row.rightNumber)
      .filter((value): value is number => value !== null)

    const leftCount = leftNumbers.length
    const rightCount = rightNumbers.length
    const leftStart =
      leftCount > 0 ? leftNumbers[0] : precedingNumber(rows, range.start, 'leftNumber')
    const rightStart =
      rightCount > 0 ? rightNumbers[0] : precedingNumber(rows, range.start, 'rightNumber')

    return {
      header: `@@ -${leftStart},${leftCount} +${rightStart},${rightCount} @@`,
      rows: slice,
      leftStart,
      rightStart,
      leftCount,
      rightCount,
    }
  })
}

export function toUnifiedPatch(
  leftLabel: string,
  rightLabel: string,
  hunks: Hunk[],
): string {
  if (hunks.length === 0) return ''

  const out: string[] = [`--- ${leftLabel}`, `+++ ${rightLabel}`]

  for (const hunk of hunks) {
    out.push(hunk.header)
    for (const row of hunk.rows) {
      if (row.op === 'delete') out.push(`-${row.leftText ?? ''}`)
      else if (row.op === 'insert') out.push(`+${row.rightText ?? ''}`)
      else out.push(` ${row.leftText ?? ''}`)
    }
  }

  return out.join('\n')
}
