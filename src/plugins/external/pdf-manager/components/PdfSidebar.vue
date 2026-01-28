<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{
  files: { path: string; name: string; relativePath: string }[]
}>()

const emit = defineEmits<{
  (e: 'add-files'): void
  (e: 'merge-files', files: string[]): void
  (e: 'preview-file', path: string): void
  (e: 'remove-file', file: { path: string; name: string; relativePath: string }): void
  (e: 'open-file', path: string): void
}>()

const selectedFiles = ref<Set<string>>(new Set())

watch(
  () => props.files.map((f) => f.path),
  (paths) => {
    const valid = new Set(paths)
    selectedFiles.value.forEach((path) => {
      if (!valid.has(path)) {
        selectedFiles.value.delete(path)
      }
    })
  }
)

const toggleSelection = (path: string) => {
  if (selectedFiles.value.has(path)) {
    selectedFiles.value.delete(path)
  } else {
    selectedFiles.value.add(path)
  }
}

const handleDragStart = (e: DragEvent, path: string) => {
  if (e.dataTransfer) {
    e.dataTransfer.setData('text/plain', path)
    e.dataTransfer.effectAllowed = 'copy'
  }
}

const onMerge = () => {
  emit('merge-files', Array.from(selectedFiles.value))
}

const confirmRemove = (file: { path: string; name: string; relativePath: string }) => {
  const ok = confirm(`确认删除 "${file.name}" 吗？此操作不可撤销。`)
  if (ok) {
    emit('remove-file', file)
  }
}
</script>

<template>
  <div class="pdf-sidebar">
    <div class="sidebar-header">
      <span>PDF 文件列表</span>
      <div class="actions">
        <button @click="$emit('add-files')" title="添加文件">➕</button>
        <button @click="onMerge" :disabled="selectedFiles.size < 2" title="合并选中">🔗</button>
      </div>
    </div>
    <div class="file-list">
      <div v-if="files.length === 0" class="empty-tip">
        点击上方 "+" 添加 PDF 文件<br>
        可以将加载的文件拖入左侧预览
      </div>
      <div 
        v-for="file in files" 
        :key="file.path"
        class="file-item"
        draggable="true"
        @dragstart="handleDragStart($event, file.path)"
        @click="$emit('preview-file', file.path)"
        @dblclick="$emit('open-file', file.path)"
      >
        <input 
          type="checkbox" 
          :checked="selectedFiles.has(file.path)"
          @click.stop="toggleSelection(file.path)"
        />
        <div class="file-info">
          <span class="file-name" :title="file.path">{{ file.name }}</span>
        </div>
        <button class="remove-btn" @click.stop="confirmRemove(file)">×</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pdf-sidebar {
  width: 250px;
  background: var(--vscode-sideBar-background);
  border-left: 1px solid var(--vscode-panel-border);
  display: flex;
  flex-direction: column;
  height: 100%;
}
.sidebar-header {
  padding: 10px;
  font-weight: bold;
  border-bottom: 1px solid var(--vscode-panel-border);
  background: var(--vscode-sideBar-sectionHeader-background);
  color: var(--vscode-sideBarTitle-foreground);
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.actions button {
  background: transparent;
  border: none;
  color: var(--vscode-foreground);
  cursor: pointer;
  margin-left: 5px;
  padding: 4px;
  border-radius: 3px;
  font-size: 14px;
}
.actions button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.actions button:hover:not(:disabled) {
  background: var(--vscode-list-hoverBackground);
}
.file-list {
  flex: 1;
  overflow-y: auto;
  padding: 5px 0;
}
.file-item {
  display: flex;
  align-items: center;
  padding: 5px 10px;
  cursor: grab;
  border-bottom: 1px solid transparent;
  color: var(--vscode-foreground);
}
.file-item:hover {
  background: var(--vscode-list-hoverBackground);
}
.file-info {
  flex: 1;
  overflow: hidden;
  margin: 0 8px;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 13px;
}
.remove-btn {
  background: none;
  border: none;
  color: var(--vscode-foreground);
  opacity: 0.6;
  cursor: pointer;
}
.remove-btn:hover {
  opacity: 1;
  color: var(--vscode-errorForeground);
}
.empty-tip {
  padding: 20px;
  text-align: center;
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
  line-height: 1.5;
}
</style>
