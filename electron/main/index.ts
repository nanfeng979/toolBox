import { app, BrowserWindow, shell, ipcMain, dialog, Menu, MenuItem, protocol, net } from 'electron'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { PDFDocument } from 'pdf-lib'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import fs from 'fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true // 允许使用 <webview> 标签
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // 这里的 ipcMain 处理逻辑可以放在 createWindow 外部或内部均可，由于 mainWindow 需要作为参数，暂时留在 app.whenReady 后

  // 开发环境加载 Vite dev server，生产环境加载打包文件
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

// 注册特权协议，必须在 app.ready 之前调用
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'local-resource',
    privileges: {
      secure: true,
      supportFetchAPI: true,
      bypassCSP: true,
      stream: true
    }
  }
])

app.whenReady().then(() => {
  // 注册本地文件协议，允许渲染进程访问本地资源
  protocol.handle('local-resource', (request) => {
    const url = request.url.replace('local-resource://', '')
    const decodedPath = decodeURIComponent(url)
    try {
      // 处理 Windows 盘符问题 (例如 /C:/Users...)
      let filePath = decodedPath
      if (process.platform === 'win32' && !/^[a-zA-Z]:/.test(filePath) && /^\/[a-zA-Z]:/.test(filePath)) {
        filePath = filePath.slice(1)
      }
      return net.fetch(pathToFileURL(filePath).toString())
    } catch (error) {
      console.error('Failed to fetch local resource:', error)
      return new Response('Not Found', { status: 404 })
    }
  })

  electronApp.setAppUserModelId('vue-project')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createWindow()

  // 处理插件选择
  ipcMain.handle('select-plugin', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory'],
      title: '选择插件目录'
    })

    if (canceled || filePaths.length === 0) {
      return null
    }

    const pluginPath = filePaths[0]
    const configPath = path.join(pluginPath, 'plugin.config.json')

    if (!fs.existsSync(configPath)) {
      throw new Error('该目录不包含有效的 plugin.config.json')
    }

    const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
    const mainFile = path.join(pluginPath, config.main)

    if (!fs.existsSync(mainFile)) {
      throw new Error(`主入口文件 ${config.main} 不存在`)
    }

    // 读取 main.vue 内容
    const mainContent = fs.readFileSync(mainFile, 'utf-8')

    // 如果不在 src/plugins/external 目录下，执行拷贝模拟安装
    const targetDir = path.join(app.getAppPath(), 'src/plugins/external', config.id)
    if (!pluginPath.includes(path.join('src', 'plugins', 'external')) && !fs.existsSync(targetDir)) {
      if (!fs.existsSync(path.dirname(targetDir))) {
        fs.mkdirSync(path.dirname(targetDir), { recursive: true })
      }
      // 简单地拷贝目录内容
      fs.cpSync(pluginPath, targetDir, { recursive: true })
    }

    return {
      config,
      mainContent
    }
  })

  // 扫描插件目录
  ipcMain.handle('scan-plugins', async () => {
    const pluginsRoot = path.join(app.getAppPath(), 'src/plugins')
    if (!fs.existsSync(pluginsRoot)) return []

    const pluginConfigs: any[] = []
    const categories = ['examples', 'external']

    for (const cat of categories) {
      const catPath = path.join(pluginsRoot, cat)
      if (fs.existsSync(catPath)) {
        const folders = fs.readdirSync(catPath)
        for (const folder of folders) {
          const configPath = path.join(catPath, folder, 'plugin.config.json')
          if (fs.existsSync(configPath)) {
            try {
              const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'))
              pluginConfigs.push(config)
            } catch (e) {
              console.error(`Failed to parse config for ${folder}`, e)
            }
          }
        }
      }
    }
    return pluginConfigs
  })

  // 删除插件文件夹
  ipcMain.handle('delete-plugin', async (_, pluginId: string, category: string) => {
    const pluginPath = path.join(app.getAppPath(), 'src/plugins', category, pluginId)
    if (fs.existsSync(pluginPath)) {
      fs.rmSync(pluginPath, { recursive: true, force: true })
      return true
    }
    return false
  })

  // 选择 PDF 文件
  ipcMain.handle('select-pdf-files', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
      title: '选择 PDF 文件'
    })
    if (canceled) return []
    return filePaths
  })

  // 合并 PDF
  ipcMain.handle('merge-pdfs', async (_, filePaths: string[]) => {
    try {
      if (!filePaths || filePaths.length === 0) return { success: false, error: 'No files selected' }

      const mergedPdf = await PDFDocument.create()
      
      for (const filePath of filePaths) {
        const fileBytes = fs.readFileSync(filePath)
        const pdf = await PDFDocument.load(fileBytes)
        const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices())
        copiedPages.forEach((page) => mergedPdf.addPage(page))
      }

      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow!, {
        filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
        title: '保存合并后的 PDF'
      })

      if (canceled || !filePath) return { success: false, error: 'Canceled' }

      const pdfBytes = await mergedPdf.save()
      fs.writeFileSync(filePath, pdfBytes)
      return { success: true, filePath }
    } catch (error) {
      console.error('Merge error:', error)
      return { success: false, error: String(error) }
    }
  })

  // 选择音频文件
  ipcMain.handle('select-audio-files', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio Files', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac'] }],
      title: '选择音频文件'
    })
    if (canceled) return []
    return filePaths.map(fp => ({
      path: fp,
      name: path.basename(fp)
    }))
  })

  // 选择音频文件夹并扫描
  ipcMain.handle('scan-audio-folder', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory'],
      title: '选择音频文件夹'
    })
    if (canceled || filePaths.length === 0) return []
    
    const folderPath = filePaths[0]
    const files = fs.readdirSync(folderPath)
    const audioExtensions = ['.mp3', '.wav', '.ogg', '.m4a', '.flac']
    
    return files
      .filter(f => audioExtensions.includes(path.extname(f).toLowerCase()))
      .map(f => ({
        path: path.join(folderPath, f),
        name: f
      }))
  })

  // 显示 Webview 上下文菜单
  ipcMain.on('show-webview-context-menu', (event, params) => {
    const menu = Menu.buildFromTemplate([
      { label: '后退', enabled: params.canGoBack, click: () => event.sender.send('webview-go-back') },
      { label: '前进', enabled: params.canGoForward, click: () => event.sender.send('webview-go-forward') },
      { label: '刷新', click: () => event.sender.send('webview-reload') },
      { type: 'separator' },
      { role: 'cut', label: '剪切' },
      { role: 'copy', label: '复制' },
      { role: 'paste', label: '粘贴' },
      { role: 'selectAll', label: '全选' },
      { type: 'separator' },
      { label: '检查', click: () => event.sender.send('webview-inspect', params) }
    ])
    const win = BrowserWindow.fromWebContents(event.sender)
    if (win) {
      menu.popup({ window: win })
    }
  })

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
