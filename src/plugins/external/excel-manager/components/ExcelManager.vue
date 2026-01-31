<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import * as XLSX from 'xlsx'
import SaveErrorDialog from './SaveErrorDialog.vue'
import SaveSuccessToast from './SaveSuccessToast.vue'
import {
  DEFAULT_COLS,
  DEFAULT_ROWS,
  computeAllFormulas,
  getColumnLetter,
  getMaxColsInData,
} from '../scripts/excelCalc'

interface SheetData {
  name: string
  data: any[][]
}

const fileInput = ref<HTMLInputElement | null>(null)
const workbook = ref<XLSX.WorkBook | null>(null)
const currentSheetIndex = ref(0)
const fileName = ref('')
const loading = ref(false)
const containerRef = ref<HTMLElement | null>(null)
const originalPath = ref<string | null>(null)
const tempFilePath = ref<string | null>(null)
const editableSheets = ref<SheetData[]>([])
const isEditing = ref(false)
const showSaveErrorDialog = ref(false)
const saveErrorMessage = ref('')
const showSaveSuccessToast = ref(false)
const saveSuccessMessage = ref('')
let toastTimer: number | null = null

const displaySaveSuccess = (msg = '保存成功') => {
  saveSuccessMessage.value = msg
  showSaveSuccessToast.value = true
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    showSaveSuccessToast.value = false
  }, 2500)
}

// DEFAULT_COLS and DEFAULT_ROWS imported from utils
const extraCols = ref(0)
const extraRows = ref(0)

const sheets = computed<SheetData[]>(() => {
  if (!workbook.value) return []
  return workbook.value.SheetNames.map(name => {
    const sheet = workbook.value!.Sheets[name]
    // header: 1 returns array of arrays
    const data = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][]
    return { name, data }
  })
})

const currentSheetData = computed(() => {
  if (isEditing.value && editableSheets.value.length) {
    if (currentSheetIndex.value >= editableSheets.value.length) return []
    return editableSheets.value[currentSheetIndex.value].data
  }
  if (!sheets.value.length || currentSheetIndex.value >= sheets.value.length) return []
  return sheets.value[currentSheetIndex.value].data
})

const triggerFileSelect = () => {
  fileInput.value?.click()
}

const handleFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement
  if (!input.files || input.files.length === 0) return

  const file = input.files[0]
  fileName.value = file.name
  loading.value = true

  try {
    const arrayBuffer = await file.arrayBuffer()
    workbook.value = XLSX.read(arrayBuffer, { type: 'array' })
    currentSheetIndex.value = 0
    extraCols.value = 0
    extraRows.value = 0

    // 获取真实文件路径（Electron 特性），并拷贝到插件文件夹作为临时编辑文件
    try {
      // @ts-ignore
      const path = await window.electron.getPathForFile(file)
      if (path) {
        originalPath.value = path
        // 拷贝到插件临时目录
        // 将目标目录放在插件目录下的 files 文件夹
        // @ts-ignore
        const res = await window.electron.copyFileToDir({ sourcePath: path, targetDir: 'src/plugins/external/excel-manager/files', preferredName: `tmp_${Date.now()}_${file.name}`, overwrite: false })
        if (res && res.success) {
          tempFilePath.value = res.filePath
        }
      }
    } catch (err) {
      console.warn('Could not determine original path or copy file:', err)
    }

    // 初始化可编辑副本
    await nextTick()
    editableSheets.value = JSON.parse(JSON.stringify(sheets.value))
    isEditing.value = true
  } catch (error) {
    console.error('Error reading excel file:', error)
    // You might want to show a notification here
  } finally {
    loading.value = false
    // Reset input so same file can be selected again if needed
    input.value = ''
  }
}

const updateCell = (r: number, c: number, value: any) => {
  if (!editableSheets.value[currentSheetIndex.value]) return
  const sheet = editableSheets.value[currentSheetIndex.value].data
  if (!sheet[r]) sheet[r] = []
  sheet[r][c] = value
}

const evaluatedCache = ref<Record<string, number | string>>({})

const focusedCell = ref<{ r: number; c: number } | null>(null)

const selectionStart = ref<{ r: number; c: number } | null>(null)
const selectionEnd = ref<{ r: number; c: number } | null>(null)
const isSelecting = ref(false)

const selectionBoxStyle = ref<Record<string, string>>({ display: 'none' })

