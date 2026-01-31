// Utility functions for excel-manager component: formulas, sizing, helpers
export const DEFAULT_COLS = 26
export const DEFAULT_ROWS = 50

export const cellRefToIndexes = (refStr: string) => {
  const m = /^([A-Za-z]+)(\d+)$/.exec(refStr)
  if (!m) return null
  const colPart = m[1].toUpperCase()
  let col = 0
  for (let i = 0; i < colPart.length; i++) {
    col = col * 26 + (colPart.charCodeAt(i) - 64)
  }
  const row = parseInt(m[2], 10)
  return { r: row - 1, c: col - 1 }
}

export const isFormula = (raw: string) => typeof raw === 'string' && raw.startsWith('=')

export const getColumnLetter = (colIndex: number): string => {
  let temp: number
  let letter = ''
  while (colIndex >= 0) {
    temp = colIndex % 26
    letter = String.fromCharCode(temp + 65) + letter
    colIndex = (colIndex - temp - 1) / 26
  }
  return letter
}

export const getMaxColsInData = (sheetData: any[][] | undefined | null): number => {
  if (!sheetData || !sheetData.length) return 0
  return Math.max(...sheetData.map(row => (row ? row.length : 0)))
}

export const evaluateCellCompute = (
  sheetData: any[][],
  r: number,
  c: number,
  cache: Record<string, number | string>,
  visited = new Set<string>(),
) : number | string => {
  const key = `${r},${c}`
  if (cache[key] !== undefined) return cache[key]
  if (visited.has(key)) return (cache[key] = '#CYCLE')
  visited.add(key)
  const raw = (sheetData?.[r]?.[c] ?? '') as any
  const s = String(raw ?? '')
  if (!isFormula(s)) {
    const n = parseFloat(s as string)
    return (cache[key] = (isNaN(n) ? s : n))
  }
  const expr = s.slice(1)
  const parts = expr.split('+').map(p => p.trim()).filter(Boolean)
  let sum = 0
  for (const part of parts) {
    const ref = cellRefToIndexes(part)
    if (ref) {
      const val = evaluateCellCompute(sheetData, ref.r, ref.c, cache, visited)
      if (typeof val === 'number') sum += val
      else {
        const nv = parseFloat(String(val))
        sum += isNaN(nv) ? 0 : nv
      }
    } else {
      const nv = parseFloat(part.replace(/[^0-9.\-]/g, ''))
      sum += isNaN(nv) ? 0 : nv
    }
  }
  return (cache[key] = sum)
}

export const computeAllFormulas = (
  sheetData: any[][],
  cache: Record<string, number | string>,
  rows: number,
  cols: number,
) => {
  // clear cache in-place
  for (const k in cache) delete cache[k]
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const raw = sheetData?.[r]?.[c]
      if (raw != null && isFormula(String(raw))) {
        try { evaluateCellCompute(sheetData, r, c, cache, new Set()) } catch (e) { /* swallow */ }
      }
    }
  }
}

export default {
  DEFAULT_COLS,
  DEFAULT_ROWS,
  cellRefToIndexes,
  isFormula,
  getColumnLetter,
  getMaxColsInData,
  evaluateCellCompute,
  computeAllFormulas,
}
