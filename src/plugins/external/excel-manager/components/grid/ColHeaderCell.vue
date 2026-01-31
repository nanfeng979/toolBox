<script setup lang="ts">
defineProps<{
  label: string
  active: boolean
}>()
</script>

<template>
  <th class="col-header-cell" :class="{ active }">
    {{ label }}
  </th>
</template>

<style scoped>
.col-header-cell {
  background: #f8f9fa;
  border: 1px solid #d4d4d4;
  padding: 4px 8px;
  color: #666;
  font-weight: 600;
  text-align: center;
  min-width: 60px;
  position: sticky;
  top: 0;
  z-index: 10;
  box-shadow: 0 1px 0 #d4d4d4; /* Fix sticky border glitch */
}

.col-header-cell.active {
  color: #107c41;
  background: #e7f1ec;
}
</style>
