<script setup lang="ts">
import { ref } from 'vue'
import { PDFDocument } from 'pdf-lib'
import * as pdfjsLib from 'pdfjs-dist'

// Configure PDF.js worker
const workerPath = new URL('../../scripts/pdf.worker.min.mjs', import.meta.url).toString()
pdfjsLib.GlobalWorkerOptions.workerSrc = workerPath

const STORAGE_DIR = 'src/plugins/external/pdf-manager/files'
const THUMBNAILS_DIR = 'src/plugins/external/pdf-manager/thumbnails'

const emit = defineEmits<{
  (e: 'generated', filePath: string): void
}>()

const files = ref<{ 
  name: string; 
  path: string;
  pageCount?: number;
  thumbnailUrl?: string;
  missing?: boolean 
}[]>([])
const isGenerating = ref(false)
const previewUrl = ref('')

const STORAGE_KEY = 'pdf_manager_merge_pdf_files'

// 保存到本地存储
const saveFiles = () => {
  const data = files.value.map(f => ({
    name: f.name,
    path: f.path,
    pageCount: f.pageCount
  }))
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

// 恢复保存的PDF
const restoreFiles = async () => {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (!saved) return
  
  try {
    const list = JSON.parse(saved)
    const restored: typeof files.value = []
    
    for (const item of list) {
      // @ts-ignore
      const exists = await window.electron.fileExists(item.path)
      if (exists) {
        restored.push({
          ...item,
          missing: false
        })
      } else {
        restored.push({
          ...item,
          missing: true
        })
      }
    }
    files.value = restored
    void hydrateThumbnails()
  } catch (err) {
    console.error('Failed to restore files:', err)
  }
}

restoreFiles()

// 加载PDF文件信息
const loadPdfInfo = async (path: string) => {
  try {
    const normalizedPath = path.replace(/\\/g, '/')
    const response = await fetch(`local-resource:///${normalizedPath}`)
    const arrayBuffer = await response.arrayBuffer()
    const pdfDoc = await PDFDocument.load(arrayBuffer)
    return pdfDoc.getPageCount()
  } catch (err) {
    console.error('Failed to load PDF info:', err)
    return 0
  }
}

// 渲染PDF第一页为缩略图
const renderPdfThumbnail = async (path: string): Promise<string> => {
  try {
    const normalizedPath = path.replace(/\\/g, '/')
    const url = `local-resource:///${normalizedPath}`
    
    // 使用 pdfjs 加载 PDF
    const loadingTask = pdfjsLib.getDocument(url)
    const pdf = await loadingTask.promise
    
    // 获取第一页
    const page = await pdf.getPage(1)
    
    // 设置缩放比例以生成合适大小的缩略图
    const scale = 1.0
    const viewport = page.getViewport({ scale })
    
    // 创建 canvas
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Cannot get canvas context')
    
    canvas.height = viewport.height
    canvas.width = viewport.width
    
    // 渲染 PDF 页面到 canvas
    const renderContext = {
      canvasContext: context,
      viewport: viewport
    }
    
    await page.render(renderContext).promise
    
    // 将 canvas 转换为 data URL
    return canvas.toDataURL('image/png')
  } catch (err) {
    console.error('Failed to render PDF thumbnail:', err)
    return ''
  }
}

const hydrateThumbnails = async () => {
  for (const file of files.value) {
    if (file.missing || file.thumbnailUrl) continue
    const thumbnail = await renderPdfThumbnail(file.path)
    if (thumbnail) {
      file.thumbnailUrl = thumbnail
    }
  }
}

const addFiles = async (fileList: FileList | null) => {
  if (!fileList) return
  let changed = false
  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i]
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) continue
    
    // @ts-ignore
    const path = window.electron?.getPathForFile ? await window.electron.getPathForFile(file) : (file as any).path
    if (path && !files.value.find(f => f.path === path)) {
      // 获取页数和缩略图
      const pageCount = await loadPdfInfo(path)
      const thumbnailUrl = await renderPdfThumbnail(path)
      
      files.value.push({ 
        name: file.name, 
        path,
        pageCount,
        thumbnailUrl,
        missing: false 
      })
      changed = true
    }
  }
  if (changed) saveFiles()
}