const updateSelectionBox = () => {
  if (!selectionStart.value || !selectionEnd.value || !containerRef.value) {
    selectionBoxStyle.value = { display: 'none' }
    return
  }
  const rMin = Math.min(selectionStart.value.r, selectionEnd.value.r)
  const rMax = Math.max(selectionStart.value.r, selectionEnd.value.r)
  const cMin = Math.min(selectionStart.value.c, selectionEnd.value.c)
  const cMax = Math.max(selectionStart.value.c, selectionEnd.value.c)

  const container = containerRef.value
  const containerRect = container.getBoundingClientRect()

  // find top-left cell and bottom-right cell DOM nodes
  const topLeft = container.querySelector(`td.grid-cell[data-r="${rMin}"][data-c="${cMin}"]`) as HTMLElement | null
  const bottomRight = container.querySelector(`td.grid-cell[data-r="${rMax}"][data-c="${cMax}"]`) as HTMLElement | null
  if (!topLeft || !bottomRight) {
    selectionBoxStyle.value = { display: 'none' }
    return
  }

  const tl = topLeft.getBoundingClientRect()
  const br = bottomRight.getBoundingClientRect()

  const top = tl.top - containerRect.top + container.scrollTop
  const left = tl.left - containerRect.left + container.scrollLeft
  const width = br.right - tl.left
  const height = br.bottom - tl.top

  selectionBoxStyle.value = {
    display: 'block',
    top: `${top}px`,
    left: `${left}px`,
    width: `${width}px`,
    height: `${height}px`,
  }
}

const startSelection = (r: number, c: number) => {
  isSelecting.value = true
  selectionStart.value = { r, c }
  selectionEnd.value = { r, c }
  // When starting selection, also focus that cell
  // But don't force it if we are just clicking to select a range
  nextTick(() => updateSelectionBox())
}

const updateSelection = (r: number, c: number) => {
  if (isSelecting.value) {
    selectionEnd.value = { r, c }
    nextTick(() => updateSelectionBox())
  }
}

const endSelection = () => {
  isSelecting.value = false
  nextTick(() => updateSelectionBox())
}

const isCellSelected = (r: number, c: number) => {
  if (!selectionStart.value || !selectionEnd.value) return false
  const rMin = Math.min(selectionStart.value.r, selectionEnd.value.r)
  const rMax = Math.max(selectionStart.value.r, selectionEnd.value.r)
  const cMin = Math.min(selectionStart.value.c, selectionEnd.value.c)
  const cMax = Math.max(selectionStart.value.c, selectionEnd.value.c)
  return r >= rMin && r <= rMax && c >= cMin && c <= cMax
}

const getCellSelectionBorder = (r: number, c: number) => {
  if (!selectionStart.value || !selectionEnd.value) return {}
  const rMin = Math.min(selectionStart.value.r, selectionEnd.value.r)
  const rMax = Math.max(selectionStart.value.r, selectionEnd.value.r)
  const cMin = Math.min(selectionStart.value.c, selectionEnd.value.c)
  const cMax = Math.max(selectionStart.value.c, selectionEnd.value.c)
  if (!(r >= rMin && r <= rMax && c >= cMin && c <= cMax)) return {}
  return {
    'selected-top': r === rMin,
    'selected-bottom': r === rMax,
    'selected-left': c === cMin,
    'selected-right': c === cMax,
  }
}

const onCellFocus = (e: Event, r: number, c: number) => {
  focusedCell.value = { r, c }
  const el = e.target as HTMLElement
  const raw = (editableSheets.value[currentSheetIndex.value]?.data?.[r]?.[c] ?? '')
  el.innerText = raw == null ? '' : String(raw)
}

const onCellBlur = (e: Event, r: number, c: number) => {
  const el = e.target as HTMLElement
  const val = el.innerText
  updateCell(r, c, val)
  focusedCell.value = null
  
  // 触发全局计算，确保所有公式（包括依赖当前单元格的公式）都能更新，并刷新缓存
  {
    const rows = Math.max(currentSheetData.value.length, DEFAULT_ROWS) + extraRows.value
    const cols = Math.max(getMaxColsInData(currentSheetData.value), DEFAULT_COLS) + extraCols.value
    computeAllFormulas(currentSheetData.value, evaluatedCache.value, rows, cols)
  }
  
  // 恢复显示值（计算结论或原始值）
  // 因为在 onCellFocus 中手动修改了 innerText，失焦时需要手动同步回来
  el.innerText = String(getDisplayValue(r, c))
}

const onCellKeydown = (e: KeyboardEvent, r: number, c: number) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    const el = e.target as HTMLElement
    // 直接调用 blur，所有的提交和计算逻辑都在 onCellBlur 中处理
    el.blur()
  }
}

