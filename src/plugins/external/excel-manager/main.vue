<script setup lang="ts">
import ExcelManager from './components/ExcelManager.vue'
</script>

<template>
  <div class="excel-viewer-plugin">
    <ExcelManager />
  </div>
</template>

<style scoped>
.excel-viewer-plugin {
  width: 100%;
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
</style>