// 处理从侧边栏拖入的PDF
const handleDropFromSidebar = async (path: string) => {
  if (!path.toLowerCase().endsWith('.pdf')) return
  if (files.value.find(f => f.path === path)) return
  
  // @ts-ignore
  const exists = await window.electron.fileExists(path)
  if (!exists) {
    alert('文件不存在')
    return
  }
  
  const name = path.split(/[\/\\]/).pop() || 'unknown.pdf'
  const pageCount = await loadPdfInfo(path)
  const thumbnailUrl = await renderPdfThumbnail(path)
  
  files.value.push({ 
    name,
    path,
    pageCount,
    thumbnailUrl,
    missing: false 
  })
  saveFiles()
}

const onInput = (e: Event) => {
  const target = e.target as HTMLInputElement
  addFiles(target.files)
  target.value = ''
}

const onDrop = async (e: DragEvent) => {
  e.preventDefault()
  
  const fileList = e.dataTransfer?.files
  if (fileList && fileList.length > 0) {
    await addFiles(fileList)
  } else {
    // 从侧边栏拖入
    const path = e.dataTransfer?.getData('text/plain')
    if (path) {
      await handleDropFromSidebar(path)
    }
  }
}

const onMerge = async () => {
  if (files.value.length < 2 || isGenerating.value) {
    if (files.value.length < 2) {
      alert('至少需要2个PDF文件才能合并')
    }
    return
  }
  
  isGenerating.value = true
  try {
    const mergedPdf = await PDFDocument.create()

    for (const item of files.value) {
      if (item.missing) continue
      
      try {
        const normalizedPath = item.path.replace(/\\/g, '/')
        const response = await fetch(`local-resource:///${normalizedPath}`)
        const arrayBuffer = await response.arrayBuffer()
        const pdfDoc = await PDFDocument.load(arrayBuffer)
        
        const copiedPages = await mergedPdf.copyPages(pdfDoc, pdfDoc.getPageIndices())
        copiedPages.forEach(page => mergedPdf.addPage(page))
      } catch (err) {
        console.error(`Failed to merge PDF: ${item.path}`, err)
        continue
      }
    }

    const pdfBytes = await mergedPdf.save()
    const blob = new Blob([pdfBytes], { type: 'application/pdf' })
    
    // @ts-ignore
    const result = await window.electron.saveFile(blob, 'merged.pdf', 'pdf')

    if (result.success && result.filePath) {
      const normalized = result.filePath.replace(/\\/g, '/').toLowerCase()
      const storageSegment = STORAGE_DIR.replace(/\\/g, '/').toLowerCase()

      let finalPath = result.filePath
      
      if (!normalized.includes(storageSegment)) {
        // @ts-ignore
        const copied = await window.electron.copyFileToDir({
          sourcePath: result.filePath,
          targetDir: STORAGE_DIR
        })
        if (copied?.success && copied.filePath) {
          finalPath = copied.filePath
        }
      }
      
      // 生成预览
      previewUrl.value = `local-resource:///${finalPath.replace(/\\/g, '/')}`
      
      emit('generated', finalPath)
      alert('合并成功！')
    } else if (result.error !== 'Canceled') {
      alert(`保存失败: ${result.error}`)
    }
  } catch (err) {
    console.error(err)
    alert('合并 PDF 失败')
  } finally {
    isGenerating.value = false
  }
}

const onRemove = async (path: string) => {
  files.value = files.value.filter(f => f.path !== path)
  saveFiles()
}

const clearFiles = async () => {
  if (files.value.length === 0) return

  files.value = []
  previewUrl.value = ''
  saveFiles()
}

// 拖拽重排
const draggingIndex = ref<number | null>(null)
const insertPosition = ref<{ index: number; side: 'left' | 'right' } | null>(null)

