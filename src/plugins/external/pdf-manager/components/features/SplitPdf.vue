<script setup lang="ts">
import { ref, computed } from 'vue'
import { PDFDocument } from 'pdf-lib'

const STORAGE_DIR = 'src/plugins/external/pdf-manager/files'

const emit = defineEmits<{
  (e: 'generated', filePath: string): void
}>()

const selectedFile = ref<{ path: string; name: string } | null>(null)
const pageCount = ref(0)
const selectedPages = ref<number[]>([])
const splitMode = ref<'pages' | 'range'>('pages') // pages: 选择页面, range: 页面范围
const rangeStart = ref(1)
const rangeEnd = ref(1)
const isProcessing = ref(false)
const previewUrl = ref('')
const isPreviewDragOver = ref(false)

// 加载PDF文件
const loadPdf = async (path: string) => {
  try {
    // 使用fetch读取文件内容
    const normalizedPath = path.replace(/\\/g, '/')
    const previewUrl_temp = `local-resource:///${normalizedPath}`
    const response = await fetch(previewUrl_temp)
    const arrayBuffer = await response.arrayBuffer()
    
    const pdfDoc = await PDFDocument.load(arrayBuffer)
    const count = pdfDoc.getPageCount()
    
    pageCount.value = count
    selectedFile.value = {
      path,
      name: path.split(/[\/\\]/).pop() || 'unknown.pdf'
    }
    
    // 重置状态
    rangeStart.value = 1
    rangeEnd.value = count
    selectedPages.value = []
    
    // 生成预览URL
    previewUrl.value = previewUrl_temp
  } catch (err) {
    console.error('Failed to load PDF:', err)
    alert('加载PDF文件失败')
  }
}

// 选择PDF文件
const selectPdf = async () => {
  try {
    // @ts-ignore
    const paths = await window.electron.selectPdfFiles()
    if (paths && paths.length > 0) {
      await loadPdf(paths[0])
    }
  } catch (err) {
    console.error('Failed to select PDF:', err)
    alert('选择PDF文件失败')
  }
}

const handleDrop = async (e: DragEvent) => {
  const files = e.dataTransfer?.files
  if (files && files.length > 0) {
    const file = files[0]
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
       // @ts-ignore
       const path = file.path
       if (path) await loadPdf(path)
    }
  } else {
      const path = e.dataTransfer?.getData('text/plain')
      if (path && path.toLowerCase().endsWith('.pdf')) {
          await loadPdf(path)
      }
  }
  isPreviewDragOver.value = false
}

const handleDragOver = (e: DragEvent) => {
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'copy'
  }
  isPreviewDragOver.value = true
}

const handleDragEnter = (e: DragEvent) => {
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'copy'
  }
  isPreviewDragOver.value = true
}

const handleDragLeave = () => {
  isPreviewDragOver.value = false
}

// 移除当前选择的文件
const clearSelection = () => {
  selectedFile.value = null
  pageCount.value = 0
  selectedPages.value = []
  previewUrl.value = ''
  rangeStart.value = 1
  rangeEnd.value = 1
}

// 切换页面选择
const togglePage = (pageNum: number) => {
  const idx = selectedPages.value.indexOf(pageNum)
  if (idx >= 0) {
    selectedPages.value.splice(idx, 1)
  } else {
    selectedPages.value.push(pageNum)
  }
  selectedPages.value.sort((a, b) => a - b)
}

// 全选/取消全选
const toggleSelectAll = () => {
  if (selectedPages.value.length === pageCount.value) {
    selectedPages.value = []
  } else {
    selectedPages.value = Array.from({ length: pageCount.value }, (_, i) => i + 1)
  }
}

// 快速选择奇数页
const selectOddPages = () => {
  selectedPages.value = Array.from({ length: pageCount.value }, (_, i) => i + 1).filter(n => n % 2 === 1)
}

// 快速选择偶数页
const selectEvenPages = () => {
  selectedPages.value = Array.from({ length: pageCount.value }, (_, i) => i + 1).filter(n => n % 2 === 0)
}

