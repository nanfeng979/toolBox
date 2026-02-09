import { app, BrowserWindow, shell, ipcMain, dialog, Menu, protocol, net, nativeImage } from 'electron'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { PDFDocument } from 'pdf-lib'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import fs from 'fs'
import { spawn, ChildProcessWithoutNullStreams, ChildProcess } from 'child_process'
import * as pty from '@lydell/node-pty'
import { randomUUID } from 'crypto'
import iconv from 'iconv-lite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

let mainWindow: BrowserWindow | null = null

type CommandSession = {
  id: string
  process?: ChildProcessWithoutNullStreams
  ptyProcess?: pty.IPty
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

const getAppBasePath = () => app.getAppPath()

const resolveRelativeAppPath = (relativePath: string) => {
  const basePath = getAppBasePath()
  const target = path.resolve(basePath, relativePath)
  const relative = path.relative(basePath, target)
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Attempted to access path outside application directory')
  }
  return target
}

const ensureDirectory = (dirPath: string) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true })
  }
}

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

  try {
    if (session.ptyProcess) {
      session.ptyProcess.kill()
    }
  } catch (err) {
    console.warn('Failed to kill pty process', err)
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
    try {
      // 更加健壮的路径提取逻辑
      const url = new URL(request.url)
      // 提取路径部分。对于 local-resource://D:/path，hostname 是 D:，pathname 是 /path
      // 我们直接把协议头去掉，然后处理剩余部分
      let rawPath = request.url.slice('local-resource://'.length)
      
      // 去掉可能的多余斜杠（有些系统会变成 local-resource:///D:/...）
      while (rawPath.startsWith('/')) {
        rawPath = rawPath.slice(1)
      }

      const decodedPath = decodeURIComponent(rawPath)
      let filePath = decodedPath

      // 处理 Windows 盘符问题 (如果路径是 D:/path 但 decodedPath 现在是 D:/path，这很好)
      // 如果 decodedPath 是 /D:/path，我们需要去掉开头的 /
      if (process.platform === 'win32' && !/^[a-zA-Z]:/.test(filePath) && /^\/[a-zA-Z]:/.test(filePath)) {
        filePath = filePath.slice(1)
      }

      if (!fs.existsSync(filePath)) {
        console.error('File not found for local-resource:', filePath)
        return new Response('Not Found', { status: 404 })
      }

      return net.fetch(pathToFileURL(filePath).toString())
    } catch (error) {
      console.error('Failed to fetch local resource:', error)
      return new Response('Error', { status: 500 })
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

  // 通用文件保存
  ipcMain.handle('save-file', async (_, arrayBuffer: ArrayBuffer, fileName: string, fileExt: string) => {
    try {
      const extLower = fileExt.toLowerCase()
      const fileTypeMap: Record<string, { name: string; extensions: string[] }> = {
        pdf: { name: 'PDF Files', extensions: ['pdf'] },
        txt: { name: 'Text Files', extensions: ['txt'] },
        doc: { name: 'Word Documents', extensions: ['docx', 'doc'] },
        xls: { name: 'Excel Spreadsheets', extensions: ['xlsx', 'xls'] }
      }
      const fileType = fileTypeMap[extLower] || { name: 'Files', extensions: [extLower] }

      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow!, {
        defaultPath: fileName,
        filters: [fileType, { name: 'All Files', extensions: ['*'] }],
        title: '保存文件'
      })

      if (canceled || !filePath) return { success: false, error: 'Canceled' }

      const buffer = Buffer.from(arrayBuffer)
      fs.writeFileSync(filePath, buffer)
      return { success: true, filePath }
    } catch (error) {
      console.error('Save file error:', error)
      return { success: false, error: String(error) }
    }
  })

  // 将 ArrayBuffer 写入指定路径（用于覆盖原文件）
  ipcMain.handle('write-file-to-path', async (_, arrayBuffer: ArrayBuffer, targetPath: string) => {
    try {
      if (!targetPath) throw new Error('Target path required')
      const buffer = Buffer.from(arrayBuffer)
      fs.writeFileSync(targetPath, buffer)
      return { success: true, filePath: targetPath }
    } catch (error) {
      console.error('write-file-to-path error:', error)
      return { success: false, error: String(error) }
    }
  })

  // 列出指定目录文件
  ipcMain.handle('list-files', async (_, relativeDir: string, extensions?: string[]) => {
    try {
      const targetDir = resolveRelativeAppPath(relativeDir)
      ensureDirectory(targetDir)
      const extFilter = extensions?.map((ext) => ext.toLowerCase())

      const entries = fs.readdirSync(targetDir, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .filter((entry) => {
          if (!extFilter || extFilter.length === 0) return true
          const ext = path.extname(entry.name).toLowerCase()
          return extFilter.includes(ext)
        })
        .map((entry) => {
          const fullPath = path.join(targetDir, entry.name)
          const stats = fs.statSync(fullPath)
          return {
            name: entry.name,
            path: fullPath,
            relativePath: path.relative(getAppBasePath(), fullPath),
            size: stats.size,
            modifiedAt: stats.mtimeMs
          }
        })

      return { success: true, files: entries }
    } catch (error) {
      console.error('List files error:', error)
      return { success: false, error: String(error) }
    }
  })

  // 拷贝文件到指定目录
  ipcMain.handle('copy-file-to-dir', async (_, payload: { sourcePath: string; targetDir: string; preferredName?: string; overwrite?: boolean }) => {
    try {
      const { sourcePath, targetDir, preferredName, overwrite = false } = payload || {}
      if (!sourcePath || !fs.existsSync(sourcePath)) {
        throw new Error('Source file not found')
      }

      const destinationDir = resolveRelativeAppPath(targetDir)
      ensureDirectory(destinationDir)

      const originalName = preferredName || path.basename(sourcePath)
      const ext = path.extname(originalName)
      const nameWithoutExt = path.basename(originalName, ext)

      let finalName = originalName
      let destinationPath = path.join(destinationDir, finalName)

      if (!overwrite) {
        let counter = 1
        while (fs.existsSync(destinationPath)) {
          finalName = `${nameWithoutExt}_${Date.now()}_${counter}${ext}`
          destinationPath = path.join(destinationDir, finalName)
          counter += 1
        }
      }

      fs.copyFileSync(sourcePath, destinationPath)

      return {
        success: true,
        filePath: destinationPath,
        fileName: path.basename(destinationPath),
        relativePath: path.relative(getAppBasePath(), destinationPath)
      }
    } catch (error) {
      console.error('Copy file error:', error)
      return { success: false, error: String(error) }
    }
  })

  // 删除单个或多个文件
  ipcMain.handle('delete-file', async (_, payload: string | string[]) => {
    try {
      const paths = Array.isArray(payload) ? payload : [payload]
      for (const relativePath of paths) {
        if (!relativePath) continue
        try {
          const absolutePath = resolveRelativeAppPath(relativePath)
          if (fs.existsSync(absolutePath)) {
            // 使用 force: true 防止文件不存在报错，recursive: true 兼容文件夹
            // 使用异步 unlink 处理，避免阻塞主循环
            await fs.promises.rm(absolutePath, { force: true, recursive: true })
          }
        } catch (fileErr) {
          console.error(`Error deleting file ${relativePath}:`, fileErr)
        }
      }
      return { success: true }
    } catch (error) {
      console.error('Delete file error:', error)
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

  // 选择视频文件
  ipcMain.handle('select-video-files', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Video Files', extensions: ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'ts', 'mpg', 'mpeg', 'm4v', '3gp'] }],
      title: '选择视频文件'
    })
    if (canceled) return []
    return filePaths.map(fp => ({
      path: fp,
      name: path.basename(fp)
    }))
  })

  // 选择视频文件夹并扫描
  ipcMain.handle('scan-video-folder', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openDirectory'],
      title: '选择视频文件夹'
    })
    if (canceled || filePaths.length === 0) return []
    
    const folderPath = filePaths[0]
    const files = fs.readdirSync(folderPath)
    const videoExtensions = ['.mp4', '.mkv', '.avi', '.mov', '.wmv', '.flv', '.webm', '.ts', '.mpg', '.mpeg', '.m4v', '.3gp']
    
    return files
      .filter(f => videoExtensions.includes(path.extname(f).toLowerCase()))
      .map(f => ({
        path: path.join(folderPath, f),
        name: f
      }))
  })

  // 在系统中打开指定路径（使用默认关联程序）
  ipcMain.handle('open-path', async (_, targetPath: string) => {
    try {
      if (!targetPath) throw new Error('path required')
      // shell.openPath 返回空字符串表示成功
      const res = await shell.openPath(targetPath)
      return { success: true, result: res }
    } catch (error) {
      console.error('Open path error:', error)
      return { success: false, error: String(error) }
    }
  })

  // 检查文件是否存在
  ipcMain.handle('file-exists', async (_, filePath: string) => {
    try {
      return fs.existsSync(filePath)
    } catch {
      return false
    }
  })

  // 生成缩略图并保存到指定目录
  ipcMain.handle('save-thumbnail', async (_, payload: { sourcePath: string; targetDir: string }) => {
    try {
      const { sourcePath, targetDir } = payload
      if (!sourcePath || !fs.existsSync(sourcePath)) {
        throw new Error('Source file not found')
      }

      const destinationDir = resolveRelativeAppPath(targetDir)
      ensureDirectory(destinationDir)

      const img = nativeImage.createFromPath(sourcePath)
      if (img.isEmpty()) {
        throw new Error('Failed to load image')
      }

      // 缩放，保持比例，宽度设为 240 (缩略图展示够用了)
      const thumbnail = img.resize({ width: 240, height: 240, quality: 'good' })
      
      const fileName = `thumb_${Date.now()}_${path.basename(sourcePath)}.jpg`
      const destinationPath = path.join(destinationDir, fileName)

      fs.writeFileSync(destinationPath, thumbnail.toJPEG(80))

      return {
        success: true,
        thumbPath: destinationPath,
        relativePath: path.relative(getAppBasePath(), destinationPath)
      }
    } catch (error) {
      console.error('Save thumbnail error:', error)
      return { success: false, error: String(error) }
    }
  })

  // 运行终端命令（支持实时输出和管理员模式）
  ipcMain.handle('run-command', async (event, options: { command: string; asAdmin?: boolean; cwd?: string; env?: Record<string, string>; cols?: number; rows?: number }) => {
    const { command, asAdmin = false, cwd, env, cols = 80, rows = 24 } = options || {}
    if (!command && !asAdmin) { // 如果是 admin 模式，可能不需要立即传入 command，或者 command 就是启动 shell
      // Allow empty command if we just want a shell
    }

    const id = randomUUID()
    const webContentsId = event.sender.id

    // 非管理员，使用 node-pty
    if (!asAdmin || process.platform !== 'win32') {
      const shell = process.platform === 'win32' ? 'powershell.exe' : 'bash'
      
      const ptyProcess = pty.spawn(shell, [], {
        name: 'xterm-color',
        cols: cols,
        rows: rows,
        cwd: cwd || process.cwd(),
        env: { ...process.env, ...env }
      })

      const session: CommandSession = {
        id,
        ptyProcess,
        webContentsId,
        asAdmin: false,
      }

      commandSessions.set(id, session)

      ptyProcess.onData((data) => {
        sendToRenderer(webContentsId, 'command-output', { id, data })
      })

      ptyProcess.onExit(({ exitCode, signal }) => {
        sendToRenderer(webContentsId, 'command-exit', { id, code: exitCode, signal })
        cleanupSession(id)
      })

      // 如果有初始命令，写入它
      if (command && command.trim()) {
        ptyProcess.write(`${command}\r`)
      }

      return { id, mode: 'pty' }
    }

    // Windows 管理员模式：保留原有的逻辑，或者尝试适配？
    // 目前 node-pty 并不好支持 RunAs，所以管理员模式暂且保留原有逻辑，但尽量统一接口
    // 或者如果用户明确想要 PTY，管理员模式可能需要另想办法（比如用 gsudo 之类的，但那需要外部依赖）
    // 为了不破坏现有功能且由于 node-pty 限制，管理员模式先维持原样，但在 session 中标记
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

    if (session.ptyProcess) {
      session.ptyProcess.kill()
    }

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

  ipcMain.handle('write-to-command', async (_event, id: string, data: string) => {
    const session = commandSessions.get(id)
    if (!session) return false

    if (session.ptyProcess) {
      session.ptyProcess.write(data)
      return true
    }

    if (!session.process || session.process.killed) return false

    try {
      session.process.stdin.write(data)
      return true
    } catch (err) {
      console.error('Failed to write to command stdin', err)
      return false
    }
  })

  ipcMain.handle('resize-command', async (_event, id: string, cols: number, rows: number) => {
    const session = commandSessions.get(id)
    if (session && session.ptyProcess) {
      try {
        session.ptyProcess.resize(cols, rows)
        return true
      } catch (err) {
        console.error('Failed to resize pty', err)
        return false
      }
    }
    return false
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
