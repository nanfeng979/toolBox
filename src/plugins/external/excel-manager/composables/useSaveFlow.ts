import { ref, type Ref } from 'vue'
import * as XLSX from 'xlsx'
import type { SheetData } from '../types'

interface SaveFlowOptions {
  editableSheets: Ref<SheetData[]>
  originalPath: Ref<string | null>
  tempFilePath: Ref<string | null>
  fileName: Ref<string>
}

export const useSaveFlow = (options: SaveFlowOptions) => {
  const { editableSheets, originalPath, tempFilePath, fileName } = options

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

  const displaySaveError = (text: string) => {
    saveErrorMessage.value = text
    showSaveErrorDialog.value = true
  }

  const hideSaveError = () => {
    showSaveErrorDialog.value = false
  }

  const saveToOriginal = async () => {
    if (!originalPath.value) return { success: false, error: 'Original path unknown' }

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
        if (tempFilePath.value) {
          const parts = tempFilePath.value.split(/[/\\]/)
          const base = parts[parts.length - 1]
          // @ts-ignore
          await window.electron.copyFileToDir({
            sourcePath: originalPath.value,
            targetDir: 'src/plugins/external/excel-manager/files',
            preferredName: base,
            overwrite: true,
          })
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

  const retrySave = async () => {
    hideSaveError()
    await saveToOriginal()
  }

  const cancelSaveError = () => {
    hideSaveError()
  }

  return {
    showSaveErrorDialog,
    saveErrorMessage,
    showSaveSuccessToast,
    saveSuccessMessage,
    displaySaveSuccess,
    saveToOriginal,
    saveAs,
    retrySave,
    cancelSaveError,
  }
}
