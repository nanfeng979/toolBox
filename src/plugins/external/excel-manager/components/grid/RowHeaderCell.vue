<script setup lang="ts">
defineProps<{
  row: number
  active: boolean
}>()
</script>

<template>
  <td class="row-header-cell" :class="{ active }">
    {{ row }}
  </td>
</template>

<style scoped>
.row-header-cell {
  background: #f8f9fa;
  border: 1px solid #d4d4d4;
  padding: 4px 8px;
  color: #666;
  font-weight: 600;
  text-align: center;
  width: 40px;
  position: sticky;
  left: 0;
  z-index: 10;
}

.row-header-cell.active {
  color: #107c41;
  background-color: #e7f1ec;
}
</style>
