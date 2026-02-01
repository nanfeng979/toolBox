// excelFormulaAddSub.ts
// 提供加法和减法公式的计算函数，供 excelCalc.ts 调用
import { cellRefToIndexes, evaluateCellCompute } from './excelCalc'

/**
 * 处理加减乘除公式，递归计算所有加数、减数、乘数、除数。
 * 支持形如 A1+B2-3*4/2+A2 的表达式。
 * 仅支持无括号、先乘除后加减。
 * @param expr 公式内容（去掉=号）
 * @param sheetData 表格数据
 * @param cache 计算缓存
 * @param visited 循环检测
 * @returns 计算结果
 */

// 简单无括号四则运算
function computeSimpleFormula(
  expr: string,
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  // 先将表达式按加减拆分，保留符号
  const addSubTokens = expr.match(/([+-]?[^+-]+)/g)?.map(t => t.trim()).filter(Boolean) || []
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
    let val = getValue(mulDivTokens[0], sheetData, cache, visited)
    for (let i = 1; i < mulDivTokens.length; i += 2) {
      const op = mulDivTokens[i]
      const nextVal = getValue(mulDivTokens[i + 1], sheetData, cache, visited)
      if (op === '*') val *= nextVal
      else if (op === '/') val = nextVal === 0 ? 0 : val / nextVal
    }
    return sign * val
  }
  function getValue(part: string, sheetData: any[][], cache: Record<string, number | string>, visited: Set<string>): number {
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
  let sum = 0
  for (const token of addSubTokens) {
    sum += parseMulDiv(token)
  }
  return sum
}

// 递归下降解析器，支持括号和四则运算
function computeComplexFormula(
  expr: string,
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  let i = 0
  const s = expr
  function skipSpaces() {
    while (i < s.length && s[i] === ' ') i++
  }
  function parseNumberOrCell(): number {
    skipSpaces()
    if (s[i] === '(') {
      i++
      const val = parseExpr()
      skipSpaces()
      if (s[i] === ')') i++
      return val
    }
    let start = i
    while (i < s.length && /[A-Za-z$]/.test(s[i])) i++
    if (i > start) {
      let colPart = s.slice(start, i)
      let rowStart = i
      while (i < s.length && /[0-9$]/.test(s[i])) i++
      if (rowStart < i) {
        const refStr = colPart + s.slice(rowStart, i)
        const ref = cellRefToIndexes(refStr.replace(/\$/g, ''))
        if (ref) {
          const val = evaluateCellCompute(sheetData, ref.r, ref.c, cache, visited)
          if (typeof val === 'number') return val
          const nv = parseFloat(String(val))
          return isNaN(nv) ? 0 : nv
        }
      }
      i = start
    }
    let numStart = i
    let dotSeen = false
    if (s[i] === '+' || s[i] === '-') i++
    while (i < s.length && (/[0-9]/.test(s[i]) || (!dotSeen && s[i] === '.'))) {
      if (s[i] === '.') dotSeen = true
      i++
    }
    const numStr = s.slice(numStart, i)
    const nv = parseFloat(numStr)
    return isNaN(nv) ? 0 : nv
  }
  function parseFactor(): number {
    skipSpaces()
    let sign = 1
    while (s[i] === '+' || s[i] === '-') {
      if (s[i] === '-') sign *= -1
      i++
      skipSpaces()
    }
    const val = parseNumberOrCell()
    return sign * val
  }
  function parseTerm(): number {
    let val = parseFactor()
    skipSpaces()
    while (s[i] === '*' || s[i] === '/') {
      const op = s[i]
      i++
      const next = parseFactor()
      if (op === '*') val *= next
      else val = next === 0 ? 0 : val / next
      skipSpaces()
    }
    return val
  }
  function parseExpr(): number {
    let val = parseTerm()
    skipSpaces()
    while (s[i] === '+' || s[i] === '-') {
      const op = s[i]
      i++
      const next = parseTerm()
      if (op === '+') val += next
      else val -= next
      skipSpaces()
    }
    return val
  }
  return parseExpr()
}

// 主入口，先判断有无括号
export function computeAddSubFormula(
  expr: string,
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  if (expr.includes('(') || expr.includes(')')) {
    return computeComplexFormula(expr, sheetData, cache, visited)
  } else {
    return computeSimpleFormula(expr, sheetData, cache, visited)
  }
}
