import { cellRefToIndexes, evaluateCellCompute } from './excelCalc'

/**
 * SUM, SUMIF, SUMIFS 相关计算逻辑
 */

// 注：为了避免循环引用，evaluateExpress 应该由外部传入 (即 computeAddSubFormula)
export function evaluateFunctionCall(
  name: string,
  args: string[],
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
  evaluateExpress: (expr: string, sd: any[][], c: any, v: any) => number
): number {
  switch (name.toUpperCase()) {
    case 'SUM':
      return sumFunction(args, sheetData, cache, visited, evaluateExpress)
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
  evaluateExpress: (expr: string, sd: any[][], c: any, v: any) => number
): number {
  return args.reduce((total, arg) => {
    const cells = collectCellsFromArgument(arg)
    if (cells.length > 0) {
      return total + cells.reduce((acc, cell) => acc + getCellNumericValue(cell, sheetData, cache, visited), 0)
    }
    const val = evaluateExpress(arg, sheetData, cache, visited)
    return total + (typeof val === 'number' ? val : 0)
  }, 0)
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

// 辅助工具函数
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

function evaluateCellValue(cell: { r: number; c: number }, sd: any[][], c: any, v: Set<string>) {
  return evaluateCellCompute(sd, cell.r, cell.c, c, new Set(v))
}

function getCellNumericValue(cell: { r: number; c: number }, sd: any[][], c: any, v: Set<string>) {
  const val = evaluateCellValue(cell, sd, c, v)
  if (typeof val === 'number') return val
  const nv = parseFloat(String(val))
  return isNaN(nv) ? 0 : nv
}

function matchCriteria(cellValue: any, criteria: string, sd: any[][], c: any, v: Set<string>): boolean {
  const { operator, numericValue, stringValue } = parseCriteriaValue(criteria, sd, c, v)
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

function parseCriteriaValue(raw: string, sd: any[][], c: any, v: Set<string>) {
  const trimmed = raw.trim()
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
  let stringValue = valuePart.startsWith('"') && valuePart.endsWith('"') ? valuePart.slice(1, -1) : valuePart
  let numericValue: number | undefined
  
  const cellRef = normalizeCellRef(stringValue)
  if (cellRef) {
    const val = evaluateCellValue(cellRef, sd, c, v)
    if (typeof val === 'number') numericValue = val
    else stringValue = String(val)
  } else if (!isNaN(Number(stringValue)) && stringValue !== '') {
    numericValue = Number(stringValue)
  }
  
  return { operator, numericValue, stringValue }
}
