<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'

const props = defineProps<{
  config: any
}>()

const url = ref(props.config.settings?.defaultUrl || 'https://www.bing.com')
const inputUrl = ref(url.value)
// 使用 any 类型回避 TypeScript 对 webview 标签的检查
const webviewRef = ref<any>(null)
const isLoading = ref(true)
const canGoBack = ref(false)
const canGoForward = ref(false)

function navigate() {
  let targetUrl = inputUrl.value.trim()
  if (!targetUrl) return
  
  if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
    targetUrl = 'https://' + targetUrl
  }
  url.value = targetUrl
  // 如果 webview 已经加载，直接调用 loadURL，这样更可靠
  if (webviewRef.value) {
     webviewRef.value.loadURL(targetUrl)
  }
}

function refresh() {
  if (webviewRef.value) {
    webviewRef.value.reload()
  }
}

function goBack() {
  if (webviewRef.value && webviewRef.value.canGoBack()) {
    webviewRef.value.goBack()
  }
}

function goForward() {
  if (webviewRef.value && webviewRef.value.canGoForward()) {
    webviewRef.value.goForward()
  }
}

function handleDidStartLoading() {
  isLoading.value = true
}

function handleDidStopLoading() {
  isLoading.value = false
  if (webviewRef.value) {
    inputUrl.value = webviewRef.value.getURL()
    canGoBack.value = webviewRef.value.canGoBack()
    canGoForward.value = webviewRef.value.canGoForward()
  }
}

// IPC 消息处理器
const onWebviewGoBack = () => goBack()
const onWebviewGoForward = () => goForward()
const onWebviewReload = () => refresh()
const onWebviewInspect = (_: any, params: any) => {
  if (webviewRef.value) {
    webviewRef.value.inspectElement(params.x || 0, params.y || 0)
  }
}

onMounted(() => {
  // 确保初始显示
  inputUrl.value = url.value
  
  const wb = webviewRef.value
  if (wb) {
    wb.addEventListener('did-start-loading', handleDidStartLoading)
    wb.addEventListener('did-stop-loading', handleDidStopLoading)

    // 右键菜单支持
    // @ts-ignore
    wb.addEventListener('context-menu', (e: any) => {
      // @ts-ignore
      window.electron?.ipcRenderer?.send('show-webview-context-menu', {
        canGoBack: wb.canGoBack(),
        canGoForward: wb.canGoForward(),
        x: e.params.x,
        y: e.params.y
      })
    })

    // 监听主进程的菜单命令
    // @ts-ignore
    window.electron?.ipcRenderer?.on('webview-go-back', onWebviewGoBack)
    // @ts-ignore
    window.electron?.ipcRenderer?.on('webview-go-forward', onWebviewGoForward)
    // @ts-ignore
    window.electron?.ipcRenderer?.on('webview-reload', onWebviewReload)
    // @ts-ignore
    window.electron?.ipcRenderer?.on('webview-inspect', onWebviewInspect)
  }
})

onUnmounted(() => {
  // 清理 IPC 监听
  // @ts-ignore
  const ipc = window.electron?.ipcRenderer
  if (ipc) {
    ipc.removeAllListeners('webview-go-back')
    ipc.removeAllListeners('webview-go-forward')
    ipc.removeAllListeners('webview-reload')
    ipc.removeAllListeners('webview-inspect')
  }
})
</script>

<template>
  <div class="browser-container">
    <div class="browser-toolbar">
      <div class="nav-buttons">
        <button class="nav-btn" @click="goBack" :disabled="!canGoBack" title="后退">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z"/></svg>
        </button>
        <button class="nav-btn" @click="goForward" :disabled="!canGoForward" title="前进">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M4.646 1.646a.5.5 0 0 1 .708 0l6 6a.5.5 0 0 1 0 .708l-6 6a.5.5 0 0 1-.708-.708L10.293 8 4.646 2.354a.5.5 0 0 1 0-.708z"/></svg>
        </button>
        <button class="nav-btn" @click="refresh" title="刷新">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <path d="M8 3a5 5 0 1 0 5 5h-1a4 4 0 1 1-4-4v1l2-2-2-2v1z"/>
          </svg>
        </button>
      </div>
      <div class="address-bar">
        <input 
          v-model="inputUrl" 
          @keyup.enter="navigate"
          placeholder="输入网址并回车"
        />
      </div>
      <div class="actions">
        <button class="go-btn" @click="navigate">访问</button>
        <button class="nav-btn" @click="webviewRef?.openDevTools()" title="开发者工具">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <path d="M14.7 0H1.3C.6 0 0 .6 0 1.3V11c0 .7.6 1.3 1.3 1.3H5L3.9 14.7c-.1.2.1.3.3.3h7.6c.2 0 .3-.1.3-.3l-1.1-2.4h3.7c.7 0 1.3-.6 1.3-1.3V1.3c0-.7-.6-1.3-1.3-1.3zM15 11c0 .2-.2.4-.4.4H1.4c-.2 0-.4-.2-.4-.4V1.4c0-.2.2-.4.4-.4h13.2c.2 0 .4.2.4.4V11zM2 2h12v7H2V2zm1 1h10v5H3V3z"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="browser-content">
      <!-- @vue-ignore -->
      <webview 
        ref="webviewRef"
        class="webview-frame"
        :src="url" 
        allowpopups
        style="width:100%; height:100%; display:flex; pointer-events:auto;"
      ></webview>
      <div v-if="isLoading" class="loading-bar"></div>
    </div>
  </div>
</template>

<style scoped>
.browser-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background: #ffffff;
  color: #333333;
  overflow: hidden; /* 防止容器溢出 */
}

.browser-toolbar {
  display: flex;
  align-items: center;
  padding: 6px 10px;
  background-color: var(--vscode-editorGroupHeader-tabsBackground);
  border-bottom: 1px solid var(--vscode-tab-border);
  gap: 10px;
}

.nav-buttons {
  display: flex;
  align-items: center;
  gap: 4px;
}

.nav-btn {
  background: transparent;
  border: none;
  color: var(--vscode-foreground);
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  border-radius: 4px;
  opacity: 0.8;
}

.nav-btn:hover:not(:disabled) {
  background: var(--vscode-toolbar-hoverBackground);
  opacity: 1;
}

.nav-btn:disabled {
  opacity: 0.3;
  cursor: default;
}

.address-bar {
  flex: 1;
}

.address-bar input {
  width: 100%;
  background-color: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  padding: 4px 12px;
  border-radius: 20px;
  outline: none;
  font-size: 12px;
}

.address-bar input:focus {
  border-color: var(--vscode-focusBorder, #007acc);
}

.go-btn {
  background-color: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border: none;
  padding: 4px 16px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
}

.go-btn:hover {
  background-color: var(--vscode-button-hoverBackground);
}

.actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.browser-content {
  flex: 1;
  position: relative;
  background: #fff;
  display: flex;
  overflow: hidden; /* 防止 webview 溢出 */
}

.webview-frame {
  flex: 1;
  border: none;
}

.loading-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background-color: #007acc;
  animation: loading 1s infinite linear;
}

@keyframes loading {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}
</style>
