// excelFormulaAddSub.ts
// 提供加法和减法公式的计算函数，供 excelCalc.ts 调用
import { cellRefToIndexes, evaluateCellCompute } from './excelCalc'

/**
 * 处理加减乘除公式并解析 SUM/SUMIF/SUMIFS 等函数，递归计算所有加数、减数、乘数、除数。
 * 支持形如 A1+B2-3*4/2+A2 或 SUM(A1:A3) 等表达式。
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
      const word = s.slice(start, i)
      const afterWord = i
      skipSpaces()
      if (s[i] === '(') {
        const { args, nextIndex } = parseFunctionArguments(s, i)
        i = nextIndex
        return evaluateFunctionCall(word, args, sheetData, cache, visited)
      }
      i = afterWord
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

function parseFunctionArguments(expr: string, startIndex: number) {
  const args: string[] = []
  let depth = 0
  let current = ''
  let i = startIndex
  if (expr[i] !== '(') return { args, nextIndex: i }
  i++
  depth = 1
  while (i < expr.length) {
    const char = expr[i]
    if (char === '(') {
      depth++
      current += char
    } else if (char === ')') {
      depth--
      if (depth === 0) {
        args.push(current.trim())
        i++
        break
      }
      current += char
    } else if (char === ',' && depth === 1) {
      args.push(current.trim())
      current = ''
    } else {
      current += char
    }
    i++
  }
  return { args: args.filter(arg => arg.length > 0), nextIndex: i }
}

function evaluateFunctionCall(
  name: string,
  args: string[],
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  switch (name.toUpperCase()) {
    case 'SUM':
      return sumFunction(args, sheetData, cache, visited)
    case 'SUMIF':
      return sumIfFunction(args, sheetData, cache, visited)
    case 'SUMIFS':
      return sumIfsFunction(args, sheetData, cache, visited)
    default:
      return 0
  }
}

function sumFunction(
  args: string[],
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  return args.reduce((total, arg) => total + evaluateSumArgument(arg, sheetData, cache, visited), 0)
}

function sumIfFunction(
  args: string[],
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  if (args.length < 2) return 0
  const criteriaCells = collectCellsFromArgument(args[0])
  const criteriaStr = args[1]
  const sumCells = args[2] ? collectCellsFromArgument(args[2]) : criteriaCells
  let total = 0
  const count = Math.min(criteriaCells.length, sumCells.length)
  for (let idx = 0; idx < count; idx++) {
    const crit = evaluateCellValue(criteriaCells[idx], sheetData, cache, visited)
    if (matchCriteria(crit, criteriaStr, sheetData, cache, visited)) {
      total += getCellNumericValue(sumCells[idx], sheetData, cache, visited)
    }
  }
  return total
}

function sumIfsFunction(
  args: string[],
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  if (args.length < 3) return 0
  const sumCells = collectCellsFromArgument(args[0])
  const criteriaPairs: { cells: { r: number; c: number }[]; criteria: string }[] = []
  for (let i = 1; i + 1 < args.length; i += 2) {
    const range = collectCellsFromArgument(args[i])
    const criteria = args[i + 1]
    if (range.length === 0) continue
    criteriaPairs.push({ cells: range, criteria })
  }
  if (!criteriaPairs.length) return 0
  let total = 0
  for (let idx = 0; idx < sumCells.length; idx++) {
    let matches = true
    for (const pair of criteriaPairs) {
      if (idx >= pair.cells.length) {
        matches = false
        break
      }
      const crit = evaluateCellValue(pair.cells[idx], sheetData, cache, visited)
      if (!matchCriteria(crit, pair.criteria, sheetData, cache, visited)) {
        matches = false
        break
      }
    }
    if (matches) {
      total += getCellNumericValue(sumCells[idx], sheetData, cache, visited)
    }
  }
  return total
}

function evaluateSumArgument(
  arg: string,
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  const cells = collectCellsFromArgument(arg)
  if (cells.length > 0) {
    return cells.reduce((acc, cell) => acc + getCellNumericValue(cell, sheetData, cache, visited), 0)
  }
  const value = computeAddSubFormula(arg, sheetData, cache, visited)
  return typeof value === 'number' ? value : parseFloat(String(value)) || 0
}

function collectCellsFromArgument(arg: string) {
  const trimmed = arg.trim()
  if (!trimmed) return []
  const [startPart, endPart] = splitRangeString(trimmed)
  const start = normalizeCellRef(startPart)
  if (!start) return []
  if (!endPart) return [start]
  const end = normalizeCellRef(endPart)
  if (!end) return [start]
  const rStart = Math.min(start.r, end.r)
  const rEnd = Math.max(start.r, end.r)
  const cStart = Math.min(start.c, end.c)
  const cEnd = Math.max(start.c, end.c)
  const cells: { r: number; c: number }[] = []
  for (let r = rStart; r <= rEnd; r++) {
    for (let c = cStart; c <= cEnd; c++) {
      cells.push({ r, c })
    }
  }
  return cells
}

function splitRangeString(rangeStr: string): [string, string?] {
  let depth = 0
  for (let idx = 0; idx < rangeStr.length; idx++) {
    const char = rangeStr[idx]
    if (char === '(') depth++
    else if (char === ')') depth--
    if (char === ':' && depth === 0) {
      return [rangeStr.slice(0, idx), rangeStr.slice(idx + 1)]
    }
  }
  return [rangeStr]
}

function normalizeCellRef(ref: string) {
  const cleaned = ref.trim()
  if (!cleaned) return null
  const lastBang = cleaned.lastIndexOf('!')
  const raw = lastBang >= 0 ? cleaned.slice(lastBang + 1) : cleaned
  return cellRefToIndexes(raw.toUpperCase().replace(/\$/g, ''))
}

function evaluateCellValue(
  cell: { r: number; c: number },
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number | string {
  return evaluateCellCompute(sheetData, cell.r, cell.c, cache, new Set(visited))
}

function getCellNumericValue(
  cell: { r: number; c: number },
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  const val = evaluateCellValue(cell, sheetData, cache, visited)
  if (typeof val === 'number') return val
  const nv = parseFloat(String(val))
  return isNaN(nv) ? 0 : nv
}

function matchCriteria(
  cellValue: number | string,
  criteria: string,
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): boolean {
  const { operator, numericValue, stringValue } = parseCriteriaValue(criteria, sheetData, cache, visited)
  const cellNum = typeof cellValue === 'number' ? cellValue : parseFloat(String(cellValue))
  const hasNumeric = numericValue !== undefined && !Number.isNaN(numericValue)
  if (hasNumeric && !Number.isNaN(cellNum)) {
    switch (operator) {
      case '>': return cellNum > numericValue
      case '<': return cellNum < numericValue
      case '>=': return cellNum >= numericValue
      case '<=': return cellNum <= numericValue
      case '<>': return cellNum !== numericValue
      default: return cellNum === numericValue
    }
  }
  const cellStr = String(cellValue ?? '')
  switch (operator) {
    case '<>': return cellStr !== stringValue
    default: return cellStr === stringValue
  }
}

function parseCriteriaValue(
  rawCriteria: string,
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): { operator: string; numericValue?: number; stringValue: string } {
  const trimmed = rawCriteria.trim()
  const operators = ['>=', '<=', '<>', '>', '<', '=']
  let operator = '='
  let valuePart = trimmed
  for (const op of operators) {
    if (valuePart.startsWith(op)) {
      operator = op
      valuePart = valuePart.slice(op.length).trim()
      break
    }
  }
  let stringValue = stripQuotes(valuePart)
  let numericValue: number | undefined
  const criteriaRef = stringValue.replace(/"/g, '').trim()
  const cellRef = normalizeCellRef(criteriaRef)
  if (cellRef) {
    const val = evaluateCellValue(cellRef, sheetData, cache, visited)
    if (typeof val === 'number') numericValue = val
    else stringValue = String(val)
    return { operator, numericValue, stringValue }
  }
  const parsedNumber = Number(stringValue)
  if (!Number.isNaN(parsedNumber) && stringValue.length > 0) {
    numericValue = parsedNumber
  } else if (valuePart.length > 0) {
    const computed = computeAddSubFormula(valuePart, sheetData, cache, visited)
    if (typeof computed === 'number' && !Number.isNaN(computed)) {
      numericValue = computed
    } else if (typeof computed === 'string' && computed.length > 0) {
      stringValue = computed
    }
  }
  return { operator, numericValue, stringValue }
}

function stripQuotes(value: string) {
  const trimmed = value.trim()
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1)
  }
  return trimmed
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
