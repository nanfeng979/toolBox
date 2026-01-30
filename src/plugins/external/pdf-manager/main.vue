<script setup lang="ts">
import { onMounted, ref } from 'vue'
import PdfSidebar from './components/PdfSidebar.vue'
import FeatureNav from './components/FeatureNav.vue'
import PdfViewerPage from './components/features/PdfViewerPage.vue'
import ImageToPdf from './components/features/ImageToPdf.vue'
import TextToPdf from './components/features/TextToPdf.vue'
import SplitPdf from './components/features/SplitPdf.vue'
import MergePdf from './components/features/MergePdf.vue'
import PdfViewer from './components/PdfViewer.vue'

type ManagedFile = { path: string; name: string; relativePath: string; modifiedAt?: number }

const STORAGE_DIR = 'src/plugins/external/pdf-manager/files'

const files = ref<ManagedFile[]>([])
const currentPdfUrl = ref<string>('')
const showSidebar = ref(true)
const currentView = ref<'manage' | 'viewer' | 'image-to-pdf' | 'text-to-pdf' | 'split-pdf' | 'merge-pdf'>('manage')

const features = [
  { id: 'manage', label: 'PDF 列表' },
  { id: 'image-to-pdf', label: '图片转 PDF' },
  { id: 'text-to-pdf', label: '文字转 PDF' },
  { id: 'split-pdf', label: '拆分 PDF' },
  { id: 'merge-pdf', label: '合并 PDF' },
  { id: 'viewer', label: '查看 PDF' }
] as const

const normalizePath = (pathStr: string) => pathStr.replace(/\\/g, '/')

const toFileUrl = (absolutePath: string) => `file:///${normalizePath(absolutePath)}`

const refreshFiles = async () => {
  try {
    // @ts-ignore
    const result = await window.electron.listFiles(STORAGE_DIR, ['.pdf'])
    if (result?.success && Array.isArray(result.files)) {
      files.value = result.files
        .map((f: any) => ({
          path: f.path,
          name: f.name,
          relativePath: f.relativePath,
          modifiedAt: f.modifiedAt
        }))
        .sort((a, b) => (b.modifiedAt ?? 0) - (a.modifiedAt ?? 0))
    }
  } catch (err) {
    console.error('Failed to refresh PDF list', err)
  }
}

const copyFileIntoStorage = async (absolutePath: string) => {
  try {
    // @ts-ignore
    const result = await window.electron.copyFileToDir({
      sourcePath: absolutePath,
      targetDir: STORAGE_DIR
    })
    if (result?.success && result.filePath) {
      return result.filePath as string
    }
    if (result?.error && result.error !== 'Canceled') {
      alert(`保存文件失败: ${result.error}`)
    }
  } catch (err) {
    console.error('Copy file failed', err)
    alert('保存文件失败')
  }
  return null
}

const addFiles = async () => {
  // @ts-ignore
  const paths = await window.electron.selectPdfFiles()
  if (paths && paths.length) {
    const imported: string[] = []
    for (const originalPath of paths) {
      const storedPath = await copyFileIntoStorage(originalPath)
      if (storedPath) imported.push(storedPath)
    }
    if (imported.length > 0) {
      await refreshFiles()
      previewFile(imported[imported.length - 1])
      showSidebar.value = true
    }
  }
}

const removeFile = async (file: ManagedFile) => {
  try {
    // @ts-ignore
    const result = await window.electron.deleteFile(file.relativePath)
    if (result?.success) {
      files.value = files.value.filter((f) => f.relativePath !== file.relativePath)
      if (currentPdfUrl.value === toFileUrl(file.path)) {
        currentPdfUrl.value = ''
      }
    } else if (result?.error && result.error !== 'Canceled') {
      alert(`删除失败: ${result.error}`)
    }
  } catch (err) {
    console.error('Delete file failed', err)
    alert('删除文件失败')
  }
}

const previewFile = (path: string) => {
  currentPdfUrl.value = toFileUrl(path)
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
    if (result.filePath) {
      const storedPath = await copyFileIntoStorage(result.filePath)
      await refreshFiles()
      previewFile(storedPath || result.filePath)
    }
    alert('合并成功!')
  } else {
    if (result.error !== 'Canceled') {
      alert(`合并失败: ${result.error}`)
    }
  }
}

const isDragging = ref(false)
const dragCounter = ref(0)

