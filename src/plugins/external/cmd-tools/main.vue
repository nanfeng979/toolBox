<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

const electron = (window as any).electron

// 移除command变量，终端直接交互
const runningId = ref<string | null>(null)
const runningMode = ref<'standard' | 'elevated' | null>(null)
const isAdmin = ref(false)
const terminalRef = ref<HTMLElement | null>(null)

let term: Terminal | null = null
let fitAddon: FitAddon | null = null
let offOutput: (() => void) | null = null
let offExit: (() => void) | null = null

const presets = [
  { label: '持续 Ping 本机', command: 'ping -t 127.0.0.1' },
  { label: '持续 Ping 公网', command: 'ping -t 114.114.114.114' },
  { label: '刷新 DNS', command: 'ipconfig /flushdns' },
  { label: '查看网络配置', command: 'ipconfig /all' },
  { label: '路由表', command: 'route print' },
  { label: '查看端口', command: (navigator.userAgent.includes('Windows') || (typeof process !== 'undefined' && process.platform === 'win32')) ? 'netstat -ano' : 'ss -tunlp 2>/dev/null || lsof -i -P -n' },
  { 
    label: '查看当前 IP',
    command: (navigator.userAgent.includes('Windows') || (typeof process !== 'undefined' && process.platform === 'win32'))
      ? "Get-NetIPConfiguration | Where-Object { $_.IPv4Address -ne $null -and $_.IPv4DefaultGateway -ne $null } | Select-Object InterfaceAlias,@{Name=\"IPv4\";Expression={$_.IPv4Address.IPAddress}},@{Name=\"Gateway\";Expression={$_.IPv4DefaultGateway.NextHop}}"
      : 'ip -4 addr || ifconfig'
  },
]

const isRunning = computed(() => !!runningId.value)
const statusText = computed(() => {
  if (!runningId.value) return '空闲'
  return runningMode.value === 'elevated' ? '运行中（管理员）' : '运行中'
})

const initTerminal = () => {
  term = new Terminal({
    cursorBlink: true,
    fontSize: 14,
    fontFamily: "'Consolas', 'Monaco', 'Courier New', monospace",
    theme: {
      background: '#1e1e1e',
      foreground: '#cccccc',
    },
    convertEol: true
  })

  fitAddon = new FitAddon()
  term.loadAddon(fitAddon)

  if (terminalRef.value) {
    term.open(terminalRef.value)
    fitAddon.fit()
  }

  // 拦截 Ctrl+C：如果有选中文本则复制到剪贴板并阻止发送中断
  term.attachCustomKeyEventHandler((e: KeyboardEvent) => {
    const isMac = navigator.platform.toLowerCase().includes('mac')
    const ctrlPressed = isMac ? e.metaKey : e.ctrlKey
    if (ctrlPressed && (e.key === 'c' || e.key === 'C')) {
      const selection = term?.getSelection() || ''
      if (selection && selection.length > 0) {
        e.preventDefault()
        // 使用 Clipboard API，若不可用则使用 textarea 回退
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(selection).catch(() => {})
        } else {
          const ta = document.createElement('textarea')
          ta.value = selection
          // 隐藏 textarea，避免打断布局
          ta.style.position = 'fixed'
          ta.style.left = '-9999px'
          document.body.appendChild(ta)
          ta.select()
          try { document.execCommand('copy') } catch {}
          document.body.removeChild(ta)
        }
        return false
      }
    }
    return true
  })

  // 处理输入
  term.onData((data) => {
    if (runningId.value && electron?.writeToCommand) {
      electron.writeToCommand(runningId.value, data)
    }
  })

  window.addEventListener('resize', handleResize)
}

const handleResize = () => {
  if (fitAddon && term) {
    fitAddon.fit()
    if (runningId.value && electron?.resizeCommand) {
      electron.resizeCommand(runningId.value, term.cols, term.rows)
    }
  }
}

const clearOutput = () => {
  term?.clear()
}

const stopCommand = async () => {
  if (!runningId.value || !electron?.stopCommand) return
  try {
    await electron.stopCommand(runningId.value)
  } finally {
    runningId.value = null
    runningMode.value = null
  }
}

// 发送中断（Ctrl+C）到当前会话，适用于 ping -t 等需要中断的命令
const interruptCommand = async () => {
  if (!runningId.value) return
  if (runningMode.value === 'elevated') {
    term?.writeln('\r\n\x1b[33m[warn] 管理员模式下可能无法发送中断\x1b[0m')
  }

  if (electron?.writeToCommand) {
    // \'\x03\' 是 Ctrl+C
    electron.writeToCommand(runningId.value, '\x03')
    term?.writeln('\r\n\x1b[33m[signal] 已发送中断 (Ctrl+C)\x1b[0m')
  } else {
    term?.writeln('\r\n\x1b[31m[error] 无法发送中断，接口不存在\x1b[0m')
  }
}

