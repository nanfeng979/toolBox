import { cellRefToIndexes, evaluateCellCompute } from './excelCalc'

/**
 * 简单无括号四则运算
 */
export function computeSimpleFormula(
  expr: string,
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  // 先将表达式按加减拆分，保留符号
  const addSubTokens = expr.match(/([+-]?[^+-]+)/g)?.map(t => t.trim()).filter(Boolean) || []
  
  function getValue(part: string): number {
    const ref = cellRefToIndexes(part)
    if (ref) {
      const val = evaluateCellCompute(sheetData, ref.r, ref.c, cache, visited)
      if (typeof val === 'number') return val
      const nv = parseFloat(String(val))
      return isNaN(nv) ? 0 : nv
    } else {
      const nv = parseFloat(part.replace(/[^0-9.\-]/g, ''))
      return isNaN(nv) ? 0 : nv
    }
  }

  function parseMulDiv(token: string): number {
    let sign = 1
    let part = token
    if (part.startsWith('+')) {
      part = part.slice(1)
    } else if (part.startsWith('-')) {
      sign = -1
      part = part.slice(1)
    }
    const mulDivTokens = part.split(/([*/])/).map(t => t.trim()).filter(t => t.length > 0)
    let val = getValue(mulDivTokens[0])
    for (let i = 1; i < mulDivTokens.length; i += 2) {
      const op = mulDivTokens[i]
      const nextVal = getValue(mulDivTokens[i + 1])
      if (op === '*') val *= nextVal
      else if (op === '/') val = nextVal === 0 ? 0 : val / nextVal
    }
    return sign * val
  }

  let sum = 0
  for (const token of addSubTokens) {
    sum += parseMulDiv(token)
  }
  return sum
}