const checkIsPdfDrag = (e: DragEvent): boolean => {
  if (!e.dataTransfer) return false
  
  // Check dataTransfer.items for file types
  if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
    for (let i = 0; i < e.dataTransfer.items.length; i++) {
      const item = e.dataTransfer.items[i]
      if (item.kind === 'file') {
        const type = item.type
        if (type === 'application/pdf') {
          return true
        }
      }
    }
  }
  
  // Fallback: check dataTransfer.types
  if (e.dataTransfer.types && e.dataTransfer.types.includes('Files')) {
    // We can't determine file type at this point, assume it might be PDF
    // This will be refined in handleDrop
    return true
  }
  
  return false
}

const handleDragEnter = (e: DragEvent) => {
  e.preventDefault()
  dragCounter.value += 1
  
  // Only show overlay for PDF files or when we can't determine type yet
  // Don't show overlay for image-to-pdf, split-pdf, merge-pdf views (let component handle it)
  if (currentView.value !== 'image-to-pdf' && currentView.value !== 'split-pdf' && currentView.value !== 'merge-pdf' && checkIsPdfDrag(e)) {
    isDragging.value = true
  }
}

const handleDragLeave = (e: DragEvent) => {
  e.preventDefault()
  dragCounter.value = Math.max(0, dragCounter.value - 1)
  if (dragCounter.value === 0) {
    isDragging.value = false
  }
}

const handleDrop = async (e: DragEvent) => {
  e.preventDefault()
  // reset drag state
  dragCounter.value = 0
  isDragging.value = false
  
  const fileList = e.dataTransfer?.files
  if (fileList && fileList.length > 0) {
    // Check if files are images and we're in image-to-pdf view
    const hasImages = Array.from(fileList).some(f => 
      f.type.startsWith('image/') || 
      /\.(png|jpe?g)$/i.test(f.name)
    )
    
    if (hasImages && currentView.value === 'image-to-pdf') {
      // Let ImageToPdf component handle the drop
      return
    }
    
    if (currentView.value === 'split-pdf' || currentView.value === 'merge-pdf') {
      return
    }

    // Handle PDF files
    const importedPaths: string[] = []
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i]
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        // @ts-ignore
        const maybePath = window.electron?.getPathForFile ? window.electron.getPathForFile(file) : (file as any).path
        const absolutePath = maybePath && typeof maybePath.then === 'function' ? await maybePath : maybePath
        if (absolutePath) {
          const storedPath = await copyFileIntoStorage(absolutePath)
          if (storedPath) {
            importedPaths.push(storedPath)
          }
        }
      }
    }
    if (importedPaths.length > 0) {
      await refreshFiles()
      showSidebar.value = true
      currentView.value = 'manage'
      previewFile(importedPaths[importedPaths.length - 1])
    }
    return
  }

  // 如果不是文件列表拖入，尝试读取 text/plain（来自侧栏文件项拖拽）来预览
  const textPath = e.dataTransfer?.getData('text/plain')
  if (textPath) {
    previewFile(textPath)
  }
}

const handleImageGenerated = (filePath: string) => {
  refreshFiles().then(() => {
    previewFile(filePath)
    currentView.value = 'viewer'
    showSidebar.value = true
  })
}

const handleTextGenerate = async (payload: { content: string; outputName: string }) => {
  try {
    // @ts-ignore optional IPC
    const result = await window.electron?.generateTextPdf?.(payload)
    const path = result?.filePath || result || ''
    if (path) {
      const storedPath = await copyFileIntoStorage(path)
      const previewTarget = storedPath || path
      await refreshFiles()
      previewFile(previewTarget)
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

const handleSplitGenerated = (filePath: string) => {
  refreshFiles().then(() => {
    previewFile(filePath)
    currentView.value = 'viewer'
    showSidebar.value = true
  })
}

const handleMergeGenerated = (filePath: string) => {
  refreshFiles().then(() => {
    previewFile(filePath)
    currentView.value = 'viewer'
    showSidebar.value = true
  })
}

onMounted(() => {
  refreshFiles()
})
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

          <keep-alive>
            <PdfViewerPage v-if="currentView === 'viewer'" :src="currentPdfUrl" />
            <ImageToPdf v-else-if="currentView === 'image-to-pdf'" class="flex-1" @generated="handleImageGenerated" />
            <TextToPdf v-else-if="currentView === 'text-to-pdf'" class="flex-1" @generate="handleTextGenerate" />
            <SplitPdf v-else-if="currentView === 'split-pdf'" class="flex-1" @generated="handleSplitGenerated" />
            <MergePdf v-else-if="currentView === 'merge-pdf'" class="flex-1" @generated="handleMergeGenerated" />
          </keep-alive>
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
