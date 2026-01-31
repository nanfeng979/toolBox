import { nextTick, ref, type Ref } from 'vue'
import { DEFAULT_COLS, DEFAULT_ROWS, adjustFormula, computeAllFormulas, getMaxColsInData } from '../scripts/excelCalc'
import type { CellCoords, SheetData } from '../types'

interface AutofillOptions {
  containerRef: Ref<HTMLElement | null>
  selectionStart: Ref<CellCoords | null>
  selectionEnd: Ref<CellCoords | null>
  editableSheets: Ref<SheetData[]>
  currentSheetIndex: Ref<number>
  evaluatedCache: Ref<Record<string, number | string>>
  extraRows: Ref<number>
  extraCols: Ref<number>
  updateSelectionBox: () => void
}

export const useAutofill = (options: AutofillOptions) => {
  const {
    containerRef,
    selectionStart,
    selectionEnd,
    editableSheets,
    currentSheetIndex,
    evaluatedCache,
    extraRows,
    extraCols,
    updateSelectionBox,
  } = options

  const autofillBoxStyle = ref<Record<string, string>>({ display: 'none' })
  const isAutofilling = ref(false)
  const autofillEnd = ref<CellCoords | null>(null)

  const startAutofill = (_e: MouseEvent) => {
    if (!selectionEnd.value) return
    isAutofilling.value = true
    autofillEnd.value = { ...selectionEnd.value }

    window.addEventListener('mousemove', handleAutofillDrag)
    window.addEventListener('mouseup', stopAutofill)
  }

  const handleAutofillDrag = (e: MouseEvent) => {
    if (!isAutofilling.value) return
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

    const minR = Math.min(rStart, rEnd)
    const maxR = Math.max(rStart, rEnd)
    const minC = Math.min(cStart, cEnd)
    const maxC = Math.max(cStart, cEnd)

    const rSize = maxR - minR + 1
    const cSize = maxC - minC + 1

    const finalMinR = Math.min(minR, targetR)
    const finalMaxR = Math.max(maxR, targetR)
    const finalMinC = Math.min(minC, targetC)
    const finalMaxC = Math.max(maxC, targetC)

    const sheet = editableSheets.value[currentSheetIndex.value]?.data
    if (!sheet) return

    for (let r = finalMinR; r <= finalMaxR; r++) {
      for (let c = finalMinC; c <= finalMaxC; c++) {
        if (r >= minR && r <= maxR && c >= minC && c <= maxC) continue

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
          newValue = sourceValue
        }

        const row = sheet[r] ?? (sheet[r] = [])
        row[c] = newValue
      }
    }

    const totalRowsCount = Math.max(sheet.length, DEFAULT_ROWS) + extraRows.value
    const totalColsCount = Math.max(getMaxColsInData(sheet), DEFAULT_COLS) + extraCols.value
    computeAllFormulas(sheet, evaluatedCache.value, totalRowsCount, totalColsCount)
    evaluatedCache.value = { ...evaluatedCache.value }

    selectionEnd.value = { r: targetR, c: targetC }
    nextTick(() => updateSelectionBox())
  }

  return {
    autofillBoxStyle,
    startAutofill,
  }
}
