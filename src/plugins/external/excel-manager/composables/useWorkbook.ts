import { computed, nextTick, ref } from 'vue'
import * as XLSX from 'xlsx'
import type { SheetData } from '../types'

export const useWorkbook = () => {
  const workbook = ref<XLSX.WorkBook | null>(null)
  const currentSheetIndex = ref(0)
  const fileName = ref('')
  const originalPath = ref<string | null>(null)
  const tempFilePath = ref<string | null>(null)
  const editableSheets = ref<SheetData[]>([])
  const isEditing = ref(false)

  const sheets = computed<SheetData[]>(() => {
    if (!workbook.value) return []
    return workbook.value.SheetNames.map(name => {
      const sheet = workbook.value!.Sheets[name]
      const data = sheet ? (XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][]) : []
      return { name, data }
    })
  })

  const currentSheetData = computed(() => {
    if (isEditing.value && editableSheets.value.length) {
      const editable = editableSheets.value[currentSheetIndex.value]
      return editable?.data ?? []
    }
    const readonly = sheets.value[currentSheetIndex.value]
    return readonly?.data ?? []
  })

  const loadFromFile = async (file: File) => {
    fileName.value = file.name
    const arrayBuffer = await file.arrayBuffer()
    workbook.value = XLSX.read(arrayBuffer, { type: 'array' })
    currentSheetIndex.value = 0
    originalPath.value = null
    tempFilePath.value = null

    try {
      // @ts-ignore
      const path = await window.electron.getPathForFile(file)
      if (path) {
        originalPath.value = path
        // @ts-ignore
        const res = await window.electron.copyFileToDir({
          sourcePath: path,
          targetDir: 'src/plugins/external/excel-manager/files',
          preferredName: `tmp_${Date.now()}_${file.name}`,
          overwrite: false,
        })
        if (res && res.success) {
          tempFilePath.value = res.filePath
        }
      }
    } catch (err) {
      console.warn('Could not determine original path or copy file:', err)
    }

    await nextTick()
    editableSheets.value = JSON.parse(JSON.stringify(sheets.value))
    isEditing.value = true
  }

  const cleanupTempFile = async () => {
    if (tempFilePath.value) {
      try {
        // @ts-ignore
        await window.electron.deleteFile(tempFilePath.value)
        tempFilePath.value = null
      } catch (err) {
        console.warn('Failed to cleanup temp file:', err)
      }
    }
  }

  return {
    workbook,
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
  }
}
