<script setup lang="ts">
interface SheetData {
  name: string
  data: any[][]
}

defineProps<{
  sheets: SheetData[]
  modelValue: number
}>()

defineEmits<{
  (e: 'update:modelValue', value: number): void
}>()
</script>

<template>
  <div class="sheet-tabs">
    <div 
      v-for="(sheet, index) in sheets" 
      :key="sheet.name"
      class="sheet-tab"
      :class="{ active: modelValue === index }"
      @click="$emit('update:modelValue', index)"
    >
      {{ sheet.name }}
    </div>
  </div>
</template>

<style scoped>
.sheet-tabs {
  display: flex;
  background: #f0f0f0;
  border-top: 1px solid #d4d4d4;
  padding: 2px 4px 0;
  overflow-x: auto;
  gap: 2px;
}

.sheet-tab {
  padding: 6px 16px;
  font-size: 12px;
  cursor: pointer;
  background: transparent;
  border: 1px solid transparent;
  border-bottom: none;
  border-radius: 4px 4px 0 0;
  color: #444;
  position: relative;
  top: 1px;
}

.sheet-tab:hover {
  background: #e0e0e0;
}

.sheet-tab.active {
  background: #fff;
  border-color: #d4d4d4;
  color: #107c41; /* Excel Green */
  font-weight: 600;
  box-shadow: 0 2px 0 #fff; /* Cover bottom border */
  z-index: 2;
}
</style>
