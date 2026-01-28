import { app, BrowserWindow, shell, ipcMain, dialog, Menu, MenuItem, protocol, net } from 'electron'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { PDFDocument } from 'pdf-lib'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import fs from 'fs'
import { spawn, ChildProcessWithoutNullStreams, ChildProcess } from 'child_process'
import { randomUUID } from 'crypto'
import iconv from 'iconv-lite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null

type CommandSession = {
  id: string
  process?: ChildProcessWithoutNullStreams
  adminRunner?: ChildProcess
  adminPid?: number
  logPath?: string
  watcher?: fs.FSWatcher
  logOffset?: number
  webContentsId: number
  asAdmin?: boolean
}

const commandSessions = new Map<string, CommandSession>()

const WINDOWS_OEM_ENCODING = 'cp936' as BufferEncoding

const decodeBuffer = (chunk: Buffer, encoding: BufferEncoding) => iconv.decode(chunk, encoding)

const sendToRenderer = (webContentsId: number, channel: string, payload: any) => {
  const win = BrowserWindow.fromId(webContentsId)
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload)
  }
}

const cleanupSession = (id: string) => {
  const session = commandSessions.get(id)
  if (!session) return

  try {
    session.watcher?.close()
  } catch (err) {
    console.warn('Failed to close watcher', err)
  }

  if (session.logPath && fs.existsSync(session.logPath)) {
    fs.rm(session.logPath, { force: true }, () => {})
  }

  commandSessions.delete(id)
}

const tailLogFile = (sessionId: string, logPath: string, webContentsId: number, encoding: BufferEncoding) => {
  let position = 0

  const readNew = () => {
    fs.stat(logPath, (err, stats) => {
      if (err) return
      if (stats.size > position) {
        const stream = fs.createReadStream(logPath, { start: position, end: stats.size - 1 })
        stream.on('data', (chunk) => {
          const bufferChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
          const text = iconv.decode(bufferChunk, encoding)
          sendToRenderer(webContentsId, 'command-output', {
            id: sessionId,
            data: text,
          })
        })
        stream.on('end', () => {
          position = stats.size
        })
      }
    })
  }

  const watcher = fs.watch(logPath, (eventType) => {
    if (eventType === 'change') {
      readNew()
    }
  })

  // Prime the reader
  readNew()
  return watcher
}

