<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick, provide } from 'vue'
import * as XLSX from 'xlsx'
import SaveErrorDialog from './SaveErrorDialog.vue'
import SaveSuccessToast from './SaveSuccessToast.vue'
import ExcelToolbar from './ExcelToolbar.vue'
import ExcelTabs from './ExcelTabs.vue'
import ExcelCell from './ExcelCell.vue'
import {
  DEFAULT_COLS,
  DEFAULT_ROWS,
  computeAllFormulas,
  getColumnLetter,
  getMaxColsInData,
  adjustFormula,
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
const highlightedReferences = ref<Array<{ r: number; c: number; color: string }>>([])
const activeReference = ref<{ r: number; c: number } | null>(null)

// 多选区高亮辅助
const isColActive = (col: number) => {
  // 选区优先，其次单元格聚焦
  if (selectionStart.value && selectionEnd.value) {
    const cMin = Math.min(selectionStart.value.c, selectionEnd.value.c)
    const cMax = Math.max(selectionStart.value.c, selectionEnd.value.c)
    if (col >= cMin && col <= cMax) return true
  }
  return focusedCell.value?.c === col
}

const isRowActive = (row: number) => {
  if (selectionStart.value && selectionEnd.value) {
    const rMin = Math.min(selectionStart.value.r, selectionEnd.value.r)
    const rMax = Math.max(selectionStart.value.r, selectionEnd.value.r)
    if (row >= rMin && row <= rMax) return true
  }
  return focusedCell.value?.r === row
}

const colHeaderLineStyle = ref<Record<string, string>>({ display: 'none' })
const rowHeaderLineStyle = ref<Record<string, string>>({ display: 'none' })

const updateHeaderLines = () => {
  if (!selectionStart.value || !selectionEnd.value || !containerRef.value) {
    colHeaderLineStyle.value = { display: 'none' }
    rowHeaderLineStyle.value = { display: 'none' }
    return
  }

  const cMin = Math.min(selectionStart.value.c, selectionEnd.value.c)
  const cMax = Math.max(selectionStart.value.c, selectionEnd.value.c)
  const rMin = Math.min(selectionStart.value.r, selectionEnd.value.r)
  const rMax = Math.max(selectionStart.value.r, selectionEnd.value.r)

  const container = containerRef.value
  const containerRect = container.getBoundingClientRect()

  // 获取列头范围
  const colHeaderStart = container.querySelector(`th.col-header-cell:nth-child(${cMin + 2})`) as HTMLElement | null
  const colHeaderEnd = container.querySelector(`th.col-header-cell:nth-child(${cMax + 2})`) as HTMLElement | null
  
  if (colHeaderStart && colHeaderEnd) {
    const colStart = colHeaderStart.getBoundingClientRect()
    const colEnd = colHeaderEnd.getBoundingClientRect()
    const left = colStart.left - containerRect.left + container.scrollLeft
    const width = colEnd.right - colStart.left
    const height = colStart.height
    
    colHeaderLineStyle.value = {
      display: 'block',
      position: 'absolute',
      left: `${left}px`,
      top: '0px',
      width: `${width}px`,
      height: `${height}px`,
      borderBottom: '2px solid #107c41',
      boxSizing: 'border-box',
      pointerEvents: 'none',
      zIndex: '11',
    }
  } else {
    colHeaderLineStyle.value = { display: 'none' }
  }

  // 获取行头范围
  const tbody = container.querySelector('tbody')
  if (tbody) {
    const rows = Array.from(tbody.querySelectorAll('tr'))
    let startElem: HTMLElement | null = null
    let endElem: HTMLElement | null = null
    
    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 1
      if (rowNum === rMin + 1) startElem = rows[i].querySelector('td.row-header-cell') as HTMLElement
      if (rowNum === rMax + 1) endElem = rows[i].querySelector('td.row-header-cell') as HTMLElement
    }
    
    if (startElem && endElem) {
      const rowStart = startElem.getBoundingClientRect()
      const rowEnd = endElem.getBoundingClientRect()
      const top = rowStart.top - containerRect.top + container.scrollTop
      const height = rowEnd.bottom - rowStart.top
      const width = rowStart.width
      
      rowHeaderLineStyle.value = {
        display: 'block',
        position: 'absolute',
        left: '0px',
        top: `${top}px`,
        width: `${width}px`,
        height: `${height}px`,
        borderRight: '2px solid #107c41',
        boxSizing: 'border-box',
        pointerEvents: 'none',
        zIndex: '11',
      }
    } else {
      rowHeaderLineStyle.value = { display: 'none' }
    }
  } else {
    rowHeaderLineStyle.value = { display: 'none' }
  }
}