const runCommand = async (presetCommand?: string) => {
  if (!electron?.runCommand || !term) {
    term?.writeln('\x1b[31m[error] 接口不可用\x1b[0m')
    return
  }

  if (isRunning.value) {
    // 直接写入命令到当前终端
    if (presetCommand && runningId.value && electron?.writeToCommand) {
      electron.writeToCommand(runningId.value, presetCommand + '\r')
    }
    return
  }

  // 启动新终端会话
  term.write('\x1b[2J\x1b[H')
  term.writeln(`\x1b[32m[终端已启动，可直接交互]\x1b[0m`)
  try {
    const res = await electron.runCommand({ 
      command: '', // 空命令，直接进入 shell
      asAdmin: isAdmin.value,
      cols: term.cols,
      rows: term.rows
    })
    runningId.value = res?.id || null
    runningMode.value = res?.mode === 'elevated' ? 'elevated' : 'standard'
    if (!runningId.value) {
      term.writeln('\x1b[31m[error] 无法启动终端\x1b[0m')
    }
    // 如果有预设命令，自动写入
    if (presetCommand && runningId.value && electron?.writeToCommand) {
      setTimeout(() => {
        term?.writeln(`\x1b[36m> ${presetCommand}\x1b[0m`)
        electron.writeToCommand(runningId.value, presetCommand + '\r')
      }, 300)
    }
  } catch (err: any) {
    term.writeln(`\x1b[31m[error] ${err?.message || err}\x1b[0m`)
    runningId.value = null
    runningMode.value = null
  }
}

// 根据平台执行端口查看命令
const checkPorts = async () => {
  const isWin = navigator.userAgent.includes('Windows') || process.platform === 'win32'
  const cmd = isWin ? 'netstat -ano' : 'ss -tunlp 2>/dev/null || lsof -i -P -n'
  // 复用 runCommand：如果已经运行则直接发送命令，否则启动终端并执行
  await runCommand(cmd)
}

onMounted(() => {
  initTerminal()

  if (electron?.onCommandOutput) {
    offOutput = electron.onCommandOutput((payload: any) => {
      if (!payload || payload.id !== runningId.value) return
      term?.write(payload.data)
    })
  }

  if (electron?.onCommandExit) {
    offExit = electron.onCommandExit((payload: any) => {
      if (!payload || payload.id !== runningId.value) return
      if (payload.aborted) {
        term?.writeln('\r\n\x1b[33m[stopped] 已手动终止\x1b[0m')
      } else {
        const codeText = payload.code !== undefined ? `退出码 ${payload.code}` : '已结束'
        term?.writeln(`\r\n\x1b[34m[exit] ${codeText}\x1b[0m`)
      }
      runningId.value = null
      runningMode.value = null
    })
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  offOutput?.()
  offExit?.()
  if (runningId.value) {
    stopCommand()
  }
  term?.dispose()
})
</script>

<template>
  <div class="cmd-tools">
    <div class="toolbar">
      <div class="title">
        <span class="name">命令工具箱</span>
        <span class="status" :class="{ active: isRunning }">{{ statusText }}</span>
      </div>
      <div class="actions">
        <label class="checkbox">
          <input type="checkbox" v-model="isAdmin" /> 管理员
        </label>
        <button
          class="primary"
          v-if="!isRunning"
          @click="runCommand()"
        >启动终端</button>
        <button
          class="primary danger"
          v-else
          @click="stopCommand"
        >关闭终端</button>
        <button :disabled="!isRunning" @click="interruptCommand">中断终端</button>
        <button @click="clearOutput">清屏</button>

      </div>
    </div>



    <div class="presets">
      <span class="hint">快速命令：</span>
      <div class="preset-buttons">
        <button
          v-for="item in presets"
          :key="item.label"
          @click="runCommand(item.command)"
          :disabled="!isRunning"
        >
          {{ item.label }}
        </button>
      </div>
    </div>

    <div class="terminal-container">
      <div ref="terminalRef" class="xterm-view"></div>
    </div>

    <div class="footnote">
      说明：管理员模式会弹出 UAC 确认。持续命令可用“停止”中断。
    </div>
  </div>
</template>

<style scoped>
.cmd-tools {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #1e1e1e;
  color: #cccccc;
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-bottom: 1px solid #333;
  background: #252526;
}

.title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: bold;
}

.status {
  font-size: 11px;
  color: #aaa;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid #444;
}

.status.active {
  color: #007acc;
  border-color: #007acc;
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

button {
  background: #333;
  color: #ccc;
  border: 1px solid #444;
  padding: 4px 10px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 13px;
}

button:hover:enabled {
  background: #444;
}

button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

button.primary {
  background: #007acc;
  color: white;
  border: none;
}

button.primary.danger {
  background: #d32f2f;
  color: #fff;
}
button.primary.danger:hover:enabled {
  background: #b71c1c;
}

button.primary:hover:enabled {
  background: #0062a3;
}

.checkbox {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #ccc;
}

.input-area {
  padding: 8px 12px;
}

textarea {
  width: 100%;
  background: #2d2d2d;
  color: #eee;
  border: 1px solid #444;
  border-radius: 4px;
  padding: 6px;
  font-family: 'Consolas', 'Cascadia Mono', monospace;
  resize: vertical;
  font-size: 13px;
}

.presets {
  padding: 0 12px 8px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.preset-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.hint {
  font-size: 12px;
  color: #888;
}

.terminal-container {
  flex: 1;
  margin: 0 12px;
  background: #1e1e1e;
  border-radius: 4px;
  overflow: hidden;
  border: 1px solid #333;
}

.xterm-view {
  height: 100%;
  padding: 4px;
}

.footnote {
  padding: 8px 12px;
  font-size: 11px;
  color: #777;
}
</style>
