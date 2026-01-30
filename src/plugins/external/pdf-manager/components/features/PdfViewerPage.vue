<script setup lang="ts">
import { ref } from 'vue'
import PdfViewer from '../PdfViewer.vue'

const props = defineProps<{
  src: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'drop-files', files: FileList): void
  (e: 'preview', path: string): void
}>()

const isPreviewDragOver = ref(false)

const handleDragEnter = (e: DragEvent) => {
  e.preventDefault()
  const types = Array.from(e.dataTransfer?.types || [])
  if (types.includes('Files') || types.includes('text/plain')) {
    isPreviewDragOver.value = true
  }
}

const handleDragOver = (e: DragEvent) => {
  e.preventDefault()
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'copy'
  }
  isPreviewDragOver.value = true
}

const handleDragLeave = (e: DragEvent) => {
  e.preventDefault()
  isPreviewDragOver.value = false
}

const handleDrop = (e: DragEvent) => {
  e.preventDefault()
  isPreviewDragOver.value = false

  const fileList = e.dataTransfer?.files
  if (fileList && fileList.length > 0) {
    emit('drop-files', fileList)
    return
  }

  const path = e.dataTransfer?.getData('text/plain')
  if (path && path.toLowerCase().endsWith('.pdf')) {
    emit('preview', path)
  }
}
</script>

<template>
  <div class="viewer-page">
    <div class="viewer-header">
      <button v-if="props.src" class="close-btn" @click="emit('close')" title="关闭当前 PDF">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
          <path d="M1.293 1.293a1 1 0 011.414 0L8 6.586l5.293-5.293a1 1 0 111.414 1.414L9.414 8l5.293 5.293a1 1 0 01-1.414 1.414L8 9.414l-5.293 5.293a1 1 0 01-1.414-1.414L6.586 8 1.293 2.707a1 1 0 010-1.414z"/>
        </svg>
        关闭
      </button>
    </div>

    <div
      class="preview-panel"
      @dragenter.prevent="handleDragEnter"
      @dragover.prevent="handleDragOver"
      @dragleave.prevent="handleDragLeave"
      @drop.prevent="handleDrop"
    >
      <div v-if="props.src" class="pdf-preview">
        <PdfViewer :src="props.src" />
        <div
          class="drop-overlay"
          :class="{ active: isPreviewDragOver }"
          @dragenter.prevent="handleDragEnter"
          @dragover.prevent="handleDragOver"
          @dragleave.prevent="handleDragLeave"
          @drop.prevent="handleDrop"
        >
          <div class="drop-text">松开以替换当前 PDF</div>
        </div>
      </div>
      <div v-else class="preview-placeholder">
        <div class="placeholder-icon">📄</div>
        <div class="placeholder-text">选择PDF文件后显示预览</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.viewer-page {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: #525659;
}
.viewer-header {
  height: 32px;
  background: #323639;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 0 10px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
}
.close-btn {
  background: transparent;
  border: none;
  color: #fff;
  opacity: 0.7;
  cursor: pointer;
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 4px;
}
.close-btn:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.1);
}
.preview-panel {
  flex: 1;
  position: relative;
  display: flex;
  background: #525659;
}

.pdf-preview {
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
}

.drop-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font-size: 16px;
  opacity: 0;
  pointer-events: auto;
  transition: opacity 0.15s ease;
  cursor: copy;
}

.drop-overlay.active {
  opacity: 1;
}

.preview-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.5);
}

.preview-placeholder .placeholder-icon {
  font-size: 64px;
  margin-bottom: 16px;
}

.preview-placeholder .placeholder-text {
  font-size: 14px;
}
</style>
