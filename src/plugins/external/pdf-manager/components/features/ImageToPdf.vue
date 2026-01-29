<script setup lang="ts">
import { ref, onUnmounted } from 'vue'

const STORAGE_DIR = 'src/plugins/external/pdf-manager/files'
const THUMBNAILS_DIR = 'src/plugins/external/pdf-manager/thumbnails'
import { PDFDocument } from 'pdf-lib'

const emit = defineEmits<{
  (e: 'generated', filePath: string): void
}>()

const files = ref<{ 
  name: string; 
  path: string; 
  file?: File; 
  url?: string; 
  thumbPath?: string;
  thumbRelativePath?: string;
  missing?: boolean 
}[]>([])
const isGenerating = ref(false)

const STORAGE_KEY = 'pdf_manager_image_to_pdf_files'

// 保存到本地存储
const saveFiles = () => {
  const data = files.value.map(f => ({
    name: f.name,
    path: f.path,
    thumbPath: f.thumbPath,
    thumbRelativePath: f.thumbRelativePath
  }))
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

// 恢复保存的图片
const restoreFiles = async () => {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (!saved) return
  
  try {
    const list = JSON.parse(saved)
    const restored: typeof files.value = []
    
    for (const item of list) {
      // @ts-ignore
      const exists = await window.electron.fileExists(item.path)
      let url = ''
      let missing = false
      if (exists) {
        // 统一使用 forward slashes 并确保 3 个斜杠以兼容各种环境
        url = `local-resource:///${item.path.replace(/\\/g, '/')}`
        missing = false
      } else {
        missing = true
        // 原图丢了，尝试用缩略图辅助显示
        if (item.thumbPath) {
          // @ts-ignore
          const thumbExists = await window.electron.fileExists(item.thumbPath)
          if (thumbExists) {
            url = `local-resource:///${item.thumbPath.replace(/\\/g, '/')}`
          }
        }
      }
      restored.push({
        ...item,
        url,
        missing
      })
    }
    files.value = restored
  } catch (err) {
    console.error('Failed to restore files:', err)
  }
}

restoreFiles()

const addFiles = async (fileList: FileList | null) => {
  if (!fileList) return
  let changed = false
  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i]
    if (!file.type.startsWith('image/')) continue
    // @ts-ignore
    const path = window.electron?.getPathForFile ? window.electron.getPathForFile(file) : (file as any).path
    if (path && !files.value.find(f => f.path === path)) {
      // 生成缩略图并保存到专门文件夹
      // @ts-ignore
      const thumbRes = await window.electron.saveThumbnail({
        sourcePath: path,
        targetDir: THUMBNAILS_DIR
      })

      const url = URL.createObjectURL(file)
      files.value.push({ 
        name: file.name, 
        path, 
        file, 
        url, 
        thumbPath: thumbRes?.success ? thumbRes.thumbPath : undefined,
        thumbRelativePath: thumbRes?.success ? thumbRes.relativePath : undefined,
        missing: false 
      })
      changed = true
    }
  }
  if (changed) saveFiles()
}

const onInput = (e: Event) => {
  const target = e.target as HTMLInputElement
  addFiles(target.files)
  target.value = ''
}

const onDrop = (e: DragEvent) => {
  e.preventDefault()
  addFiles(e.dataTransfer?.files ?? null)
}