const onDragStartThumb = (e: DragEvent, idx: number) => {
  draggingIndex.value = idx
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(idx))
  }
}

const onDragOverThumb = (e: DragEvent, idx: number) => {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  if (draggingIndex.value == null) return
  
  const target = e.currentTarget as HTMLElement
  const rect = target.getBoundingClientRect()
  const mouseX = e.clientX
  const centerX = rect.left + rect.width / 2
  let side: 'left' | 'right' = mouseX < centerX ? 'left' : 'right'
  
  let insertIdx = idx + (side === 'right' ? 1 : 0)
  if (draggingIndex.value === insertIdx || draggingIndex.value === insertIdx - 1) {
    insertPosition.value = null
    return
  }
  insertPosition.value = {
    index: idx,
    side
  }
}

const onDragLeaveThumb = () => {
  // insertPosition.value = null
}

const onDropThumb = (e: DragEvent, idx: number) => {
  e.preventDefault()
  const from = draggingIndex.value
  if (from == null || !insertPosition.value) return
  
  const { index: targetIdx, side } = insertPosition.value
  
  let insertIdx = targetIdx
  if (side === 'right') insertIdx++
  
  if (from === insertIdx || from === insertIdx - 1) {
    draggingIndex.value = null
    insertPosition.value = null
    return
  }
  
  const item = files.value[from]
  const copy = files.value.slice()
  copy.splice(from, 1)
  if (from < insertIdx) insertIdx--
  copy.splice(insertIdx, 0, item)
  
  files.value = copy
  saveFiles()
  draggingIndex.value = null
  insertPosition.value = null
}

const onDragEndThumb = () => {
  draggingIndex.value = null
  insertPosition.value = null
}
</script>

<template>
  <div class="merge-pdf">
    <div class="merge-container">
      <!-- 左侧：PDF列表 -->
      <div class="control-panel">
        <div class="section">
          <h3 class="section-title">选择要合并的PDF</h3>
          <div class="action-bars">
            <label class="btn btn-primary full-width">
              <input type="file" accept=".pdf,application/pdf" multiple hidden @input="onInput" />
              选择 PDF 文件
            </label>
            <button v-if="files.length > 0" class="btn btn-clear full-width" @click="clearFiles">
              清空所有文件
            </button>
          </div>
          
          <div class="drop-zone" @dragover.prevent @drop="onDrop">
            <div class="drop-icon">📥</div>
            <div class="drop-text">拖拽 PDF 文件到这里</div>
            <div class="drop-hint">或从右侧列表拖入</div>
          </div>
        </div>

        <div v-if="files.length > 0" class="section">
          <h3 class="section-title">已选择的PDF（{{ files.length }}个）</h3>
          <div class="file-grid">
            <div
              v-for="(file, idx) in files"
              :key="file.path"
              class="file-item"
              :class="{ 
                dragging: draggingIndex === idx,
                'insert-left': insertPosition?.index === idx && insertPosition?.side === 'left',
                'insert-right': insertPosition?.index === idx && insertPosition?.side === 'right'
              }"
              draggable="true"
              @dragstart="onDragStartThumb($event, idx)"
              @dragover="onDragOverThumb($event, idx)"
              @dragleave="onDragLeaveThumb"
              @drop="onDropThumb($event, idx)"
              @dragend="onDragEndThumb"
            >
              <div class="thumb-container">
                <img v-if="file.thumbnailUrl" :src="file.thumbnailUrl" class="thumb" alt="PDF预览" />
                <div v-else class="thumb-placeholder">
                  <div class="placeholder-icon">📄</div>
                </div>
                <button class="remove-btn" @click="onRemove(file.path)" title="移除">
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z"/>
                  </svg>
                </button>
              </div>
              <div class="file-name" :title="file.name">{{ file.name }}</div>
              <div class="file-meta">{{ file.pageCount }} 页</div>
            </div>
          </div>
        </div>

        <div v-if="files.length >= 2" class="section">
          <button class="btn btn-primary btn-large full-width" :disabled="isGenerating" @click="onMerge">
            {{ isGenerating ? '合并中...' : '合并 PDF' }}
          </button>
        </div>
      </div>

      <!-- 右侧：预览区 -->
      <div class="preview-panel">
        <div v-if="previewUrl" class="pdf-preview">
          <iframe 
            :src="previewUrl" 
            class="pdf-iframe"
            title="PDF Preview"
          ></iframe>
        </div>
        <div v-else class="preview-placeholder">
          <div class="placeholder-icon">📄</div>
          <div class="placeholder-text">合并后的PDF将在这里预览</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.merge-pdf {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
  overflow: hidden;
}