const getDisplayValue = (r: number, c: number) => {
  const key = `${r},${c}`
  if (evaluatedCache.value[key] !== undefined) return evaluatedCache.value[key]
  const raw = (editableSheets.value[currentSheetIndex.value]?.data?.[r]?.[c] ?? '')
  return raw == null ? '' : raw
}

const displaySaveError = (text: string) => {
  saveErrorMessage.value = text
  showSaveErrorDialog.value = true
}

const hideSaveError = () => {
  showSaveErrorDialog.value = false
}

const retrySave = async () => {
  hideSaveError()
  await saveToOriginal()
}

const cancelSaveError = () => {
  hideSaveError()
}

const saveToOriginal = async () => {
  if (!originalPath.value) return { success: false, error: 'Original path unknown' }

  // 将 editableSheets 写入新的 workbook
  const outWb = XLSX.utils.book_new()
  for (const s of editableSheets.value) {
    const ws = XLSX.utils.aoa_to_sheet(s.data || [])
    XLSX.utils.book_append_sheet(outWb, ws, s.name || 'Sheet')
  }

  const arrayBuffer = XLSX.write(outWb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  try {
    // @ts-ignore
    const res = await window.electron.writeFileToPath(arrayBuffer, originalPath.value)
    if (res && res.success) {
      hideSaveError()
      displaySaveSuccess()
      // 更新 tempFilePath 备份
      if (tempFilePath.value) {
        const parts = tempFilePath.value.split(/[/\\]/)
        const base = parts[parts.length - 1]
        // @ts-ignore
        await window.electron.copyFileToDir({ sourcePath: originalPath.value, targetDir: 'src/plugins/external/excel-manager/files', preferredName: base, overwrite: true })
      }
      return { success: true }
    }
    displaySaveError(res?.error || '保存失败，未知错误')
    return { success: false, error: res?.error }
  } catch (err) {
    const errorObj = err as { code?: string; message?: string }
    const message = errorObj?.message || '保存失败，未知错误'
    const busyCodes = ['EBUSY', 'EPERM', 'EACCES']
    const isBusy = busyCodes.includes(errorObj?.code ?? '') || /open|lock|占用/i.test(message)
    const prompt = isBusy
      ? '文件正在被其他程序占用，请关闭后重试。'
      : `保存失败：${message}`
    displaySaveError(prompt)
    return { success: false, error: message }
  }
}

const saveAs = async () => {
  // 将 editableSheets 写入新的 workbook
  const outWb = XLSX.utils.book_new()
  for (const s of editableSheets.value) {
    const ws = XLSX.utils.aoa_to_sheet(s.data || [])
    XLSX.utils.book_append_sheet(outWb, ws, s.name || 'Sheet')
  }

  const arrayBuffer = XLSX.write(outWb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  const blob = new Blob([arrayBuffer], { type: 'application/octet-stream' })
  try {
    // @ts-ignore
    const res = await window.electron.saveFile(blob, fileName.value || 'book.xlsx', 'xlsx')
    return res
  } catch (err) {
    const errorObj = err as { message?: string }
    return { success: false, error: errorObj?.message || '保存失败' }
  }
}

// Helper to get Excel column letter (0 -> A, 1 -> B, etc.)
// getColumnLetter imported from utils

const maxColsInData = computed(() => getMaxColsInData(currentSheetData.value))

const totalCols = computed(() => {
  const base = Math.max(maxColsInData.value || 0, Number(DEFAULT_COLS || 0)) + Number(extraCols.value || 0)
  if (!Number.isFinite(base) || base < 0) return DEFAULT_COLS
  // bound to reasonable maximum to avoid render list issues
  return Math.min(1000, Math.max(0, Math.floor(base)))
})

const totalRows = computed(() => {
  const base = Math.max(currentSheetData.value.length || 0, Number(DEFAULT_ROWS || 0)) + Number(extraRows.value || 0)
  if (!Number.isFinite(base) || base < 0) return DEFAULT_ROWS
  return Math.min(5000, Math.max(0, Math.floor(base)))
})

const handleScroll = (e: Event) => {
  const target = e.target as HTMLElement
  const { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight } = target

  // Check if we are close to the right edge
  if (scrollLeft + clientWidth > scrollWidth - 100) {
    extraCols.value += 5
  }

  // Check if we are close to the bottom edge
  if (scrollTop + clientHeight > scrollHeight - 100) {
    extraRows.value += 10
  }

    // 回退时自动减少最大列
    if (scrollLeft < 50 && extraCols.value > 0) {
      // 检查右侧扩展区域是否全为空
      const colStart = Math.max(maxColsInData.value, DEFAULT_COLS) + extraCols.value - 5
      let hasData = false
      for (let c = colStart; c < Math.max(maxColsInData.value, DEFAULT_COLS) + extraCols.value; c++) {
        for (let r = 0; r < totalRows.value; r++) {
          if (currentSheetData.value[r]?.[c]) {
            hasData = true
            break
          }
        }
        if (hasData) break
      }
      if (!hasData) extraCols.value = Math.max(0, extraCols.value - 5)
        if (!hasData) nextTick(() => {
          if (containerRef.value) {
            containerRef.value.scrollLeft = containerRef.value.scrollLeft
          }
        })
    }

    // 回退时自动减少最大行
    if (scrollTop < 50 && extraRows.value > 0) {
      // 检查底部扩展区域是否全为空
      const rowStart = Math.max(currentSheetData.value.length, DEFAULT_ROWS) + extraRows.value - 10
      let hasData = false
      for (let r = rowStart; r < Math.max(currentSheetData.value.length, DEFAULT_ROWS) + extraRows.value; r++) {
        for (let c = 0; c < totalCols.value; c++) {
          if (currentSheetData.value[r]?.[c]) {
            hasData = true
            break
          }
        }
        if (hasData) break
      }
      if (!hasData) extraRows.value = Math.max(0, extraRows.value - 10)
        if (!hasData) nextTick(() => {
          if (containerRef.value) {
            containerRef.value.scrollTop = containerRef.value.scrollTop
          }
        })
    }
}

onMounted(() => {
  window.addEventListener('mouseup', endSelection)
  if (containerRef.value) {
    const { clientWidth, clientHeight } = containerRef.value
    // Initial calculation to fill the screen if needed
    // Assuming col width ~80px, row height ~25px
    const neededCols = Math.ceil(clientWidth / 80) + 5
    const neededRows = Math.ceil(clientHeight / 25) + 5
    
    if (neededCols > DEFAULT_COLS) extraCols.value = neededCols - DEFAULT_COLS
    if (neededRows > DEFAULT_ROWS) extraRows.value = neededRows - DEFAULT_ROWS
  }
})

onUnmounted(() => {
  window.removeEventListener('mouseup', endSelection)
})
</script>

<template>
  <div class="feature-wrap">
    <div class="controls">
      <button class="btn primary" @click="triggerFileSelect">
        <span class="icon">📂</span> 打开 Excel 文件
      </button>
      <button :class="['btn', { primary: isEditing }]" :disabled="!isEditing" @click="saveToOriginal">
        💾 保存
      </button>
      <button class="btn" :disabled="!isEditing" @click="saveAs">
        另存为
      </button>
      <span v-if="fileName" class="file-name">{{ fileName }}</span>
      <input 
        ref="fileInput"
        type="file" 
        accept=".xlsx, .xls, .csv" 
        style="display: none" 
        @change="handleFileChange"
      />
    </div>

    <div class="excel-preview__container" v-if="sheets.length > 0">
      <div ref="containerRef" class="excel-grid-wrapper" @scroll="handleScroll">
        <div class="selection-overlay" :style="selectionBoxStyle"></div>
        <table class="excel-grid">
          <thead>
            <tr>
              <th class="row-header-cell corner"></th>
              <th v-for="c in totalCols" :key="c" class="col-header-cell">
                {{ getColumnLetter(c - 1) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="rIndex in totalRows" :key="rIndex">
              <td class="row-header-cell">{{ rIndex }}</td>
              <td v-for="cIndex in totalCols" :key="cIndex" class="grid-cell" 
                  :class="{
                    'empty': !editableSheets[currentSheetIndex]?.data?.[rIndex-1]?.[cIndex-1],
                    'cell-focused': focusedCell && focusedCell.r === (rIndex-1) && focusedCell.c === (cIndex-1),
                    'selected': isCellSelected(rIndex-1, cIndex-1),
                    ...getCellSelectionBorder(rIndex-1, cIndex-1)
                  }"
                  @mousedown="startSelection(rIndex-1, cIndex-1)"
                  @mouseenter="updateSelection(rIndex-1, cIndex-1)"
                  :data-r="rIndex-1"
                  :data-c="cIndex-1"
              >
                <div
                  contenteditable="true"
                  @focus="(e) => onCellFocus(e, rIndex-1, cIndex-1)"
                  @blur="(e) => onCellBlur(e, rIndex-1, cIndex-1)"
                  @input="(e) => updateCell(rIndex-1, cIndex-1, (e.target as HTMLElement).innerText)"
                  @keydown="(e) => onCellKeydown(e, rIndex-1, cIndex-1)"
                >
                  {{ getDisplayValue(rIndex-1, cIndex-1) }}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="sheet-tabs">
        <div 
          v-for="(sheet, index) in sheets" 
          :key="sheet.name"
          class="sheet-tab"
          :class="{ active: currentSheetIndex === index }"
          @click="currentSheetIndex = index"
        >
          {{ sheet.name }}
        </div>
      </div>
    </div>
    
    <div v-else class="empty-state">
      <p>请点击上方按钮选择一个 Excel 文件进行查看</p>
    </div>

    <SaveErrorDialog
      :show="showSaveErrorDialog"
      :message="saveErrorMessage"
      @retry="retrySave"
      @cancel="cancelSaveError"
    />
    <SaveSuccessToast
      :show="showSaveSuccessToast"
      :message="saveSuccessMessage"
    />
  </div>
</template>

<style scoped>
/* Keeping consistent with the reference component */
.feature-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  color: var(--vscode-foreground);
  height: 100%;
  overflow: hidden;
}

.controls {
  display: flex;
  gap: 8px;
  align-items: center;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--vscode-panel-border);
}

.btn {
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-panel-border);
  color: var(--vscode-foreground);
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.btn.primary {
  background: #107c41; /* Excel green */
  color: white;
  border-color: #107c41;
}

.btn.primary:hover {
  background: #0c5e31;
}

.file-name {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}

.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--vscode-descriptionForeground);
  border: 1px dashed var(--vscode-panel-border);
  border-radius: 6px;
}