const selectionStart = ref<{ r: number; c: number } | null>(null)
const selectionEnd = ref<{ r: number; c: number } | null>(null)
const isSelecting = ref(false)

const selectionBoxStyle = ref<Record<string, string>>({ display: 'none' })
const autofillBoxStyle = ref<Record<string, string>>({ display: 'none' })

// Autofill logic
const isAutofilling = ref(false)
const autofillEnd = ref<{ r: number; c: number } | null>(null)

const startAutofill = (e: MouseEvent) => {
  if (!selectionEnd.value) return
  isAutofilling.value = true
  autofillEnd.value = { ...selectionEnd.value }
  
  window.addEventListener('mousemove', handleAutofillDrag)
  window.addEventListener('mouseup', stopAutofill)
}

const handleAutofillDrag = (e: MouseEvent) => {
  if (!isAutofilling.value) return
  
  // Find cell under mouse
  const target = document.elementFromPoint(e.clientX, e.clientY)
  const cell = target?.closest('td.grid-cell') as HTMLElement | null
  
  if (cell) {
    const r = parseInt(cell.getAttribute('data-r') || '-1')
    const c = parseInt(cell.getAttribute('data-c') || '-1')
    
    if (r !== -1 && c !== -1) {
      autofillEnd.value = { r, c }
      updateAutofillBox()
    }
  }
}

const updateAutofillBox = () => {
  if (!selectionStart.value || !selectionEnd.value || !autofillEnd.value || !containerRef.value) {
    autofillBoxStyle.value = { display: 'none' }
    return
  }
  
  const rMin = Math.min(selectionStart.value.r, selectionEnd.value.r, autofillEnd.value.r)
  const rMax = Math.max(selectionStart.value.r, selectionEnd.value.r, autofillEnd.value.r)
  const cMin = Math.min(selectionStart.value.c, selectionEnd.value.c, autofillEnd.value.c)
  const cMax = Math.max(selectionStart.value.c, selectionEnd.value.c, autofillEnd.value.c)

  const container = containerRef.value
  const containerRect = container.getBoundingClientRect()

  const topLeft = container.querySelector(`td.grid-cell[data-r="${rMin}"][data-c="${cMin}"]`) as HTMLElement | null
  const bottomRight = container.querySelector(`td.grid-cell[data-r="${rMax}"][data-c="${cMax}"]`) as HTMLElement | null
  
  if (!topLeft || !bottomRight) return

  const tl = topLeft.getBoundingClientRect()
  const br = bottomRight.getBoundingClientRect()

  const top = tl.top - containerRect.top + container.scrollTop
  const left = tl.left - containerRect.left + container.scrollLeft
  const width = br.right - tl.left
  const height = br.bottom - tl.top

  autofillBoxStyle.value = {
    display: 'block',
    top: `${top}px`,
    left: `${left}px`,
    width: `${width}px`,
    height: `${height}px`,
    border: '1px dashed #107c41',
    backgroundColor: 'rgba(16, 124, 65, 0.1)',
    pointerEvents: 'none',
    position: 'absolute',
    zIndex: '5',
  }
}

const stopAutofill = () => {
  if (!isAutofilling.value) return
  isAutofilling.value = false
  autofillBoxStyle.value = { display: 'none' }
  window.removeEventListener('mousemove', handleAutofillDrag)
  window.removeEventListener('mouseup', stopAutofill)
  
  applyAutofill()
}