const escapeForPS = (input: string) => input.replace(/'/g, "''")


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

  // 图片转 PDF
  ipcMain.handle('generate-image-pdf', async (_, payload: { images: string[]; outputName: string }) => {
    try {
      const { images, outputName } = payload
      if (!images || images.length === 0) return { success: false, error: 'No images provided' }

      const pdfDoc = await PDFDocument.create()

      for (const imagePath of images) {
        const imageBytes = fs.readFileSync(imagePath)
        let image
        const ext = path.extname(imagePath).toLowerCase()
        
        if (ext === '.png') {
          image = await pdfDoc.embedPng(imageBytes)
        } else if (['.jpg', '.jpeg'].includes(ext)) {
          image = await pdfDoc.embedJpg(imageBytes)
        } else {
          console.warn(`Unsupported image format: ${ext}`)
          continue
        }

        const page = pdfDoc.addPage([image.width, image.height])
        page.drawImage(image, {
          x: 0,
          y: 0,
          width: image.width,
          height: image.height,
        })
      }

      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow!, {
        defaultPath: outputName,
        filters: [{ name: 'PDF Files', extensions: ['pdf'] }],
        title: '保存生成的 PDF'
      })

      if (canceled || !filePath) return { success: false, error: 'Canceled' }

      const pdfBytes = await pdfDoc.save()
      fs.writeFileSync(filePath, pdfBytes)
      return { success: true, filePath }
    } catch (error) {
      console.error('Generate image PDF error:', error)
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

  // 运行终端命令（支持实时输出和管理员模式）
  ipcMain.handle('run-command', async (event, options: { command: string; asAdmin?: boolean; cwd?: string; env?: Record<string, string> }) => {
    const { command, asAdmin = false, cwd, env } = options || {}
    if (!command || !command.trim()) {
      throw new Error('Command is required')
    }

    const id = randomUUID()
    const webContentsId = event.sender.id

    // 非管理员，直接使用 spawn 并实时透传输出
    if (!asAdmin || process.platform !== 'win32') {
      const child = spawn(command, {
        shell: true,
        windowsHide: true,
        cwd,
        env: { ...process.env, ...env },
      })

      const session: CommandSession = {
        id,
        process: child,
        webContentsId,
        asAdmin,
      }

      commandSessions.set(id, session)

      child.stdout.on('data', (data) => {
        const bufferChunk = Buffer.isBuffer(data) ? data : Buffer.from(data)
        const text = decodeBuffer(bufferChunk, WINDOWS_OEM_ENCODING)
        sendToRenderer(webContentsId, 'command-output', { id, data: text })
      })

      child.stderr.on('data', (data) => {
        const bufferChunk = Buffer.isBuffer(data) ? data : Buffer.from(data)
        const text = decodeBuffer(bufferChunk, WINDOWS_OEM_ENCODING)
        sendToRenderer(webContentsId, 'command-output', { id, data: text })
      })

      child.on('error', (err) => {
        sendToRenderer(webContentsId, 'command-output', { id, data: `[error] ${err.message}\n` })
        sendToRenderer(webContentsId, 'command-exit', { id, code: -1, signal: undefined })
        cleanupSession(id)
      })

      child.on('close', (code, signal) => {
        sendToRenderer(webContentsId, 'command-exit', { id, code, signal })
        cleanupSession(id)
      })

      return { id, mode: 'standard' }
    }

    // Windows 管理员模式：使用 RunAs + Tee-Object 将输出重定向到可监控的日志文件
    const logPath = path.join(app.getPath('temp'), `cmd-${Date.now()}-${Math.random().toString(16).slice(2)}.log`)
    fs.writeFileSync(logPath, '')
    const escapedLog = escapeForPS(logPath)
    const encoded = Buffer.from(`& { ${command} } 2>&1 | Tee-Object -FilePath '${escapedLog}' -Append`, 'utf16le').toString('base64')

    const launchScript = `
$args = "-NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}"
try {
  $proc = Start-Process -FilePath "powershell.exe" -Verb RunAs -ArgumentList $args -WindowStyle Hidden -PassThru
  if ($proc) {
    Write-Output $proc.Id
    # 轮询进程状态而不是使用 Wait-Process（避免权限问题）
    while ($true) {
      Start-Sleep -Milliseconds 500
      $running = Get-Process -Id $proc.Id -ErrorAction SilentlyContinue
      if (-not $running) { break }
    }
  } else {
    Write-Output 0
  }
} catch {
  Write-Output 0
}
    `.trim()

    const runner = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', launchScript], {
      windowsHide: true,
    })

    const session: CommandSession = {
      id,
      adminRunner: runner,
      webContentsId,
      asAdmin,
      logPath,
      logOffset: 0,
    }

    commandSessions.set(id, session)

    runner.stdout.on('data', (chunk) => {
      const text = chunk.toString().trim()
      const maybePid = parseInt(text, 10)
      if (!Number.isNaN(maybePid)) {
        session.adminPid = maybePid
      }
    })

    runner.stderr.on('data', (chunk) => {
      sendToRenderer(webContentsId, 'command-output', { id, data: chunk.toString() })
    })

    // 监控日志文件的新增内容，并推送到渲染进程
    session.watcher = tailLogFile(id, logPath, webContentsId, 'utf16le')

    runner.on('error', (err) => {
      sendToRenderer(webContentsId, 'command-output', { id, data: `[admin error] ${err.message}\n` })
      sendToRenderer(webContentsId, 'command-exit', { id, code: -1, signal: undefined })
      cleanupSession(id)
    })

    runner.on('close', (code, signal) => {
      sendToRenderer(webContentsId, 'command-exit', { id, code, signal, adminPid: session.adminPid })
      cleanupSession(id)
    })

    return { id, mode: 'elevated' }
  })

  ipcMain.handle('stop-command', async (_event, id: string) => {
    const session = commandSessions.get(id)
    if (!session) return false

    if (session.process && !session.process.killed) {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/PID', String(session.process.pid), '/T', '/F'], { windowsHide: true })
      } else {
        session.process.kill('SIGTERM')
      }
    }

    if (session.adminPid) {
      spawn('taskkill', ['/PID', String(session.adminPid), '/T', '/F'], { windowsHide: true })
    }

    if (session.adminRunner && !session.adminRunner.killed) {
      session.adminRunner.kill('SIGTERM')
    }

    sendToRenderer(session.webContentsId, 'command-exit', { id, aborted: true })
    cleanupSession(id)
    return true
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
