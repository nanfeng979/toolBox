import { nextTick, ref, type Ref } from 'vue'
import type { CellCoords } from '../types'

export const useSelection = (containerRef: Ref<HTMLElement | null>) => {
  const focusedCell = ref<CellCoords | null>(null)
  const selectionStart = ref<CellCoords | null>(null)
  const selectionEnd = ref<CellCoords | null>(null)
  const isSelecting = ref(false)

  const selectionBoxStyle = ref<Record<string, string>>({ display: 'none' })
  const colHeaderLineStyle = ref<Record<string, string>>({ display: 'none' })
  const rowHeaderLineStyle = ref<Record<string, string>>({ display: 'none' })

  const isColActive = (col: number) => {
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

    const tbody = container.querySelector('tbody')
    if (tbody) {
      const rows = Array.from(tbody.querySelectorAll('tr'))
      let startElem: HTMLElement | null = null
      let endElem: HTMLElement | null = null

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i] as HTMLElement | undefined
        if (!row) continue
        const rowNum = i + 1
        if (rowNum === rMin + 1) startElem = row.querySelector('td.row-header-cell') as HTMLElement
        if (rowNum === rMax + 1) endElem = row.querySelector('td.row-header-cell') as HTMLElement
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

    updateHeaderLines()
  }

  const startSelection = (r: number, c: number) => {
    isSelecting.value = true
    selectionStart.value = { r, c }
    selectionEnd.value = { r, c }
    nextTick(() => updateSelectionBox())
  }

  let rafId: number | null = null
  let pendingSelection: CellCoords | null = null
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

  return {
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
    updateHeaderLines,
  }
}
