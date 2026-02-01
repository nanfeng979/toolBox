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

/**
 * Parses a formula and returns all unique cell references found within it.
 */
export const parseFormulaReferences = (formula: string) => {
  if (!isFormula(formula)) return []
  const refRegex = /\$?[A-Z]+\$?[0-9]+/g
  const matches = formula.match(refRegex) || []
  const uniqueRefs = [...new Set(matches)]
  
  return uniqueRefs.map(refStr => {
    const cleanRef = refStr.replace(/\$/g, '')
    const indexes = cellRefToIndexes(cleanRef)
    return {
      raw: refStr,
      ...indexes
    }
  }).filter(item => item.r !== null && item.c !== null)
}

/**
 * A standard set of colors for formula highlighting, similar to Excel.
 */
export const FORMULA_COLORS = [
  '#2196F3', // Blue
  '#4CAF50', // Green
  '#F44336', // Red
  '#9C27B0', // Purple
  '#FF9800', // Orange
  '#00BCD4', // Cyan
  '#795548', // Brown
  '#607D8B'  // Blue Grey
]

/**
 * Tokenizes a formula for semantic rendering.
 */
export const tokenizeFormula = (formula: string) => {
  if (!isFormula(formula)) return [{ type: 'text', value: formula }]
  
  const tokens: { type: 'operator' | 'ref' | 'text' | 'number'; value: string }[] = []
  const refRegex = /^(\$?[A-Z]+\$?[0-9]+)/i
  const opRegex = /^([=\+\-\*\/\(\),:])/
  const numRegex = /^([0-9\.]+)/

  let remaining = formula
  while (remaining.length > 0) {
    let match
    if ((match = remaining.match(refRegex))) {
      tokens.push({ type: 'ref', value: match[1] })
      remaining = remaining.substring(match[1].length)
    } else if ((match = remaining.match(opRegex))) {
      tokens.push({ type: 'operator', value: match[1] })
      remaining = remaining.substring(match[1].length)
    } else if ((match = remaining.match(numRegex))) {
      tokens.push({ type: 'number', value: match[1] })
      remaining = remaining.substring(match[1].length)
    } else {
      tokens.push({ type: 'text', value: remaining[0] })
      remaining = remaining.substring(1)
    }
  }
  return tokens
}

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
  if (!Array.isArray(sheetData) || !sheetData.length) return 0
  // 只统计 row 是数组的情况，防止异常
  const colCounts = sheetData.map(row => Array.isArray(row) ? row.length : 0)
  const max = Math.max(...colCounts)
  return Number.isFinite(max) && max >= 0 ? max : 0
}

// 加减法公式计算逻辑移至 excelFormulaAddSub.ts
import { computeAddSubFormula } from './excelFormulaAddSub'

/**
 * 计算指定单元格的值（支持公式递归计算）。
 * 未来可扩展支持多种公式类型。
 * @param sheetData 二维数组，表示整个表格数据
 * @param r 行索引
 * @param c 列索引
 * @param cache 计算缓存，避免重复计算
 * @param visited 用于检测循环引用，防止无限递归
 * @returns 计算结果（数字或字符串），如有循环引用则返回'#CYCLE'
 */
export const evaluateCellCompute = (
  sheetData: any[][],
  r: number,
  c: number,
  cache: Record<string, number | string>,
  visited = new Set<string>(),
): number | string => {
  // 生成当前单元格的唯一key
  const key = `${r},${c}`
  // 如果已缓存，直接返回缓存值
  if (cache[key] !== undefined) return cache[key]
  // 检查是否已访问，防止循环引用
  if (visited.has(key)) return (cache[key] = '#CYCLE')
  // 标记当前单元格已访问
  visited.add(key)
  // 获取当前单元格原始内容
  const raw = (sheetData?.[r]?.[c] ?? '') as any
  // 转为字符串处理
  const s = String(raw ?? '')
  // 非公式，尝试转为数字，否则原样返回
  if (!isFormula(s)) {
    const n = parseFloat(s as string)
    // 如果不是数字则返回原内容，否则返回数字
    return (cache[key] = (isNaN(n) ? s : n))
  }
  // 去掉公式开头的'='
  const expr = s.slice(1)
  // 目前仅支持加法和减法公式，后续可扩展
  const result = computeAddSubFormula(expr, sheetData, cache, visited)
  // 缓存并返回结果
  return (cache[key] = result)
}

/**
 * Adjusts cell references in a formula based on row and column offsets.
 * e.g., adjustFormula("=A1+B1", 1, 0) -> "=A2+B2"
 */
export const adjustFormula = (formula: string, rOffset: number, cOffset: number): string => {
  if (!isFormula(formula)) return formula

  // Regular expression to find cell references like A1, $A1, A$1, $A$1
  // Group 1: Column part (with optional $)
  // Group 2: Row part (with optional $)
  const refRegex = /(\$?[A-Z]+)(\$?[0-9]+)/g

  return formula.replace(refRegex, (match, colPart: string, rowPart: string) => {
    let newCol = colPart
    let newRow = rowPart

    // Handle row adjustment
    if (!rowPart.startsWith('$')) {
      const rowIdx = parseInt(rowPart, 10)
      const adjustedRow = rowIdx + rOffset
      // Rows in Excel are 1-indexed, ensure we don't go below 1
      newRow = String(Math.max(1, adjustedRow))
    }

    // Handle column adjustment
    if (!colPart.startsWith('$')) {
      // Convert column letter to 0-indexed number
      let col = 0
      const letters = colPart.toUpperCase()
      for (let i = 0; i < letters.length; i++) {
        col = col * 26 + (letters.charCodeAt(i) - 64)
      }
      col -= 1 // 0-indexed

      const adjustedCol = col + cOffset
      // Ensure col doesn't go below 0
      newCol = getColumnLetter(Math.max(0, adjustedCol))
    }

    return newCol + newRow
  })
}

export const computeAllFormulas = (
  sheetData: any[][],
  cache: Record<string, number | string>,
  rows: number,
  cols: number,
) => {
  console.warn('computeAllFormulas called with rows:', rows, 'cols:', cols)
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
  adjustFormula,
  computeAllFormulas,
  parseFormulaReferences,
  tokenizeFormula,
  FORMULA_COLORS,
}
