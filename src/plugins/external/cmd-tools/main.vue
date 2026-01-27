<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const electron = (window as any).electron

const command = ref('ping -t 127.0.0.1')
const output = ref('')
const runningId = ref<string | null>(null)
const runningMode = ref<'standard' | 'elevated' | null>(null)
const isAdmin = ref(false)
const terminalRef = ref<HTMLElement | null>(null)

const presets = [
  { label: '持续 Ping 本机', command: 'ping -t 127.0.0.1' },
  { label: '持续 Ping 公网', command: 'ping -t 114.114.114.114' },
  { label: '刷新 DNS', command: 'ipconfig /flushdns' },
  { label: '查看网络配置', command: 'ipconfig /all' },
  { label: '路由表', command: 'route print' },
]

const isRunning = computed(() => !!runningId.value)
const statusText = computed(() => {
  if (!runningId.value) return '空闲'
  return runningMode.value === 'elevated' ? '运行中（管理员）' : '运行中'
})

const appendOutput = (text: string) => {
  output.value += text
  nextTick(() => {
    const el = terminalRef.value
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  })
}

const clearOutput = () => {
  output.value = ''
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

const runCommand = async (presetCommand?: string) => {
  if (!electron?.runCommand) {
    appendOutput('[error] 渲染进程未暴露 runCommand 接口\n')
    return
  }

  if (isRunning.value) {
    await stopCommand()
  }

  const cmd = presetCommand || command.value
  if (!cmd.trim()) return

  clearOutput()
  appendOutput(`[start] ${cmd}\n`)

  try {
    const res = await electron.runCommand({ command: cmd, asAdmin: isAdmin.value })
    runningId.value = res?.id || null
    runningMode.value = res?.mode === 'elevated' ? 'elevated' : 'standard'
    if (!runningId.value) {
      appendOutput('[error] 无法启动命令\n')
    }
  } catch (err: any) {
    appendOutput(`[error] ${err?.message || err}\n`)
    runningId.value = null
    runningMode.value = null
  }
}

let offOutput: (() => void) | null = null
let offExit: (() => void) | null = null

onMounted(() => {
  if (electron?.onCommandOutput) {
    offOutput = electron.onCommandOutput((payload: any) => {
      if (!payload || payload.id !== runningId.value) return
      if (typeof payload.data === 'string') {
        appendOutput(payload.data)
      }
    })
  }

  if (electron?.onCommandExit) {
    offExit = electron.onCommandExit((payload: any) => {
      if (!payload || payload.id !== runningId.value) return
      if (payload.aborted) {
        appendOutput('\n[stopped] 已手动终止\n')
      } else {
        const codeText = payload.code !== undefined ? `退出码 ${payload.code}` : '已结束'
        appendOutput(`\n[exit] ${codeText}\n`)
      }
      runningId.value = null
      runningMode.value = null
    })
  }
})

onBeforeUnmount(() => {
  offOutput?.()
  offExit?.()
  if (runningId.value) {
    stopCommand()
  }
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
        <button class="primary" :disabled="isRunning || !command.trim()" @click="runCommand()">运行</button>
        <button :disabled="!isRunning" @click="stopCommand">停止</button>
        <button @click="clearOutput">清屏</button>
      </div>
    </div>

    <div class="input-area">
      <textarea v-model="command" rows="3" placeholder="输入要执行的命令，例如：ping -t 8.8.8.8"></textarea>
    </div>

    <div class="presets">
      <span class="hint">快速命令：</span>
      <div class="preset-buttons">
        <button
          v-for="item in presets"
          :key="item.label"
          @click="runCommand(item.command)"
          :disabled="isRunning"
        >
          {{ item.label }}
        </button>
      </div>
    </div>

    <div class="terminal" ref="terminalRef">
      <pre>{{ output || '等待执行，输出将显示在这里…' }}</pre>
    </div>

    <div class="footnote">
      说明：管理员模式会弹出 UAC 确认，输出通过文件转发到面板。持续命令（如 ping -t）可用“停止”中断。
    </div>
  </div>
</template>

<style scoped>
.cmd-tools {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px;
  border-bottom: 1px solid var(--vscode-panel-border);
  background: var(--vscode-titleBar-activeBackground);
}

.title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: bold;
}

.status {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid var(--vscode-panel-border);
}

.status.active {
  color: var(--vscode-textLink-foreground);
  border-color: var(--vscode-textLink-foreground);
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

button {
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
  border: 1px solid var(--vscode-button-border, transparent);
  padding: 6px 10px;
  border-radius: 4px;
  cursor: pointer;
  transition: background 0.2s ease;
}

button:hover:enabled {
  background: var(--vscode-button-secondaryHoverBackground, #3a3d41);
}

button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

button.primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}

.checkbox {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.input-area {
  padding: 10px;
}

textarea {
  width: 100%;
  min-height: 72px;
  background: var(--vscode-editor-background);
  color: var(--vscode-editor-foreground);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  padding: 8px;
  font-family: 'Consolas', 'Cascadia Mono', monospace;
  resize: vertical;
}

.presets {
  padding: 0 10px 10px;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.preset-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.hint {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}

.terminal {
  flex: 1;
  border-top: 1px solid var(--vscode-panel-border);
  border-bottom: 1px solid var(--vscode-panel-border);
  margin: 0 10px;
  padding: 10px;
  background: #1e1e1e;
  color: #d4d4d4;
  border-radius: 6px;
  font-family: 'Consolas', 'Cascadia Mono', monospace;
  overflow: auto;
}

pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}

.footnote {
  padding: 8px 10px 12px;
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}
</style>