/* Excel Style Rendering */
.excel-preview__container {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--vscode-panel-border);
  background: #fff; /* Force white background for Excel look */
  color: #000;      /* Force black text */
}

.excel-grid-wrapper {
  flex: 1;
  overflow: auto;
  position: relative;
}

.excel-grid {
  border-collapse: collapse;
  table-layout: fixed;
  min-width: 100%;
  font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
  font-size: 13px;
  user-select: none; /* Prevent text selection while dragging cells */
}

.col-header-cell {
  background: #f8f9fa;
  border: 1px solid #d4d4d4;
  padding: 4px 8px;
  color: #666;
  font-weight: 600;
  text-align: center;
  min-width: 60px;
  position: sticky;
  top: 0;
  z-index: 10;
  box-shadow: 0 1px 0 #d4d4d4; /* Fix sticky border glitch */
}

.row-header-cell {
  background: #f8f9fa;
  border: 1px solid #d4d4d4;
  padding: 4px 8px;
  color: #666;
  font-weight: 600;
  text-align: center;
  width: 40px;
  position: sticky;
  left: 0;
  z-index: 10;
}

.row-header-cell.corner {
  z-index: 20; /* Highest z-index for corner */
  top: 0;
  left: 0;
}

.grid-cell {
  border: 1px solid #e1e3e6;
  padding: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 80px;
  max-width: 300px;
  color: #000;
}


