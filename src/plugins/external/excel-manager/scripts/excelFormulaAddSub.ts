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
export function computeAddSubFormula(
  expr: string,
  sheetData: any[][],
  cache: Record<string, number | string>,
  visited: Set<string>,
): number {
  // 先将表达式按加减拆分，保留符号
  const addSubTokens = expr.match(/([+-]?[^+-]+)/g)?.map(t => t.trim()).filter(Boolean) || []
  // 对每个加减项，处理乘除
  function parseMulDiv(token: string): number {
    // 匹配第一个符号
    let sign = 1
    let part = token
    if (part.startsWith('+')) {
      part = part.slice(1)
    } else if (part.startsWith('-')) {
      sign = -1
      part = part.slice(1)
    }
    // 乘除拆分
    const mulDivTokens = part.split(/([*/])/).map(t => t.trim()).filter(t => t.length > 0)
    // 先处理第一个因子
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
    // 判断是否为单元格引用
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
