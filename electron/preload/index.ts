import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', {
      ...electronAPI,
      selectPlugin: () => ipcRenderer.invoke('select-plugin'),
      scanPlugins: () => ipcRenderer.invoke('scan-plugins'),
      deletePlugin: (id: string, category: string) => ipcRenderer.invoke('delete-plugin', id, category),
      selectPdfFiles: () => ipcRenderer.invoke('select-pdf-files'),
      mergePdfs: (filePaths: string[]) => ipcRenderer.invoke('merge-pdfs', filePaths),
      saveFile: async (blob: Blob, fileName: string, fileExt: string) => {
        const arrayBuffer = await blob.arrayBuffer()
        return ipcRenderer.invoke('save-file', arrayBuffer, fileName, fileExt)
      },
      writeFileToPath: (arrayBuffer: ArrayBuffer, targetPath: string) => ipcRenderer.invoke('write-file-to-path', arrayBuffer, targetPath),
      listFiles: (relativeDir: string, extensions?: string[]) => ipcRenderer.invoke('list-files', relativeDir, extensions),
      copyFileToDir: (payload: { sourcePath: string; targetDir: string; preferredName?: string; overwrite?: boolean }) => ipcRenderer.invoke('copy-file-to-dir', payload),
      deleteFile: (relativeFilePath: string) => ipcRenderer.invoke('delete-file', relativeFilePath),
      selectAudioFiles: () => ipcRenderer.invoke('select-audio-files'),
      scanAudioFolder: () => ipcRenderer.invoke('scan-audio-folder'),
      selectVideoFiles: () => ipcRenderer.invoke('select-video-files'),
      scanVideoFolder: () => ipcRenderer.invoke('scan-video-folder'),
      openPath: (targetPath: string) => ipcRenderer.invoke('open-path', targetPath),
      fileExists: (filePath: string) => ipcRenderer.invoke('file-exists', filePath),
      saveThumbnail: (payload: { sourcePath: string; targetDir: string }) => ipcRenderer.invoke('save-thumbnail', payload),
      runCommand: (options: { command: string; asAdmin?: boolean; cwd?: string; env?: Record<string, string>; cols?: number; rows?: number }) => ipcRenderer.invoke('run-command', options),
      stopCommand: (id: string) => ipcRenderer.invoke('stop-command', id),
      writeToCommand: (id: string, data: string) => ipcRenderer.invoke('write-to-command', id, data),
      resizeCommand: (id: string, cols: number, rows: number) => ipcRenderer.invoke('resize-command', id, cols, rows),
      onCommandOutput: (callback: (payload: any) => void) => {
        const listener = (_event: any, payload: any) => callback(payload)
        ipcRenderer.on('command-output', listener)
        return () => ipcRenderer.removeListener('command-output', listener)
      },
      onCommandExit: (callback: (payload: any) => void) => {
        const listener = (_event: any, payload: any) => callback(payload)
        ipcRenderer.on('command-exit', listener)
        return () => ipcRenderer.removeListener('command-exit', listener)
      },
      getPathForFile: (file: File) => webUtils.getPathForFile(file)
    })
  } catch (error) {
    console.error(error)
  }
} else {
  throw new Error('Context isolation must be enabled')
}
