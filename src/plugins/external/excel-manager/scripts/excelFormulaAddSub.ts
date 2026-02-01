// excelFormulaAddSub.ts
// 主入口：分发公式计算请求到不同的专用计算模块
import { computeSimpleFormula } from './excelFormulaSimple'
import { computeComplexFormula } from './excelFormulaComplex'
import { evaluateFunctionCall } from './excelFormulaSum'

/**
 * 处理公式计算的主入口函数。
 * 根据公式复杂度分发到不同的处理逻辑：
 * 1. 简单的 SUM/SUMIF/SUMIFS 函数调用
 * 2. 包含括号或嵌套函数的复杂表达式
 * 3. 简单的四则运算（无括号）
 * 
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
  const trimmed = expr.trim()
  const upper = trimmed.toUpperCase()

  // 1. 优先处理单一函数调用的情况 (性能优化)
  if (upper.startsWith('SUMIF(') && trimmed.endsWith(')')) {
    const args = extractTopLevelArgs(trimmed.slice(6, -1))
    return evaluateFunctionCall('SUMIF', args, sheetData, cache, visited, computeAddSubFormula)
  }
  
  if (upper.startsWith('SUMIFS(') && trimmed.endsWith(')')) {
    const args = extractTopLevelArgs(trimmed.slice(7, -1))
    return evaluateFunctionCall('SUMIFS', args, sheetData, cache, visited, computeAddSubFormula)
  }

  if (upper.startsWith('SUM(') && trimmed.endsWith(')')) {
    const args = extractTopLevelArgs(trimmed.slice(4, -1))
    return evaluateFunctionCall('SUM', args, sheetData, cache, visited, computeAddSubFormula)
  }

  // 2. 包含括号或可能包含嵌套函数的情况 -> 使用递归解析器
  if (trimmed.includes('(') || trimmed.includes(')')) {
    return computeComplexFormula(trimmed, sheetData, cache, visited, computeAddSubFormula)
  }

  // 3. 默认情况：简单的四则运算（无括号）
  return computeSimpleFormula(trimmed, sheetData, cache, visited)
}

/**
 * 辅助函数：从函数括号内提取顶层参数
 */
function extractTopLevelArgs(argsContent: string): string[] {
  const args: string[] = []
  let depth = 0
  let current = ''
  for (let i = 0; i < argsContent.length; i++) {
    const char = argsContent[i]
    if (char === '(') depth++
    else if (char === ')') depth--
    
    if (char === ',' && depth === 0) {
      args.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  if (current.trim()) args.push(current.trim())
  return args
}