const onGenerate = async () => {
  if (!files.value.length || isGenerating.value) return
  
  isGenerating.value = true
  try {
    const pdfDoc = await PDFDocument.create()

    for (const item of files.value) {
      if (item.missing) continue
      
      let uint8Array: Uint8Array
      if (item.file) {
        const arrayBuffer = await item.file.arrayBuffer()
        uint8Array = new Uint8Array(arrayBuffer)
      } else {
        // 如果是恢复的图片且没有 File 对象，则直接抓取 local-resource
        try {
          const res = await fetch(`local-resource:///${item.path.replace(/\\/g, '/')}`)
          const arrayBuffer = await res.arrayBuffer()
          uint8Array = new Uint8Array(arrayBuffer)
        } catch (err) {
          console.error(`Failed to load image from path: ${item.path}`, err)
          continue
        }
      }
      
      let image
      const ext = item.name.split('.').pop()?.toLowerCase()
      
      if (ext === 'png') {
        image = await pdfDoc.embedPng(uint8Array)
      } else if (ext === 'jpg' || ext === 'jpeg') {
        image = await pdfDoc.embedJpg(uint8Array)
      } else {
        console.warn(`不支持的图片格式: ${ext}`)
        continue
      }

      const page = pdfDoc.addPage([image.width, image.height])
      page.drawImage(image, {
        x: 0,
        y: 0,
        width: image.width,
        height: image.height,
      })
    }

    const pdfBytes = await pdfDoc.save()
    const blob = new Blob([pdfBytes], { type: 'application/pdf' })
    
    // 使用通用文件保存接口
    // 让用户在保存对话框自定义文件名，默认留空
    // @ts-ignore
    const result = await window.electron.saveFile(blob, '', 'pdf')

    if (result.success && result.filePath) {
      const normalized = result.filePath.replace(/\\/g, '/').toLowerCase()
      const storageSegment = STORAGE_DIR.replace(/\\/g, '/').toLowerCase()

      let finalPath = result.filePath
      let preferredName = ''
      if (!normalized.includes(storageSegment)) {
        // 检查目标目录下是否有重名
        // @ts-ignore
        const listResult = await window.electron.listFiles(STORAGE_DIR, ['.pdf'])
        const baseName = result.filePath.split(/[\\/]/).pop() || 'output.pdf'
        let name = baseName.replace(/\.pdf$/i, '')
        let ext = '.pdf'
        let exists = false
        if (listResult?.success && Array.isArray(listResult.files)) {
          exists = listResult.files.some(f => f.name.toLowerCase() === baseName.toLowerCase())
        }
        if (exists) {
          const now = new Date()
          const pad = (n: number) => n.toString().padStart(2, '0')
          const ymdhms = `${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
          preferredName = `${name}_${ymdhms}_${now.getTime()}${ext}`
        } else {
          preferredName = baseName
        }
        // @ts-ignore
        const copied = await window.electron.copyFileToDir({
          sourcePath: result.filePath,
          targetDir: STORAGE_DIR,
          preferredName
        })
        if (copied?.success && copied.filePath) {
          finalPath = copied.filePath
        }
      }
      emit('generated', finalPath)
      // 不自动清空图片，保留在界面上，用户可手动清空
    } else if (result.error !== 'Canceled') {
      alert(`保存失败: ${result.error}`)
    }
  } catch (err) {
    console.error(err)
    alert('生成 PDF 失败')
  } finally {
    isGenerating.value = false
  }
}

const onRemove = async (path: string) => {
  const item = files.value.find(f => f.path === path)
  if (item) {
    if (item.url && item.url.startsWith('blob:')) {
      URL.revokeObjectURL(item.url)
    }
    // 删除缩略图文件
    if (item.thumbRelativePath) {
      // @ts-ignore
      await window.electron.deleteFile(item.thumbRelativePath)
    }
  }
  files.value = files.value.filter(f => f.path !== path)
  saveFiles()
}

const clearImages = async () => {
  if (files.value.length === 0) return

  // 1. 备份并立即清空界面，提升响应速度
  const itemsToClear = [...files.value]
  files.value = []
  saveFiles()

  // 2. 清理资源
  const thumbPathsToDelete: string[] = []
  
  for (const it of itemsToClear) {
    // 释放 Blob URL
    if (it.url && it.url.startsWith('blob:')) {
      URL.revokeObjectURL(it.url)
    }
    // 收集缩略图路径
    if (it.thumbRelativePath) {
      thumbPathsToDelete.push(it.thumbRelativePath)
    }
  }

  // 3. 延迟批量异步删除物理文件
  // 在 Windows 上，即使 <img> 标签被移除，Chromium 可能仍持有文件句柄一小段时间
  // 延迟删除可以有效避免“文件正被占用”导致的闪退或错误
  if (thumbPathsToDelete.length > 0) {
    setTimeout(() => {
      try {
        // @ts-ignore
        window.electron.deleteFile(thumbPathsToDelete)
      } catch (e) {
        console.error('Failed to batch delete thumbnails:', e)
      }
    }, 500) // 延迟 0.5s 确保句柄释放
  }
}

// 拖拽重排状态与处理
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
  // 根据鼠标在缩略图上的位置判断插入到左边还是右边
  const target = e.currentTarget as HTMLElement
  const rect = target.getBoundingClientRect()
  const mouseX = e.clientX
  const centerX = rect.left + rect.width / 2
  let side: 'left' | 'right' = mouseX < centerX ? 'left' : 'right'
  // 计算插入索引
  let insertIdx = idx + (side === 'right' ? 1 : 0)
  // 如果拖到自己的原始位置，不显示插入线
  if (draggingIndex.value === insertIdx || draggingIndex.value === insertIdx - 1) {
    insertPosition.value = null
    return
  }
  insertPosition.value = {
    index: idx,
    side
  }
}

const onDragLeaveThumb = (e: DragEvent, idx: number) => {
  e.preventDefault()
  if (insertPosition.value?.index === idx) insertPosition.value = null
}

const onDropThumb = (e: DragEvent, idx: number) => {
  e.preventDefault()
  const from = draggingIndex.value
  if (from == null || !insertPosition.value) return
  
  const { index: targetIdx, side } = insertPosition.value
  
  // 计算实际插入位置
  let insertIdx = targetIdx
  if (side === 'right') insertIdx++
  
  // 如果拖到自己的位置，不做任何操作
  if (from === insertIdx || from === insertIdx - 1) {
    draggingIndex.value = null
    insertPosition.value = null
    return
  }
  
  const item = files.value[from]
  const copy = files.value.slice()
  // 移除源位置
  copy.splice(from, 1)
  // 如果源在目标前面，移除后目标索引需要减1
  if (from < insertIdx) insertIdx--
  // 插入到新位置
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

// 右键菜单状态
const menuVisible = ref(false)
const menuX = ref(0)
const menuY = ref(0)
const menuTarget = ref<string | null>(null)

const onThumbContextMenu = (e: MouseEvent, path: string) => {
  e.preventDefault()
  menuX.value = e.clientX
  menuY.value = e.clientY
  menuTarget.value = path
  menuVisible.value = true
}

const hideContextMenu = () => {
  menuVisible.value = false
  menuTarget.value = null
}

const openInSystemViewer = async () => {
  if (!menuTarget.value) return
  // @ts-ignore
  const res = await window.electron.openPath(menuTarget.value)
  if (res && res.success === false) {
    alert('无法用系统查看器打开: ' + (res.error || '未知错误'))
  }
  hideContextMenu()
}

window.addEventListener('click', hideContextMenu)
onUnmounted(() => {
  window.removeEventListener('click', hideContextMenu)
})

onUnmounted(() => {
  files.value.forEach((it) => {
    if (it.url && it.url.startsWith('blob:')) {
      URL.revokeObjectURL(it.url)
    }
  })
})
</script>

<template>
  <div class="feature-wrap" @dragover.prevent @drop="onDrop">
    <div class="inputs">
      <label class="btn">选择图片
        <input type="file" accept="image/*" multiple @change="onInput" />
      </label>
      <!-- 移除 outputName 输入框 -->
      <button class="btn primary" :disabled="!files.length || isGenerating" @click="onGenerate">
        {{ isGenerating ? '生成中...' : '生成 PDF' }}
      </button>
      <button class="btn" :disabled="!files.length || isGenerating" @click="clearImages">清空图片</button>
    </div>
    <div class="list" v-if="files.length">
      <div class="grid">
        <div v-for="(f, idx) in files" :key="f.path" class="thumb"
           :draggable="true"
           :class="{ 
             'insert-left': insertPosition?.index === idx && insertPosition?.side === 'left',
             'insert-right': insertPosition?.index === idx && insertPosition?.side === 'right',
             'dragging': draggingIndex === idx 
           }"
           @dragstart="(e) => onDragStartThumb(e, idx)"
           @dragover="(e) => onDragOverThumb(e, idx)"
           @dragleave="(e) => onDragLeaveThumb(e, idx)"
           @drop="(e) => onDropThumb(e, idx)"
           @dragend="onDragEndThumb"
        >
          <div class="index">{{ idx + 1 }}</div>
          <div v-if="!f.url" class="missing-placeholder">×</div>
          <img v-else :src="f.url" :alt="f.name" @contextmenu.prevent="onThumbContextMenu($event, f.path)" />
          <div class="meta">
            <div class="name" :title="f.path">
              <span v-if="f.missing" class="lose-label">【已丢失】</span>
              {{ f.name }}
            </div>
            <button class="link" @click="onRemove(f.path)">移除</button>
          </div>
        </div>
      </div>
    </div>
    <div v-else class="placeholder">拖拽或选择图片，点击生成 PDF</div>
  </div>
  <div v-if="menuVisible" class="ctx-menu" :style="{ left: menuX + 'px', top: menuY + 'px' }">
    <div class="ctx-item" @click="openInSystemViewer">在系统查看器中打开</div>
  </div>
</template>

<style scoped>
.feature-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px;
  color: var(--vscode-foreground);
}
.inputs {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.btn {
  position: relative;
  overflow: hidden;
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-panel-border);
  color: var(--vscode-foreground);
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
}
.btn input[type="file"] {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.btn.primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border-color: var(--vscode-focusBorder);
}
.btn.primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.text {
  min-width: 200px;
  padding: 6px 8px;
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  background: var(--vscode-input-background);
  color: var(--vscode-foreground);
}
.list {
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  padding: 8px;
  background: var(--vscode-sideBar-background);
  max-height: 260px;
  overflow: auto;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 8px;
}
.thumb {
  background: rgba(0,0,0,0.04);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
}
.thumb img {
  width: 100%;
  height: 88px;
  object-fit: cover;
  border-radius: 4px;
  background: #eee;
}
.missing-placeholder {
  width: 100%;
  height: 88px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 0, 0, 0.05);
  border: 1px dashed #f44;
  border-radius: 4px;
  color: #f44;
  font-size: 40px;
}
.lose-label {
  color: #f44;
  font-weight: bold;
}
.thumb.dragging {
  opacity: 0.5;
}
.thumb.insert-left::before,
.thumb.insert-right::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--vscode-focusBorder, #007acc);
  z-index: 10;
  border-radius: 2px;
}
.thumb.insert-left::before {
  left: -2px;
}
.thumb.insert-right::after {
  right: -2px;
}
.thumb .meta {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.thumb .name {
  flex: 1;
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 8px;
}
.index {
  position: absolute;
  margin-top: -6px;
  margin-left: -6px;
  background: var(--vscode-badge-background);
  color: var(--vscode-badge-foreground);
  border-radius: 999px;
  padding: 2px 6px;
  font-size: 11px;
  font-weight: 600;
}
.thumb { position: relative; }
.link {
  background: none;
  border: none;
  color: var(--vscode-textLink-foreground);
  cursor: pointer;
}
.ctx-menu {
  position: fixed;
  z-index: 2000;
  background: var(--vscode-editor-background);
  border: 1px solid var(--vscode-panel-border);
  box-shadow: 0 6px 18px rgba(0,0,0,0.2);
  border-radius: 6px;
  overflow: hidden;
}
.ctx-item {
  padding: 8px 12px;
  cursor: pointer;
  color: var(--vscode-foreground);
  white-space: nowrap;
}
.ctx-item:hover { background: var(--vscode-list-hoverBackground); }
.placeholder {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--vscode-descriptionForeground);
  border: 1px dashed var(--vscode-panel-border);
  border-radius: 6px;
  padding: 20px;
}
</style>
