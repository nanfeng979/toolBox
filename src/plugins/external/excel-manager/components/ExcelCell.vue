<script setup lang="ts">
import { ref, computed, inject, watch, nextTick } from 'vue'
import { parseFormulaReferences, FORMULA_COLORS, tokenizeFormula, cellRefToIndexes } from '../scripts/excelCalc'

const props = defineProps<{
  r: number
  c: number
  value: any           // 原始值（公式等）
  displayValue: any    // 计算后的显示值
}>()

const emits = defineEmits(['update'])

// 注入来自 ExcelManager 的上下文状态和方法
const context = inject<any>('excel-context')

const cellRef = ref<HTMLElement | null>(null)
const isEditing = ref(false)

// Caret persistence helpers
const saveCaretPosition = (element: HTMLElement) => {
  const selection = window.getSelection()
  if (!selection || !selection.rangeCount) return 0
  const range = selection.getRangeAt(0)
  const preSelectionRange = range.cloneRange()
  preSelectionRange.selectNodeContents(element)
  preSelectionRange.setEnd(range.startContainer, range.startOffset)
  return preSelectionRange.toString().length
}

const restoreCaretPosition = (element: HTMLElement, position: number) => {
  let charCount = 0
  const nodeStack: Node[] = [element]
  let node: Node | undefined
  let found = false

  while (!found && (node = nodeStack.pop())) {
    if (node.nodeType === 3) { // Text node
      const nextCharCount = charCount + (node as Text).length
      if (position <= nextCharCount) {
        const range = document.createRange()
        const sel = window.getSelection()
        range.setStart(node, position - charCount)
        range.collapse(true)
        sel?.removeAllRanges()
        sel?.addRange(range)
        found = true
      }
      charCount = nextCharCount
    } else {
      let i = node.childNodes.length
      while (i--) {
        nodeStack.push(node.childNodes[i])
      }
    }
  }
}

const renderTokenized = (el: HTMLElement, text: string) => {
  const tokens = tokenizeFormula(text)
  const refMap = new Map()
  let refCount = 0
  
  el.innerHTML = tokens.map(token => {
    if (token.type === 'ref') {
      const cleanRef = token.value.toUpperCase().replace(/\$/g, '')
      if (!refMap.has(cleanRef)) {
        refMap.set(cleanRef, FORMULA_COLORS[refCount % FORMULA_COLORS.length])
        refCount++
      }
      const color = refMap.get(cleanRef)
      return `<span class="formula-ref" data-ref="${token.value}" style="background: ${color}33; color: #222; border-radius: 3px; padding: 0 2px; cursor: pointer;">${token.value}</span>`
    } else if (token.type === 'operator') {
      return `<span style="color: #666;">${token.value}</span>`
    } else if (token.type === 'number') {
      return `<span style="color: #098658;">${token.value}</span>`
    }
    return token.value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }).join('')
}

// 内部计算：是否被公式引用高亮
const highlightInfo = computed(() => {
  if (!context.highlightedReferences.value) return null
  return context.highlightedReferences.value.find((ref: any) => ref.r === props.r && ref.c === props.c)
})

const highlightStyle = computed(() => {
  if (!highlightInfo.value) return {}
  const color = highlightInfo.value.color
  const isActive = context.activeReference.value?.r === props.r && context.activeReference.value?.c === props.c
  
  return {
    backgroundColor: isActive ? `${color}66` : `${color}15`, // Deeper background if active
    boxShadow: `inset 0 0 0 2px ${color}`, // Thicker border if active
    zIndex: isActive ? 2 : 1
  }
})

// 内部计算：是否获取焦点
const isFocused = computed(() => {
  return context.focusedCell.value?.r === props.r && context.focusedCell.value?.c === props.c
})

// 内部计算：是否处于选区内
const isSelected = computed(() => {
  const start = context.selectionStart.value
  const end = context.selectionEnd.value
  if (!start || !end) return false
  const rMin = Math.min(start.r, end.r)
  const rMax = Math.max(start.r, end.r)
  const cMin = Math.min(start.c, end.c)
  const cMax = Math.max(start.c, end.c)
  return props.r >= rMin && props.r <= rMax && props.c >= cMin && props.c <= cMax
})

// 内部计算：选区边框样式
const borderClasses = computed(() => {
  const start = context.selectionStart.value
  const end = context.selectionEnd.value
  if (!start || !end) return {}
  const rMin = Math.min(start.r, end.r)
  const rMax = Math.max(start.r, end.r)
  const cMin = Math.min(start.c, end.c)
  const cMax = Math.max(start.c, end.c)
  if (!(props.r >= rMin && props.r <= rMax && props.c >= cMin && props.c <= cMax)) return {}
  return {
    'selected-top': props.r === rMin,
    'selected-bottom': props.r === rMax,
    'selected-left': props.c === cMin,
    'selected-right': props.c === cMax,
  }
})

