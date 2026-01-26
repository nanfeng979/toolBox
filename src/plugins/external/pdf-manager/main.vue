<script setup lang="ts">
import { ref } from 'vue'
import PdfSidebar from './components/PdfSidebar.vue'

const files = ref<{ path: string; name: string }[]>([])
const currentPdfUrl = ref<string>('')
const showSidebar = ref(true)

const addFiles = async () => {
  // @ts-ignore
  const paths = await window.electron.selectPdfFiles()
  if (paths && paths.length) {
    paths.forEach((p: string) => {
      // Avoid duplicates
      if (!files.value.find(f => f.path === p)) {
        // Simple name extraction
        const name = p.split(/[\\/]/).pop() || 'unknown.pdf'
        files.value.push({ path: p, name })
      }
    })
  }
}

const removeFile = (path: string) => {
  files.value = files.value.filter(f => f.path !== path)
  if (currentPdfUrl.value === `file://${path}`) {
    currentPdfUrl.value = ''
  }
}

const previewFile = (path: string) => {
  // Convert Windows backslashes to forward slashes and ensure proper protocol
  const normalizedPath = path.replace(/\\/g, '/')
  currentPdfUrl.value = `file:///${normalizedPath}`
}

const mergeFiles = async (filePaths: string[]) => {
  if (filePaths.length < 2) return
  // @ts-ignore
  const result = await window.electron.mergePdfs(filePaths)
  if (result.success) {
    // Add the merged file to the list
    const path = result.filePath
    const name = path.split(/[\\/]/).pop() || 'merged.pdf'
    if (!files.value.find(f => f.path === path)) {
      files.value.push({ path, name })
    }
    // Preview it?
    previewFile(path)
    alert('合并成功!')
  } else {
    if (result.error !== 'Canceled') {
      alert(`合并失败: ${result.error}`)
    }
  }
}

const handleDrop = (e: DragEvent) => {
  e.preventDefault()
  const path = e.dataTransfer?.getData('text/plain')
  if (path) {
    previewFile(path)
  }
}
</script>

<template>
  <div class="pdf-manager">
    <div class="toolbar">
      <div class="toolbar-left">
        <span class="title">PDF 管理器</span>
      </div>
      <div class="toolbar-right">
        <button class="toggle-btn" @click="showSidebar = !showSidebar" :title="showSidebar ? '隐藏侧边栏' : '显示侧边栏'">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M1 2h14v12H1V2zm13 11V3h-4v10h4zM2 3v10h8V3H2z"/></svg>
        </button>
      </div>
    </div>

    <div class="main-body">
      <div 
        class="preview-area"
        @dragover.prevent
        @drop="handleDrop"
      >
        <!-- @vue-ignore -->
        <webview 
          v-if="currentPdfUrl" 
          :src="currentPdfUrl" 
          class="pdf-viewer"
        ></webview>
        <div v-else class="placeholder">
          <div class="placeholder-content">
            <div class="icon">📄</div>
            <div class="text">从右侧列表选择或拖拽 PDF 文件进行预览</div>
          </div>
        </div>
      </div>

      <PdfSidebar
        v-if="showSidebar"
        :files="files"
        @add-files="addFiles"
        @merge-files="mergeFiles"
        @preview-file="previewFile"
        @remove-file="removeFile"
      />
    </div>
  </div>
</template>

<style scoped>
.pdf-manager {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
}

.toolbar {
  height: 35px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  background-color: var(--vscode-titleBar-activeBackground);
  border-bottom: 1px solid var(--vscode-panel-border);
}

.title {
  font-weight: bold;
}

.toggle-btn {
  background: transparent;
  border: none;
  color: var(--vscode-foreground);
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  display: flex;
  align-items: center;
}
.toggle-btn:hover {
  background: var(--vscode-toolbar-hoverBackground);
}

.main-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.preview-area {
  flex: 1;
  background: #525659; /* Standard PDF viewer background color */
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
}

.pdf-viewer {
  width: 100%;
  height: 100%;
  border: none;
}

.placeholder {
  color: #ccc;
  text-align: center;
}
.placeholder-content {
  opacity: 0.5;
}
.placeholder .icon {
  font-size: 48px;
  margin-bottom: 10px;
}
</style>
