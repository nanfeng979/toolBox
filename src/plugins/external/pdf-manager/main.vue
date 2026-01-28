<script setup lang="ts">
import { ref } from 'vue'
import PdfSidebar from './components/PdfSidebar.vue'
import FeatureNav from './components/FeatureNav.vue'
import PdfViewerPage from './components/features/PdfViewerPage.vue'
import ImageToPdf from './components/features/ImageToPdf.vue'
import TextToPdf from './components/features/TextToPdf.vue'
import PdfViewer from './components/PdfViewer.vue'

const files = ref<{ path: string; name: string }[]>([])
const currentPdfUrl = ref<string>('')
const showSidebar = ref(true)
const currentView = ref<'manage' | 'viewer' | 'image-to-pdf' | 'text-to-pdf'>('manage')

const features = [
  { id: 'manage', label: 'PDF 列表' },
  { id: 'image-to-pdf', label: '图片转 PDF' },
  { id: 'text-to-pdf', label: '文字转 PDF' },
  { id: 'viewer', label: '查看 PDF' }
] as const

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
  const normalizedPath = path.replace(/\\/g, '/')
  currentPdfUrl.value = `file:///${normalizedPath}`
}

const upsertFile = (path: string) => {
  const name = path.split(/[\\/]/).pop() || 'unknown.pdf'
  if (!files.value.find(f => f.path === path)) {
    files.value.push({ path, name })
  }
}

const openFileView = (path: string) => {
  previewFile(path)
  currentView.value = 'viewer'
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

const isDragging = ref(false)
const dragCounter = ref(0)

const handleDragEnter = (e: DragEvent) => {
  e.preventDefault()
  dragCounter.value += 1
  isDragging.value = true
}

const handleDragLeave = (e: DragEvent) => {
  e.preventDefault()
  dragCounter.value = Math.max(0, dragCounter.value - 1)
  if (dragCounter.value === 0) isDragging.value = false
}

const handleDrop = async (e: DragEvent) => {
  e.preventDefault()
  // reset drag state
  dragCounter.value = 0
  isDragging.value = false
  const fileList = e.dataTransfer?.files
  if (fileList && fileList.length > 0) {
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i]
      // 只处理 PDF
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        // 尝试通过预加载暴露的接口获取真实路径（可能返回 Promise 或 string）
        // @ts-ignore
        const maybePath = window.electron?.getPathForFile ? window.electron.getPathForFile(file) : (file as any).path
        const path = maybePath && typeof maybePath.then === 'function' ? await maybePath : maybePath
        if (path) {
          upsertFile(path)
          showSidebar.value = true
          currentView.value = 'manage'
        }
      }
    }
    return
  }

  // 如果不是文件列表拖入，尝试读取 text/plain（来自侧栏文件项拖拽）来预览
  const textPath = e.dataTransfer?.getData('text/plain')
  if (textPath) {
    previewFile(textPath)
  }
}

const handleImageGenerate = async (payload: { images: string[]; outputName: string }) => {
  try {
    // @ts-ignore
    const result = await window.electron.generateImagePdf(payload)
    if (result.success && result.filePath) {
      upsertFile(result.filePath)
      previewFile(result.filePath)
      currentView.value = 'viewer'
      showSidebar.value = true
    } else if (result.error !== 'Canceled') {
      alert(`生成失败: ${result.error}`)
    }
  } catch (err) {
    console.error(err)
    alert('生成图片 PDF 失败')
  }
}

const handleTextGenerate = async (payload: { content: string; outputName: string }) => {
  try {
    // @ts-ignore optional IPC
    const result = await window.electron?.generateTextPdf?.(payload)
    const path = result?.filePath || result || ''
    if (path) {
      upsertFile(path)
      previewFile(path)
      currentView.value = 'viewer'
      showSidebar.value = true
    } else {
      alert('生成失败或未返回文件路径')
    }
  } catch (err) {
    console.error(err)
    alert('生成文字 PDF 失败')
  }
}
</script>

<template>
  <div
    class="pdf-manager"
    @dragenter.prevent="handleDragEnter"
    @dragover.prevent
    @dragleave.prevent="handleDragLeave"
    @drop="handleDrop"
  >
    <div class="toolbar">
      <div class="toolbar-left">
        <span class="title">PDF 管理器</span>
      </div>
      <div class="toolbar-right">
        <button class="toggle-btn" :class="{ open: showSidebar }" @click="showSidebar = !showSidebar" :title="showSidebar ? '隐藏侧边栏' : '显示侧边栏'" aria-label="Toggle sidebar">
          <svg v-if="showSidebar" width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" class="icon-close">
            <rect x="2" y="2" width="16" height="16" rx="2" fill="rgba(255,255,255,0.06)" />
            <path d="M6.5 6.5L13.5 13.5M13.5 6.5L6.5 13.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <svg v-else width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" class="icon-open">
            <rect x="2" y="2" width="16" height="16" rx="2" fill="rgba(255,255,255,0.02)" />
            <rect x="5" y="6" width="10" height="1.6" rx="0.8" fill="currentColor" />
            <rect x="5" y="9" width="10" height="1.6" rx="0.8" fill="currentColor" />
            <rect x="5" y="12" width="10" height="1.6" rx="0.8" fill="currentColor" />
          </svg>
        </button>
      </div>
    </div>
      <FeatureNav :features="features" :current="currentView" @change="(id) => currentView = id as any" />

    <div class="main-body">
      <div v-if="isDragging" class="drag-overlay">
        <div class="overlay-box">
          <div class="overlay-icon">📥</div>
          <div class="overlay-text">松开以将拖入的 PDF 添加到列表</div>
        </div>
      </div>
        <div class="content-area">
          <template v-if="currentView === 'manage'">
            <div 
              class="preview-area"
              @dragover.prevent
              @drop="handleDrop"
            >
              <PdfViewer 
                v-if="currentPdfUrl" 
                :src="currentPdfUrl" 
              />
              <div v-else class="placeholder">
                <div class="placeholder-content">
                  <div class="icon">📄</div>
                  <div class="text">从右侧列表选择或拖拽 PDF 文件进行预览</div>
                </div>
              </div>
            </div>
          </template>

          <PdfViewerPage v-else-if="currentView === 'viewer'" :src="currentPdfUrl" />
          <ImageToPdf v-else-if="currentView === 'image-to-pdf'" class="flex-1" @generate="handleImageGenerate" />
          <TextToPdf v-else-if="currentView === 'text-to-pdf'" class="flex-1" @generate="handleTextGenerate" />
        </div>

        <PdfSidebar
          v-if="showSidebar"
          :files="files"
          @add-files="addFiles"
          @merge-files="mergeFiles"
          @preview-file="previewFile"
          @open-file="openFileView"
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
  position: relative;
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
.toggle-btn.open {
  background: var(--vscode-toolbar-activeBackground);
  color: var(--vscode-sideBarTitle-foreground);
}
.toggle-btn.open svg {
  transform: rotate(90deg);
}

.main-body {
  flex: 1;
  display: flex;
  overflow: hidden;
  position: relative;
}

.content-area {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.preview-area {
  flex: 1;
  background: #525659; /* Standard PDF viewer background color */
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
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

.drag-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0,0,0,0.55);
  z-index: 1200;
}
.overlay-box {
  background: rgba(255,255,255,0.06);
  border: 1px dashed rgba(255,255,255,0.15);
  color: #fff;
  padding: 24px 36px;
  border-radius: 8px;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
}
.overlay-icon {
  font-size: 36px;
}
.overlay-text {
  font-size: 16px;
}
</style>