// 执行拆分
const doSplit = async () => {
  if (!selectedFile.value || isProcessing.value) return
  
  let pagesToExtract: number[] = []
  
  if (splitMode.value === 'range') {
    // 范围模式
    const start = Math.max(1, Math.min(rangeStart.value, pageCount.value))
    const end = Math.max(start, Math.min(rangeEnd.value, pageCount.value))
    pagesToExtract = Array.from({ length: end - start + 1 }, (_, i) => start + i)
  } else {
    // 页面选择模式
    if (selectedPages.value.length === 0) {
      alert('请选择要提取的页面')
      return
    }
    pagesToExtract = [...selectedPages.value]
  }
  
  if (pagesToExtract.length === 0) {
    alert('没有选择任何页面')
    return
  }
  
  isProcessing.value = true
  
  try {
    // 使用fetch读取文件
    const normalizedPath = selectedFile.value.path.replace(/\\/g, '/')
    const response = await fetch(`local-resource:///${normalizedPath}`)
    const arrayBuffer = await response.arrayBuffer()
    
    const srcPdf = await PDFDocument.load(arrayBuffer)
    const destPdf = await PDFDocument.create()
    
    // 复制选中的页面
    const copiedPages = await destPdf.copyPages(
      srcPdf, 
      pagesToExtract.map(p => p - 1) // 转换为0-based索引
    )
    
    copiedPages.forEach(page => {
      destPdf.addPage(page)
    })
    
    const pdfBytes = await destPdf.save()
    
    // 生成文件名
    const baseName = selectedFile.value.name.replace(/\.pdf$/i, '')
    const suffix = splitMode.value === 'range' 
      ? `_p${rangeStart.value}-${rangeEnd.value}` 
      : `_selected_${pagesToExtract.length}p`
    const outputName = `${baseName}${suffix}.pdf`
    
    // 保存文件，使用IPC调用
    // @ts-ignore
    const result = await window.electron.saveFile(new Blob([pdfBytes]), outputName, 'pdf')
    
    if (result.success && result.filePath) {
      const normalized = result.filePath.replace(/\\/g, '/').toLowerCase()
      const storageSegment = STORAGE_DIR.replace(/\\/g, '/').toLowerCase()

      let finalPath = result.filePath
      
      // 如果不在存储目录，复制到存储目录
      if (!normalized.includes(storageSegment)) {
        // @ts-ignore
        const copyResult = await window.electron.copyFileToDir({
          sourcePath: result.filePath,
          targetDir: STORAGE_DIR
        })
        if (copyResult?.success && copyResult.filePath) {
          finalPath = copyResult.filePath
        }
      }
      
      alert(`拆分成功！已保存 ${pagesToExtract.length} 页`)
      emit('generated', finalPath)
      
      // 重置状态
      selectedFile.value = null
      pageCount.value = 0
      selectedPages.value = []
      previewUrl.value = ''
    } else if (result?.error && result.error !== 'Canceled') {
      alert(`保存失败: ${result.error}`)
    }
  } catch (err) {
    console.error('Split PDF failed:', err)
    alert('拆分PDF失败')
  } finally {
    isProcessing.value = false
  }
}

const canSplit = computed(() => {
  if (!selectedFile.value || isProcessing.value) return false
  if (splitMode.value === 'range') {
    return rangeStart.value >= 1 && rangeEnd.value <= pageCount.value && rangeStart.value <= rangeEnd.value
  } else {
    return selectedPages.value.length > 0
  }
})
</script>

<template>
  <div class="split-pdf" @dragover.prevent @drop.prevent="handleDrop">
    <div class="split-container">
      <!-- 左侧：操作区 -->
      <div class="control-panel">
        <div class="section">
          <h3 class="section-title">选择PDF文件</h3>
          <div class="action-bars">
            <button class="btn btn-primary full-width" @click="selectPdf">
              {{ selectedFile ? '重新选择' : '选择 PDF' }}
            </button>
            <button v-if="selectedFile" class="btn btn-clear full-width" @click="clearSelection">
              清除当前选择
            </button>
          </div>
          <div v-if="selectedFile" class="file-info">
            <div class="file-name" :title="selectedFile.name">{{ selectedFile.name }}</div>
            <div class="file-meta">总页数: {{ pageCount }}</div>
          </div>
        </div>

        <template v-if="selectedFile">
          <!-- 拆分模式选择 -->
          <div class="section">
            <h3 class="section-title">拆分模式</h3>
            <div class="mode-tabs">
              <button 
                class="mode-tab" 
                :class="{ active: splitMode === 'pages' }"
                @click="splitMode = 'pages'"
              >
                选择页面
              </button>
              <button 
                class="mode-tab" 
                :class="{ active: splitMode === 'range' }"
                @click="splitMode = 'range'"
              >
                页面范围
              </button>
            </div>
          </div>

          <!-- 页面选择模式 -->
          <div v-if="splitMode === 'pages'" class="section">
            <h3 class="section-title">选择要提取的页面</h3>
            
            <div class="quick-actions">
              <button class="btn-small" @click="toggleSelectAll">
                {{ selectedPages.length === pageCount ? '取消全选' : '全选' }}
              </button>
              <button class="btn-small" @click="selectOddPages">奇数页</button>
              <button class="btn-small" @click="selectEvenPages">偶数页</button>
            </div>

            <div class="selected-info">
              已选择: {{ selectedPages.length }} / {{ pageCount }} 页
            </div>

            <div class="page-grid">
              <button
                v-for="page in pageCount"
                :key="page"
                class="page-btn"
                :class="{ selected: selectedPages.includes(page) }"
                @click="togglePage(page)"
              >
                {{ page }}
              </button>
            </div>
          </div>

          <!-- 范围模式 -->
          <div v-if="splitMode === 'range'" class="section">
            <h3 class="section-title">设置页面范围</h3>
            
            <div class="range-inputs">
              <div class="range-field">
                <label>起始页</label>
                <input 
                  type="number" 
                  v-model.number="rangeStart" 
                  :min="1" 
                  :max="pageCount"
                  class="input-number"
                />
              </div>
              <div class="range-separator">-</div>
              <div class="range-field">
                <label>结束页</label>
                <input 
                  type="number" 
                  v-model.number="rangeEnd" 
                  :min="rangeStart" 
                  :max="pageCount"
                  class="input-number"
                />
              </div>
            </div>

            <div class="range-info">
              将提取第 {{ rangeStart }} 页到第 {{ rangeEnd }} 页，共 {{ Math.max(0, rangeEnd - rangeStart + 1) }} 页
            </div>
          </div>

          <!-- 执行按钮 -->
          <div class="section">
            <button 
              class="btn btn-primary btn-large" 
              :disabled="!canSplit"
              @click="doSplit"
            >
              {{ isProcessing ? '处理中...' : '拆分并保存' }}
            </button>
          </div>
        </template>
      </div>

      <!-- 右侧：预览区 -->
      <div class="preview-panel" @dragenter.prevent="handleDragEnter" @dragover.prevent="handleDragOver" @dragleave.prevent="handleDragLeave" @drop.prevent="handleDrop">
        <div v-if="previewUrl" class="pdf-preview">
          <iframe 
            :src="previewUrl" 
            class="pdf-iframe"
            :class="{ 'is-dragging': isPreviewDragOver }"
            title="PDF Preview"
          ></iframe>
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
  </div>
