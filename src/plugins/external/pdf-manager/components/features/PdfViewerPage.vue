<script setup lang="ts">
import PdfViewer from '../PdfViewer.vue'

const props = defineProps<{
  src: string
}>()
</script>

<template>
  <div class="viewer-page">
    <div v-if="props.src" class="viewer-wrap">
      <PdfViewer :src="props.src" />
    </div>
    <div v-else class="empty-viewer">请选择或双击左侧文件以查看 PDF</div>
  </div>
</template>

<style scoped>
.viewer-page {
  flex: 1;
  display: flex;
  background: #525659;
}
.viewer-wrap {
  flex: 1;
}
.empty-viewer {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #ccc;
}
</style>