.merge-container {
  display: flex;
  flex: 1;
  overflow: hidden;
}

.control-panel {
  width: 360px;
  padding: 16px;
  background: var(--vscode-sideBar-background);
  border-right: 1px solid var(--vscode-panel-border);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.section-title {
  font-size: 14px;
  font-weight: 600;
  margin: 0;
  color: var(--vscode-foreground);
}

.btn {
  padding: 8px 16px;
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-panel-border);
  color: var(--vscode-button-secondaryForeground);
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
  transition: background 0.2s;
  text-align: center;
}

.btn:hover:not(:disabled) {
  background: var(--vscode-button-secondaryHoverBackground);
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}

.btn-primary:hover:not(:disabled) {
  background: var(--vscode-button-hoverBackground);
}

.btn-clear {
  background: var(--vscode-statusBarItem-errorBackground, #c72e2e);
  color: white;
  border: none;
}

.btn-clear:hover {
  filter: brightness(1.2);
}

.full-width {
  width: 100%;
}

.action-bars {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.btn-large {
  padding: 12px 20px;
  font-size: 14px;
  font-weight: 600;
}

.drop-zone {
  padding: 30px 20px;
  border: 2px dashed var(--vscode-panel-border);
  border-radius: 6px;
  text-align: center;
  background: var(--vscode-input-background);
  transition: all 0.2s;
}

.drop-zone:hover {
  border-color: var(--vscode-focusBorder);
  background: var(--vscode-list-hoverBackground);
}

.drop-icon {
  font-size: 36px;
  margin-bottom: 8px;
}

.drop-text {
  font-size: 13px;
  margin-bottom: 4px;
}

.drop-hint {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}

.file-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  max-height: 500px;
  overflow-y: auto;
}

.file-item {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  cursor: move;
  transition: transform 0.2s;
  width: 100%;
  min-width: 0;
}

.file-item.dragging {
  opacity: 0.4;
}

.file-item.insert-left::before,
.file-item.insert-right::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--vscode-focusBorder);
  z-index: 10;
}

.file-item.insert-left::before {
  left: -7px;
}

.file-item.insert-right::after {
  right: -7px;
}

.thumb-container {
  position: relative;
  width: 100%;
  padding-top: 141%; /* A4 aspect ratio */
  background: var(--vscode-input-background);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 4px;
  overflow: hidden;
}

.thumb,
.thumb-placeholder {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.thumb-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--vscode-input-background);
}

.placeholder-icon {
  font-size: 32px;
  opacity: 0.5;
}

.remove-btn {
  position: absolute;
  top: 4px;
  right: 4px;
  background: rgba(0, 0, 0, 0.6);
  border: none;
  color: white;
  padding: 4px;
  border-radius: 3px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.2s;
}

.file-item:hover .remove-btn {
  opacity: 1;
}

.remove-btn:hover {
  background: var(--vscode-errorForeground);
}

.file-name {
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.file-meta {
  font-size: 11px;
  color: var(--vscode-descriptionForeground);
}

.preview-panel {
  flex: 1;
  display: flex;
  background: #525659;
  overflow: hidden;
}

.pdf-preview {
  width: 100%;
  height: 100%;
  display: flex;
}

.pdf-iframe {
  width: 100%;
  height: 100%;
  border: none;
  background: white;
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
