<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue'
import * as XLSX from 'xlsx'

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

const DEFAULT_COLS = 26
const DEFAULT_ROWS = 50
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
  } catch (error) {
    console.error('Error reading excel file:', error)
    // You might want to show a notification here
  } finally {
    loading.value = false
    // Reset input so same file can be selected again if needed
    input.value = ''
  }
}

// Helper to get Excel column letter (0 -> A, 1 -> B, etc.)
const getColumnLetter = (colIndex: number): string => {
  let temp, letter = '';
  while (colIndex >= 0) {
    temp = (colIndex) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    colIndex = (colIndex - temp - 1) / 26;
  }
  return letter;
}

const maxColsInData = computed(() => {
  if (!currentSheetData.value.length) return 0
  return Math.max(...currentSheetData.value.map(row => row.length))
})

const totalCols = computed(() => {
  return Math.max(maxColsInData.value, DEFAULT_COLS) + extraCols.value
})

const totalRows = computed(() => {
  return Math.max(currentSheetData.value.length, DEFAULT_ROWS) + extraRows.value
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
</script>

<template>
  <div class="feature-wrap">
    <div class="controls">
      <button class="btn primary" @click="triggerFileSelect">
        <span class="icon">📂</span> 打开 Excel 文件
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
                  :class="{ 'empty': !currentSheetData[rIndex-1]?.[cIndex-1] }">
                {{ currentSheetData[rIndex-1]?.[cIndex-1] }}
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
  padding: 4px 8px;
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
