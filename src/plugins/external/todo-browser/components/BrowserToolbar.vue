<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { ElPopover } from 'element-plus'
import 'element-plus/dist/index.css'

const props = defineProps<{
  url: string
  isInspectMode: boolean
  showSidebar: boolean
}>()

const emit = defineEmits<{
  (e: 'update:url', value: string): void
  (e: 'update:isInspectMode', value: boolean): void
  (e: 'update:showSidebar', value: boolean): void
  (e: 'navigate'): void
  (e: 'go-back'): void
  (e: 'reload'): void
  (e: 'open-dev-tools'): void
}>()

const inputUrl = ref(props.url)

watch(() => props.url, (val) => {
  if (val !== inputUrl.value) {
    inputUrl.value = val
  }
})

// History Logic
const urlHistory = ref<string[]>([])
const showHistoryPopover = ref(false)
const HISTORY_KEY = 'todo-browser-history'

function loadHistory() {
  const rawHistory = localStorage.getItem(HISTORY_KEY)
  if (rawHistory) {
    try {
      urlHistory.value = JSON.parse(rawHistory)
    } catch {
      urlHistory.value = []
    }
  }
}

function saveHistory() {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(urlHistory.value))
}

function addToHistory(newUrl: string) {
  if (!newUrl) return
  const history = urlHistory.value.filter(u => u !== newUrl)
  history.unshift(newUrl)
  urlHistory.value = history.slice(0, 20) // Keep last 20
  saveHistory()
}

function clearHistory() {
  urlHistory.value = []
  saveHistory()
}

function selectHistoryUrl(hUrl: string) {
  inputUrl.value = hUrl
  showHistoryPopover.value = false
  handleNavigate()
}

function handleNavigate() {
  let targetUrl = inputUrl.value.trim()
  if (!targetUrl) return
  if (!targetUrl.startsWith('http') && !targetUrl.startsWith('file://')) {
      targetUrl = 'https://' + targetUrl
  }
  
  // Add to history locally
  addToHistory(targetUrl)
  
  // Propagate up
  emit('update:url', targetUrl)
  emit('navigate')
}

// Expose explicit add to history for parent if needed
defineExpose({ addToHistory })

onMounted(() => {
  loadHistory()
})
</script>

<template>
  <div class="toolbar">
    <div class="nav-grp">
      <button @click="$emit('go-back')" title="后退">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z"/></svg>
      </button>
      <button @click="$emit('reload')" title="刷新">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8 3a5 5 0 1 0 5 5h-1a4 4 0 1 1-4-4v1l2-2-2-2v1z"/></svg>
      </button>
    </div>
    
    <div class="url-input-container">
      <input class="url-input" v-model="inputUrl" @keyup.enter="handleNavigate" />
      <el-popover
        v-model:visible="showHistoryPopover"
        trigger="click"
        placement="bottom-end"
        :width="400"
        popper-class="dark-popper"
      >
        <template #reference>
          <button class="history-btn" title="历史记录">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M8 11L3 6h10l-5 5z"/></svg>
          </button>
        </template>
        <div class="history-list">
          <div class="history-header">
            <span>最近输入的地址</span>
            <span class="clear-history" @click="clearHistory">清空</span>
          </div>
          <div v-if="urlHistory.length === 0" class="history-empty">暂无历史记录</div>
          <div 
            v-for="hUrl in urlHistory" 
            :key="hUrl" 
            class="history-item"
            @click="selectHistoryUrl(hUrl)"
          >
            <span class="history-url">{{ hUrl }}</span>
          </div>
        </div>
      </el-popover>
    </div>
    
    <div class="tool-grp">
      <button 
        class="toggle-btn" 
        :class="{ active: isInspectMode }" 
        @click="$emit('update:isInspectMode', !isInspectMode)"
        title="标记模式：点击页面元素添加待办"
      >
        <span>🎯 标记 Todo</span>
      </button>
      <button class="icon-btn" @click="$emit('open-dev-tools')" title="开发者工具">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
          <path d="M14.7 0H1.3C.6 0 0 .6 0 1.3V11c0 .7.6 1.3 1.3 1.3H5L3.9 14.7c-.1.2.1.3.3.3h7.6c.2 0 .3-.1.3-.3l-1.1-2.4h3.7c.7 0 1.3-.6 1.3-1.3V1.3c0-.7-.6-1.3-1.3-1.3zM15 11c0 .2-.2.4-.4.4H1.4c-.2 0-.4-.2-.4-.4V1.4c0-.2.2-.4.4-.4h13.2c.2 0 .4.2.4.4V11zM2 2h12v7H2V2zm1 1h10v5H3V3z"/>
        </svg>
      </button>
      <button class="icon-btn" @click="$emit('update:showSidebar', !showSidebar)" title="切换列表">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2 4h12v1H2V4zm0 4h12v1H2V8zm0 4h12v1H2v-1z"/></svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  height: 40px;
  display: flex;
  align-items: center;
  padding: 0 8px;
  background: var(--vscode-editorGroupHeader-tabsBackground);
  border-bottom: 1px solid var(--vscode-panel-border);
  gap: 10px;
  color: #ffffff;
}

.nav-grp, .tool-grp {
  display: flex;
  align-items: center;
  gap: 4px;
}

.url-input-container {
  flex: 1;
  display: flex;
  align-items: center;
  background: var(--vscode-input-background);
  border: 1px solid var(--vscode-input-border);
  border-radius: 4px;
  overflow: hidden;
}

.url-input-container:focus-within {
  border-color: var(--vscode-focusBorder);
}

.url-input {
  flex: 1;
  background: transparent;
  color: var(--vscode-input-foreground);
  border: none;
  padding: 4px 8px;
  outline: none;
  min-width: 0;
}

.history-btn {
  background: none;
  border: none;
  color: #ffffff;
  cursor: pointer;
  padding: 4px 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0.6;
}

.history-btn:hover {
  opacity: 1;
  background: var(--vscode-toolbar-hoverBackground);
}

.history-list {
  display: flex;
  flex-direction: column;
}

.history-header {
  padding: 8px 12px;
  font-size: 11px;
  font-weight: bold;
  opacity: 0.7;
  border-bottom: 1px solid var(--vscode-panel-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.clear-history {
  cursor: pointer;
  color: var(--vscode-textLink-foreground);
}

.clear-history:hover {
  text-decoration: underline;
}

.history-item {
  padding: 8px 12px;
  cursor: pointer;
  font-size: 12px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.history-item:hover {
  background: var(--vscode-list-hoverBackground);
}

.history-url {
  color: var(--vscode-foreground);
}

.history-empty {
  padding: 20px;
  text-align: center;
  font-size: 12px;
  opacity: 0.5;
}

.nav-grp button, .tool-grp button {
  background: none;
  border: none;
  color: #ffffff;
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.toggle-btn span {
  margin-left: 2px;
  font-size: 12px;
}

.nav-grp button:hover, .tool-grp button:hover {
  background: var(--vscode-toolbar-hoverBackground);
}

.toggle-btn.active {
  background: var(--vscode-button-background) !important;
  color: var(--vscode-button-foreground) !important;
}

.icon-btn {
  opacity: 0.8;
}
.icon-btn:hover {
  opacity: 1;
}
</style>
