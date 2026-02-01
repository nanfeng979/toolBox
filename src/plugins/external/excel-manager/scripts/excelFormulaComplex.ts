import { cellRefToIndexes, evaluateCellCompute } from './excelCalc'
import { evaluateFunctionCall } from './excelFormulaSum'

/**
 * 递归下降解析器，支持括号和函数调用
 */
export function computeComplexFormula(
  expr: string,
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
  evaluateExpress: (expr: string, sd: any[][], c: any, v: any) => number
): number {
  let i = 0
  const s = expr

  function skipSpaces() {
    while (i < s.length && s[i] === ' ') i++
  }

  function parseFunctionArguments(startIndex: number) {
    const args: string[] = []
    let depth = 0
    let current = ''
    let idx = startIndex
    if (s[idx] !== '(') return { args, nextIndex: idx }
    idx++
    depth = 1
    while (idx < s.length) {
      const char = s[idx]
      if (char === '(') {
        depth++
        current += char
      } else if (char === ')') {
        depth--
        if (depth === 0) {
          args.push(current.trim())
          idx++
          break
        }
        current += char
      } else if (char === ',' && depth === 1) {
        args.push(current.trim())
        current = ''
      } else {
        current += char
      }
      idx++
    }
    return { args: args.filter(a => a.length > 0), nextIndex: idx }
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
      const word = s.slice(start, i)
      const afterWord = i
      skipSpaces()
      if (s[i] === '(') {
        const { args, nextIndex } = parseFunctionArguments(i)
        i = nextIndex
        return evaluateFunctionCall(word, args, sheetData, cache, visited, evaluateExpress)
      }
      i = afterWord
      // 可能是单元格
      let rowStart = i
      while (i < s.length && /[0-9$]/.test(s[i])) i++
      if (rowStart < i) {
        const refStr = word + s.slice(rowStart, i)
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
    return sign * parseNumberOrCell()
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
