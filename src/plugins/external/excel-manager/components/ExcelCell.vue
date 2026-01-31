<script setup lang="ts">
const props = defineProps<{
  r: number
  c: number
  value: any
  displayValue: string | number
  isFocused: boolean
  isSelected: boolean
  borderClasses: Record<string, boolean>
}>()

const emits = defineEmits<{
  (e: 'focus', event: FocusEvent, r: number, c: number): void
  (e: 'blur', event: FocusEvent, r: number, c: number): void
  (e: 'input', r: number, c: number, value: string): void
  (e: 'keydown', event: KeyboardEvent, r: number, c: number): void
  (e: 'mousedown', r: number, c: number): void
  (e: 'mouseenter', r: number, c: number): void
}>()

const onInput = (e: Event) => {
  emits('input', props.r, props.c, (e.target as HTMLElement).innerText)
}
</script>

<template>
  <td class="grid-cell" 
      :class="{
        'empty': !value,
        'cell-focused': isFocused,
        'selected': isSelected,
        ...borderClasses
      }"
      @mousedown="$emit('mousedown', r, c)"
      @mouseenter="$emit('mouseenter', r, c)"
      :data-r="r"
      :data-c="c"
  >
    <div
      contenteditable="true"
      @focus="(e) => $emit('focus', e, r, c)"
      @blur="(e) => $emit('blur', e, r, c)"
      @input="onInput"
      @keydown="(e) => $emit('keydown', e, r, c)"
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
  user-select: text;
}
</style>