const applyAutofill = () => {
  if (!selectionStart.value || !selectionEnd.value || !autofillEnd.value) return
  
  const rStart = selectionStart.value.r
  const cStart = selectionStart.value.c
  const rEnd = selectionEnd.value.r
  const cEnd = selectionEnd.value.c
  
  const targetR = autofillEnd.value.r
  const targetC = autofillEnd.value.c

  // Determine direction: we only fill in one direction at a time (simplified)
  // or we fill the rectangular area. Let's start with rectangular area.
  
  const minR = Math.min(rStart, rEnd)
  const maxR = Math.max(rStart, rEnd)
  const minC = Math.min(cStart, cEnd)
  const maxC = Math.max(cStart, cEnd)

  // Source range size
  const rSize = maxR - minR + 1
  const cSize = maxC - minC + 1

  // Final range covers both source and target
  const finalMinR = Math.min(minR, targetR)
  const finalMaxR = Math.max(maxR, targetR)
  const finalMinC = Math.min(minC, targetC)
  const finalMaxC = Math.max(maxC, targetC)

  const sheet = editableSheets.value[currentSheetIndex.value].data

  for (let r = finalMinR; r <= finalMaxR; r++) {
    for (let c = finalMinC; c <= finalMaxC; c++) {
      // Skip cells already in the source selection
      if (r >= minR && r <= maxR && c >= minC && c <= maxC) continue

      // Map (r, c) to a cell within the source range
      // Use modulo for tiling if filling multiple patterns (common in Excel)
      const sourceR = minR + ((r - minR) % rSize + rSize) % rSize
      const sourceC = minC + ((c - minC) % cSize + cSize) % cSize

      const sourceValue = sheet[sourceR]?.[sourceC]
      if (sourceValue === undefined) continue

      const rOffset = r - sourceR
      const cOffset = c - sourceC

      let newValue = sourceValue
      if (typeof sourceValue === 'string' && sourceValue.startsWith('=')) {
        newValue = adjustFormula(sourceValue, rOffset, cOffset)
      } else if (typeof sourceValue === 'number') {
        // Option: simple linear increment? 
        // For now, just copy the value. Simple copy is base behavior.
        newValue = sourceValue
      }

      if (!sheet[r]) sheet[r] = []
      sheet[r][c] = newValue
    }
  }

  // Trigger calculation and update
  const totalRowsCount = Math.max(sheet.length, DEFAULT_ROWS) + extraRows.value
  const totalColsCount = Math.max(getMaxColsInData(sheet), DEFAULT_COLS) + extraCols.value
  computeAllFormulas(sheet, evaluatedCache.value, totalRowsCount, totalColsCount)
  evaluatedCache.value = { ...evaluatedCache.value }
  
  // Update selection to the new filled area
  selectionEnd.value = { r: targetR, c: targetC }
  nextTick(() => updateSelectionBox())
}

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

  // 更新行列头线
  updateHeaderLines()
}

const startSelection = (r: number, c: number) => {
  isSelecting.value = true
  selectionStart.value = { r, c }
  selectionEnd.value = { r, c }
  // When starting selection, also focus that cell
  // But don't force it if we are just clicking to select a range
  nextTick(() => updateSelectionBox())
}


// requestAnimationFrame 节流优化
let rafId: number | null = null
let pendingSelection: { r: number; c: number } | null = null
const updateSelection = (r: number, c: number) => {
  if (!isSelecting.value) return
  pendingSelection = { r, c }
  if (rafId == null) {
    rafId = requestAnimationFrame(() => {
      if (pendingSelection) {
        selectionEnd.value = pendingSelection
        updateSelectionBox()
      }
      rafId = null
    })
  }
}

const endSelection = () => {
  isSelecting.value = false
  nextTick(() => updateSelectionBox())
  nextTick(() => updateHeaderLines())
}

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
