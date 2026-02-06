<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

const props = defineProps<{
  config: any
}>()

const electron = (window as any).electron
const terminalRef = ref<HTMLElement | null>(null)
const runningId = ref<string | null>(null)

let term: Terminal | null = null
let fitAddon: FitAddon | null = null
let offOutput: (() => void) | null = null
let offExit: (() => void) | null = null

const initTerminal = () => {
  term = new Terminal({
    cursorBlink: true,
    fontSize: 14,
    fontFamily: "'Consolas', 'Monaco', 'Courier New', monospace",
    theme: {
      background: '#1e1e1e',
      foreground: '#cccccc',
    }
  })

  fitAddon = new FitAddon()
  term.loadAddon(fitAddon)

  if (terminalRef.value) {
    term.open(terminalRef.value)
    fitAddon.fit()
  }

  // 处理输入
  term.onData((data) => {
    if (runningId.value && electron?.writeToCommand) {
      electron.writeToCommand(runningId.value, data)
    }
  })

  // 监听窗口大小变化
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

const startTerminal = async () => {
  if (!electron?.runCommand || !term) return

  try {
    const res = await electron.runCommand({
      command: '', // node-pty 会自动启动 shell
      asAdmin: false,
      cols: term.cols,
      rows: term.rows
    })
    
    if (res?.id) {
      runningId.value = res.id
      term.writeln('--- PowerShell 会话已启动 ---')
    }
  } catch (err: any) {
    term.writeln(`\r\n[Error] 无法启动终端: ${err.message}`)
  }
}

const stopTerminal = async () => {
  if (runningId.value && electron?.stopCommand) {
    await electron.stopCommand(runningId.value)
    runningId.value = null
  }
}

const clearTerminal = () => {
  term?.clear()
}

onMounted(() => {
  initTerminal()

  if (electron?.onCommandOutput) {
    offOutput = electron.onCommandOutput((payload: any) => {
      if (payload.id === runningId.value) {
        term?.write(payload.data)
      }
    })
  }

  if (electron?.onCommandExit) {
    offExit = electron.onCommandExit((payload: any) => {
      if (payload.id === runningId.value) {
        term?.writeln(`\r\n[Process exited with code ${payload.code}]`)
        runningId.value = null
      }
    })
  }

  startTerminal()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  stopTerminal()
  if (offOutput) offOutput()
  if (offExit) offExit()
  term?.dispose()
})
</script>

<template>
  <div class="powershell-terminal">
    <div class="terminal-wrapper">
      <div ref="terminalRef" class="xterm-container"></div>
    </div>
    
    <div class="terminal-toolbar">
      <el-button size="small" type="danger" @click="stopTerminal" :disabled="!runningId">终止会话</el-button>
      <el-button size="small" type="primary" @click="startTerminal" :disabled="!!runningId">重新启动</el-button>
      <el-button size="small" @click="clearTerminal">清空屏幕</el-button>
    </div>
  </div>
</template>

<style scoped>
.powershell-terminal {
  display: flex;
  flex-direction: column;
  height: 100%;
  background-color: #1e1e1e;
}

.terminal-wrapper {
  flex: 1;
  overflow: hidden;
  padding: 8px;
}

.xterm-container {
  height: 100%;
}

.terminal-toolbar {
  padding: 8px 12px;
  background-color: #252526;
  border-top: 1px solid #333;
  display: flex;
  gap: 8px;
}
</style>

<style scoped>
.powershell-terminal {
  display: flex;
  flex-direction: column;
  height: 100%;
  background-color: #1e1e1e;
  color: #cccccc;
  font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
}

.terminal-container {
  flex: 1;
  overflow: hidden;
  padding: 10px;
  display: flex;
  flex-direction: column;
  cursor: text;
}

.output-area {
  flex: 1;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

.output-text {
  margin: 0;
  font-family: inherit;
  font-size: 14px;
}

.input-line {
  display: flex;
  align-items: center;
  font-size: 14px;
  margin-top: 4px;
}

.prompt {
  color: #00ff00;
  margin-right: 8px;
  user-select: none;
}

.terminal-input {
  background: transparent;
  border: none;
  color: inherit;
  font-family: inherit;
  font-size: 14px;
  flex: 1;
  outline: none;
  padding: 0;
}

.cursor {
  animation: blink 1s step-end infinite;
  margin-left: -1px;
}

@keyframes blink {
  50% { opacity: 0; }
}

.terminal-toolbar {
  padding: 8px 12px;
  background-color: #2d2d2d;
  display: flex;
  gap: 10px;
  border-top: 1px solid #3d3d3d;
}

/* 隐藏滚动条但保留功能 */
.output-area::-webkit-scrollbar {
  width: 8px;
}

.output-area::-webkit-scrollbar-track {
  background: #1e1e1e;
}

.output-area::-webkit-scrollbar-thumb {
  background: #3d3d3d;
  border-radius: 4px;
}

.output-area::-webkit-scrollbar-thumb:hover {
  background: #4d4d4d;
}
</style>
