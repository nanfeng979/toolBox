<script setup lang="ts">
import { ref, onMounted, onUnmounted, provide } from 'vue'
import SaveErrorDialog from './SaveErrorDialog.vue'
import SaveSuccessToast from './SaveSuccessToast.vue'
import ExcelToolbar from './ExcelToolbar.vue'
import ExcelTabs from './ExcelTabs.vue'
import ExcelCell from './ExcelCell.vue'
import ColHeaderCell from './grid/ColHeaderCell.vue'
import RowHeaderCell from './grid/RowHeaderCell.vue'
import CornerHeaderCell from './grid/CornerHeaderCell.vue'
import { useWorkbook } from '../composables/useWorkbook'
import { useSelection } from '../composables/useSelection'
import { useAutofill } from '../composables/useAutofill'
import { useSaveFlow } from '../composables/useSaveFlow'
import { useGridSizing } from '../composables/useGridSizing'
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
  cleanupTempFile,
} = useWorkbook()
const {
  showSaveErrorDialog,
  saveErrorMessage,
  showSaveSuccessToast,
  saveSuccessMessage,
  saveToOriginal,
  saveAs,
  retrySave,
  cancelSaveError,
} = useSaveFlow({
  editableSheets,
  originalPath,
  tempFilePath,
  fileName,
})

const {
  extraCols,
  extraRows,
  totalCols,
  totalRows,
  handleScroll,
  resetExtra,
} = useGridSizing({
  containerRef,
  currentSheetData,
})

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
    resetExtra()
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
  // 防御：确保 currentSheetData.value 是二维数组
  const safeSheetData = Array.isArray(currentSheetData.value) ? currentSheetData.value : []
  const rows = Math.max(safeSheetData.length, DEFAULT_ROWS) + extraRows.value
  const cols = Math.max(getMaxColsInData(safeSheetData), DEFAULT_COLS) + extraCols.value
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

onMounted(() => {
  window.addEventListener('mouseup', endSelection)
  window.addEventListener('beforeunload', cleanupTempFile)
})

onUnmounted(() => {
  window.removeEventListener('mouseup', endSelection)
  window.removeEventListener('beforeunload', cleanupTempFile)
  cleanupTempFile()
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
              <CornerHeaderCell />
              <ColHeaderCell
                v-for="c in totalCols"
                :key="c"
                :label="getColumnLetter(c - 1)"
                :active="isColActive(c - 1)"
              />
            </tr>
          </thead>
          <tbody>
            <tr v-for="rIndex in totalRows" :key="rIndex">
              <RowHeaderCell :row="rIndex" :active="isRowActive(rIndex - 1)" />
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

<style scoped src="../styles/ExcelManager.css"></style>
