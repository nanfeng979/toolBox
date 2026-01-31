<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, provide } from 'vue'
import * as XLSX from 'xlsx'
import SaveErrorDialog from './SaveErrorDialog.vue'
import SaveSuccessToast from './SaveSuccessToast.vue'
import ExcelToolbar from './ExcelToolbar.vue'
import ExcelTabs from './ExcelTabs.vue'
import ExcelCell from './ExcelCell.vue'
import { useWorkbook } from '../composables/useWorkbook'
import { useSelection } from '../composables/useSelection'
import { useAutofill } from '../composables/useAutofill'
import {
  DEFAULT_COLS,
  DEFAULT_ROWS,
  computeAllFormulas,
  getColumnLetter,
  getMaxColsInData,
} from '../scripts/excelCalc'

const fileInput = ref<HTMLInputElement | null>(null)
const loading = ref(false)
const containerRef = ref<HTMLElement | null>(null)
const {
  currentSheetIndex,
  fileName,
  originalPath,
  tempFilePath,
  editableSheets,
  isEditing,
  sheets,
  currentSheetData,
  loadFromFile,
} = useWorkbook()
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

const triggerFileSelect = () => {
  fileInput.value?.click()
}

const handleFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement
  if (!input.files || input.files.length === 0) return

  const file = input.files[0]
  if (!file) return
  loading.value = true

  try {
    extraCols.value = 0
    extraRows.value = 0
    await loadFromFile(file)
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
  const sheet = editableSheets.value[currentSheetIndex.value]?.data
  if (!sheet) return
  if (!sheet[r]) sheet[r] = []
  sheet[r][c] = value
}

const evaluatedCache = ref<Record<string, number | string>>({})

const highlightedReferences = ref<Array<{ r: number; c: number; color: string }>>([])
const activeReference = ref<{ r: number; c: number } | null>(null)

const {
  focusedCell,
  selectionStart,
  selectionEnd,
  isSelecting,
  selectionBoxStyle,
  colHeaderLineStyle,
  rowHeaderLineStyle,
  isColActive,
  isRowActive,
  startSelection,
  updateSelection,
  endSelection,
  updateSelectionBox,
} = useSelection(containerRef)

const { autofillBoxStyle, startAutofill } = useAutofill({
  containerRef,
  selectionStart,
  selectionEnd,
  editableSheets,
  currentSheetIndex,
  evaluatedCache,
  extraRows,
  extraCols,
  updateSelectionBox,
})

const handleCellUpdate = (r: number, c: number, val: any) => {
  updateCell(r, c, val)
  // 触发全局计算，确保所有公式都能更新
  const rows = Math.max(currentSheetData.value.length, DEFAULT_ROWS) + extraRows.value
  const cols = Math.max(getMaxColsInData(currentSheetData.value), DEFAULT_COLS) + extraCols.value
  try {
    computeAllFormulas(currentSheetData.value, evaluatedCache.value, rows, cols)
    // force reactive update: replace object reference so Vue re-renders dependents
    evaluatedCache.value = Object.assign({}, evaluatedCache.value)
  } catch (err) {
    console.warn('computeAllFormulas failed:', err)
  }
}

// 提供给 ExcelCell 的上下文
provide('excel-context', {
  selectionStart,
  selectionEnd,
  isSelecting,
  focusedCell,
  highlightedReferences,
  activeReference,
  startSelection,
  updateSelection,
  handleCellUpdate,
  getDisplayValue: (r: number, c: number) => {
    const key = `${r},${c}`
    if (evaluatedCache.value[key] !== undefined) return evaluatedCache.value[key]
    const raw = (editableSheets.value[currentSheetIndex.value]?.data?.[r]?.[c] ?? '')
    return raw == null ? '' : raw
  }
})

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
    <ExcelToolbar 
      :file-name="fileName"
      :is-editing="isEditing"
      @open="triggerFileSelect"
      @save="saveToOriginal"
      @save-as="saveAs"
    />
    <input 
      ref="fileInput"
      type="file" 
      accept=".xlsx, .xls, .csv" 
      style="display: none" 
      @change="handleFileChange"
    />

    <div class="excel-preview__container" v-if="sheets.length > 0">
      <div ref="containerRef" class="excel-grid-wrapper" @scroll="handleScroll">
        <div class="selection-overlay" :style="selectionBoxStyle">
          <div class="fill-handle" @mousedown.stop="startAutofill"></div>
        </div>
        <div class="autofill-overlay" :style="autofillBoxStyle"></div>
        <div class="col-header-line" :style="colHeaderLineStyle"></div>
        <div class="row-header-line" :style="rowHeaderLineStyle"></div>
        <table class="excel-grid">
          <thead>
            <tr>
              <th class="row-header-cell corner"></th>
              <th v-for="c in totalCols" :key="c" class="col-header-cell"
                  :class="{ 'active': isColActive(c - 1) }">
                {{ getColumnLetter(c - 1) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="rIndex in totalRows" :key="rIndex">
              <td class="row-header-cell" :class="{ 'active': isRowActive(rIndex - 1) }">{{ rIndex }}</td>
              <ExcelCell 
                v-for="cIndex in totalCols" 
                :key="cIndex"
                :r="rIndex-1"
                :c="cIndex-1"
                :value="editableSheets[currentSheetIndex]?.data?.[rIndex-1]?.[cIndex-1]"
                :display-value="getDisplayValue(rIndex-1, cIndex-1)"
                @update="handleCellUpdate"
              />
            </tr>
          </tbody>
        </table>
      </div>

      <ExcelTabs 
        :sheets="sheets"
        v-model="currentSheetIndex"
      />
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

.col-header-cell.active {
  color: #107c41;
  background: #e7f1ec;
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

.row-header-cell.active {
  color: #107c41;
  background-color: #e7f1ec;
}

.row-header-cell.corner {
  z-index: 20; /* Highest z-index for corner */
  top: 0;
  left: 0;
}

/* 选区外边框：绿色，2px，优先级高于普通边框 */
.selection-overlay {
  position: absolute;
  pointer-events: none;
  border: 2px solid #107c41;
  box-sizing: border-box;
  border-radius: 2px;
  z-index: 100; /* Increased z-index */
  display: none;
}

.fill-handle {
  position: absolute;
  right: -4px;
  bottom: -4px;
  width: 8px;
  height: 8px;
  background-color: #107c41;
  border: 1px solid white;
  cursor: crosshair;
  pointer-events: auto;
  border-radius: 1px;
}

.selection-overlay[style*="display: block"] {
  display: block;
}

.col-header-line,
.row-header-line {
  position: absolute;
  pointer-events: none;
  box-sizing: border-box;
}
</style>