.grid-cell.empty {
  color: transparent;
}

.grid-cell.selected {
  background-color: rgba(16, 124, 65, 0.1); /* Light Excel green */
}

/* 选区外边框：绿色，2px，优先级高于普通边框 */
.selection-overlay {
  position: absolute;
  pointer-events: none;
  border: 2px solid #107c41;
  box-sizing: border-box;
  border-radius: 2px;
  z-index: 10;
  display: none;
}

.selection-overlay[style*="display: block"] {
  display: block;
}

/* Focused cell highlight: green inner border, doesn't affect layout */
.grid-cell.cell-focused {
  position: relative;
  background-color: #fff; /* Ensure focused cell is white even if selected */
  z-index: 5;
}

/* Ensure contenteditable fills cell so clicking anywhere activates it */
.grid-cell > div[contenteditable] {
  display: block;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  outline: none;
  padding: 4px 8px;
  min-height: 24px;
  caret-color: #000;
}

.grid-cell.cell-focused > div[contenteditable] {
  user-select: text; /* Allow text selection inside the focused cell */
}

/* Sheet Tabs */
.sheet-tabs {
  display: flex;
  background: #f0f0f0;
  border-top: 1px solid #d4d4d4;
  padding: 2px 4px 0;
  overflow-x: auto;
  gap: 2px;
}

.sheet-tab {
  padding: 6px 16px;
  font-size: 12px;
  cursor: pointer;
  background: transparent;
  border: 1px solid transparent;
  border-bottom: none;
  border-radius: 4px 4px 0 0;
  color: #444;
  position: relative;
  top: 1px;
}

.sheet-tab:hover {
  background: #e0e0e0;
}

.sheet-tab.active {
  background: #fff;
  border-color: #d4d4d4;
  color: #107c41; /* Excel Green */
  font-weight: 600;
  box-shadow: 0 2px 0 #fff; /* Cover bottom border */
  z-index: 2;
}
</style>