const onMousedown = () => {
  context.startSelection(props.r, props.c)
  // mark focused cell on single click but do not enter edit mode
  context.focusedCell.value = { r: props.r, c: props.c }
}

const onMouseenter = () => {
  context.updateSelection(props.r, props.c)
}

const onFocus = () => {
  // Keep focusedCell updated. Only show raw value when actually editing.
  context.focusedCell.value = { r: props.r, c: props.c }
  if (isEditing.value && cellRef.value) {
    const raw = props.value == null ? '' : String(props.value)
    renderTokenized(cellRef.value, raw)
    // Initial parse to show external highlights if it's already a formula
    onInput({ target: cellRef.value } as any)
  }
}

const onBlur = () => {
  if (cellRef.value) {
    const val = cellRef.value.innerText
    // 通知父组件更新数据
    emits('update', props.r, props.c, val)
    // exit edit mode
    isEditing.value = false
    context.focusedCell.value = null
    context.highlightedReferences.value = [] // Clear highlights on blur
    context.activeReference.value = null // Clear active reference on blur
    // 失焦时恢复显示计算后的值
    cellRef.value.innerText = String(props.displayValue)
  }
}

const onInput = (e: Event) => {
  if (!isEditing.value) return
  const element = e.target as HTMLElement
  const text = element.innerText
  
  if (text.startsWith('=')) {
    // Save caret
    const pos = saveCaretPosition(element)
    
    // Update external highlights
    const refs = parseFormulaReferences(text)
    context.highlightedReferences.value = refs.map((ref, index) => ({
      r: ref.r,
      c: ref.c,
      color: FORMULA_COLORS[index % FORMULA_COLORS.length]
    }))

    // Re-render local tokens
    renderTokenized(element, text)
    
    // Restore caret
    restoreCaretPosition(element, pos)
  } else {
    context.highlightedReferences.value = []
  }
}

const onCellClick = (e: MouseEvent) => {
  const target = e.target as HTMLElement
  if (target.classList.contains('formula-ref')) {
    const refStr = target.dataset.ref
    if (refStr) {
      const coords = cellRefToIndexes(refStr)
      if (coords) {
        context.activeReference.value = { r: coords.r, c: coords.c }
        // Optional: you can still alert for testing
        // alert(`单元格引用: ${refStr} (Row: ${coords.r}, Col: ${coords.c})`)
      }
    }
  } else {
    context.activeReference.value = null
  }
}

const onKeydown = (e: KeyboardEvent) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    cellRef.value?.blur()
  }
}

const onDblclick = async () => {
  // Enter edit mode on double click
  isEditing.value = true
  // ensure focus and show raw value
  await nextTick()
  if (cellRef.value) {
    const raw = props.value == null ? '' : String(props.value)
    renderTokenized(cellRef.value, raw)
    cellRef.value.focus()
    // Initial parse to show highlights
    onInput({ target: cellRef.value } as any)
    
    // place caret at end
    const range = document.createRange()
    range.selectNodeContents(cellRef.value)
    range.collapse(false)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
}

// 监听 displayValue 变化（如其他单元格修改触发了公式重新计算）
watch(() => props.displayValue, (newDisplay) => {
  if (!isFocused.value && cellRef.value) {
    cellRef.value.innerText = String(newDisplay)
  }
})
</script>

<template>
  <td class="grid-cell" 
      :class="{
        'empty': !value,
        'cell-focused': isFocused,
        'selected': isSelected,
        ...borderClasses
      }"
      :style="highlightStyle"
      @mousedown="onMousedown"
      @mouseenter="onMouseenter"
      :data-r="r"
      :data-c="c"
  >
      <div
      ref="cellRef"
      :contenteditable="isEditing"
      @focus="onFocus"
      @blur="onBlur"
      @input="onInput"
      @keydown="onKeydown"
      @click="onCellClick"
      @dblclick.stop.prevent="onDblclick"
    >
      {{ displayValue }}
    </div>
  </td>
</template>

<style scoped>
.grid-cell {
  border: 1px solid #e1e3e6;
  padding: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 80px;
  max-width: 300px;
  color: #000;
}

.grid-cell.empty {
  color: transparent;
}

.grid-cell.selected {
  background-color: rgba(16, 124, 65, 0.1); /* Light Excel green */
}

.grid-cell.cell-focused {
  position: relative;
  background-color: #fff; /* Ensure focused cell is white even if selected */
  z-index: 5;
}

.grid-cell > div[contenteditable] {
  display: block;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  outline: none;
  padding: 4px 8px;
  min-height: 24px;
  caret-color: #000;
}

.grid-cell.cell-focused > div[contenteditable] {
  color: #000;
  user-select: text;
}
</style>
