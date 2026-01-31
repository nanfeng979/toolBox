<script setup lang="ts">
import { ref, computed, inject, watch, nextTick } from 'vue'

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
    cellRef.value.innerText = raw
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
    // 失焦时恢复显示计算后的值
    cellRef.value.innerText = String(props.displayValue)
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
    cellRef.value.innerText = raw
    cellRef.value.focus()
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
      @keydown="onKeydown"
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