</template>

<style scoped>
.split-pdf {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
  overflow: hidden;
}

.split-container {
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

.btn-small {
  padding: 4px 10px;
  font-size: 12px;
}

.file-info {
  padding: 10px;
  background: var(--vscode-input-background);
  border: 1px solid var(--vscode-input-border);
  border-radius: 4px;
}

.file-name {
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.file-meta {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}

.mode-tabs {
  display: flex;
  gap: 4px;
}

.mode-tab {
  flex: 1;
  padding: 8px 12px;
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-panel-border);
  color: var(--vscode-foreground);
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.2s;
}

.mode-tab:hover {
  background: var(--vscode-button-secondaryHoverBackground);
}

.mode-tab.active {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border-color: var(--vscode-focusBorder);
}

.quick-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.selected-info {
  padding: 8px;
  background: var(--vscode-textBlockQuote-background);
  border-left: 3px solid var(--vscode-textLink-foreground);
  font-size: 12px;
  border-radius: 2px;
}

.page-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(45px, 1fr));
  gap: 6px;
  max-height: 300px;
  overflow-y: auto;
  padding: 4px;
  background: var(--vscode-input-background);
  border: 1px solid var(--vscode-input-border);
  border-radius: 4px;
}

.page-btn {
  padding: 8px;
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-panel-border);
  color: var(--vscode-foreground);
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.2s;
  min-height: 36px;
}

.page-btn:hover {
  background: var(--vscode-list-hoverBackground);
  transform: scale(1.05);
}

.page-btn.selected {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border-color: var(--vscode-focusBorder);
  font-weight: 600;
}

.range-inputs {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.range-field {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.range-field label {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}

.input-number {
  padding: 6px 8px;
  background: var(--vscode-input-background);
  border: 1px solid var(--vscode-input-border);
  color: var(--vscode-input-foreground);
  border-radius: 4px;
  font-size: 13px;
  width: 100%;
}

.input-number:focus {
  outline: none;
  border-color: var(--vscode-focusBorder);
}

.range-separator {
  padding-bottom: 6px;
  font-size: 16px;
  font-weight: bold;
}

.range-info {
  padding: 8px;
  background: var(--vscode-textBlockQuote-background);
  border-left: 3px solid var(--vscode-textLink-foreground);
  font-size: 12px;
  border-radius: 2px;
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
  position: relative;
}

.pdf-iframe {
  width: 100%;
  height: 100%;
  border: none;
  background: white;
}

.pdf-iframe.is-dragging {
  pointer-events: none;
}

.drop-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: auto;
  opacity: 0;
  background: rgba(0, 0, 0, 0.15);
  transition: opacity 0.15s ease;
}

.drop-overlay.active {
  opacity: 1;
  background: rgba(0, 0, 0, 0.35);
}

.drop-text {
  padding: 10px 16px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
}

.preview-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.5);
}

.placeholder-icon {
  font-size: 64px;
  margin-bottom: 16px;
}

.placeholder-text {
  font-size: 14px;
}
</style>
