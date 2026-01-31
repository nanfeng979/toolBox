import { computed, nextTick, onMounted, ref, type Ref } from 'vue'
import { DEFAULT_COLS, DEFAULT_ROWS, getMaxColsInData } from '../scripts/excelCalc'

interface GridSizingOptions {
  containerRef: Ref<HTMLElement | null>
  currentSheetData: Ref<any[][]>
}

export const useGridSizing = (options: GridSizingOptions) => {
  const { containerRef, currentSheetData } = options

  const extraCols = ref(0)
  const extraRows = ref(0)

  const maxColsInData = computed(() => getMaxColsInData(currentSheetData.value))

  const totalCols = computed(() => {
    const base = Math.max(maxColsInData.value || 0, Number(DEFAULT_COLS || 0)) + Number(extraCols.value || 0)
    if (!Number.isFinite(base) || base < 0) return DEFAULT_COLS
    return Math.min(1000, Math.max(0, Math.floor(base)))
  })

  const totalRows = computed(() => {
    const base = Math.max(currentSheetData.value.length || 0, Number(DEFAULT_ROWS || 0)) + Number(extraRows.value || 0)
    if (!Number.isFinite(base) || base < 0) return DEFAULT_ROWS
    return Math.min(5000, Math.max(0, Math.floor(base)))
  })

  const resetExtra = () => {
    extraCols.value = 0
    extraRows.value = 0
  }

  const handleScroll = (e: Event) => {
    const target = e.target as HTMLElement
    const { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight } = target

    if (scrollLeft + clientWidth > scrollWidth - 100) {
      extraCols.value += 5
    }

    if (scrollTop + clientHeight > scrollHeight - 100) {
      extraRows.value += 10
    }

    if (scrollLeft < 50 && extraCols.value > 0) {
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

    if (scrollTop < 50 && extraRows.value > 0) {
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
      const neededCols = Math.ceil(clientWidth / 80) + 5
      const neededRows = Math.ceil(clientHeight / 25) + 5

      if (neededCols > DEFAULT_COLS) extraCols.value = neededCols - DEFAULT_COLS
      if (neededRows > DEFAULT_ROWS) extraRows.value = neededRows - DEFAULT_ROWS
    }
  })

  return {
    extraCols,
    extraRows,
    maxColsInData,
    totalCols,
    totalRows,
    handleScroll,
    resetExtra,
  }
}
