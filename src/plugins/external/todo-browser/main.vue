<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, nextTick, watch } from 'vue'

const props = defineProps<{
  config: any
}>()

const url = ref(props.config.settings?.defaultUrl || 'https://cn.vuejs.org/')
const inputUrl = ref(url.value)
// @ts-ignore
const webviewRef = ref<any>(null)
const isLoading = ref(true)
const isInspectMode = ref(false)
const showSidebar = ref(true)
const activeTodoId = ref<string | null>(null)

// Add Note Dialog State
const showNoteDialog = ref(false)
const noteInput = ref('')
const pendingSelector = ref('')
const pendingLabel = ref('')

interface TodoItem {
  id: string
  selector: string
  note: string
  createdAt: number
  done: boolean
}

// Map<URL, TodoItem[]>
const allTodos = ref<Record<string, TodoItem[]>>({})
const currentTodos = computed(() => {
  // 简单的 URL 匹配，忽略 hash
  const u = new URL(url.value)
  const key = u.origin + u.pathname
  return allTodos.value[key] || []
})

// Persistence
const STORAGE_KEY = 'todo-browser-data'
function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw) {
    try {
      allTodos.value = JSON.parse(raw)
    } catch {
      allTodos.value = {}
    }
  }
}
function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(allTodos.value))
}

// Triggered by click in webview
function initiateAddTodo(selector: string, label: string) {
  pendingSelector.value = selector
  pendingLabel.value = label
  noteInput.value = ''
  showNoteDialog.value = true
}

function confirmAddTodo() {
  const text = noteInput.value.trim() || '未命名待办'
  const selector = pendingSelector.value
  
  const u = new URL(url.value)
  const key = u.origin + u.pathname
  
  if (!allTodos.value[key]) allTodos.value[key] = []
  
  const newTodo: TodoItem = {
    id: Date.now().toString(),
    selector,
    note: text,
    createdAt: Date.now(),
    done: false
  }
  
  allTodos.value[key].push(newTodo)
  saveData()
  renderMarkers()
  
  showNoteDialog.value = false
  
  // Exit inspect mode automatically
  isInspectMode.value = false
  updateInspectMode()
}

function cancelAddTodo() {
  showNoteDialog.value = false
  pendingSelector.value = ''
}

function removeTodo(id: string) {
  const u = new URL(url.value)
  const key = u.origin + u.pathname
  if (allTodos.value[key]) {
    allTodos.value[key] = allTodos.value[key].filter(t => t.id !== id)
    if (activeTodoId.value === id) {
      activeTodoId.value = null
      webviewRef.value?.executeJavaScript(`window.__setActiveNode(null)`)
    }
    saveData()
    renderMarkers()
  }
}

function toggleDone(todo: TodoItem) {
  todo.done = !todo.done
  saveData()
}

// --- Browser Logic ---
function navigate() {
  let targetUrl = inputUrl.value.trim()
  if (!targetUrl) return
  if (!targetUrl.startsWith('http')) targetUrl = 'https://' + targetUrl
  url.value = targetUrl
  if (webviewRef.value) webviewRef.value.loadURL(targetUrl)
}

function handleDidStopLoading() {
  isLoading.value = false
  if (webviewRef.value) {
    inputUrl.value = webviewRef.value.getURL()
    // 注入必要的脚本
    injectCoreScript()
    // 渲染 Todo
    renderMarkers()
  }
}

function handleConsoleMessage(e: any) {
  const msg = e.message
  if (msg.startsWith('__TODO_BROWSER_ADD:')) {
    try {
      const data = JSON.parse(msg.substring(19))
      initiateAddTodo(data.selector, data.label)
    } catch (err) {
      // Fallback for old style or error
      initiateAddTodo(msg.substring(19), msg.substring(19))
    }
  }
}

// --- Injection Scripts ---
const CORE_SCRIPT = `
(function() {
  if (window.__todoBrowserInited) return;
  window.__todoBrowserInited = true;

  // CSS injection
  const style = document.createElement('style');
  style.innerHTML = \`
    .todo-bg-highlight { 
      outline: 2px dashed #f14c4c !important; 
      cursor: crosshair !important; 
      background: rgba(241, 76, 76, 0.1) !important; 
    }
    .todo-active-node {
      box-shadow: inset 0 0 0 4px #007acc !important;
      outline: none !important;
      transition: box-shadow 0.2s ease-in-out !important;
    }
    .todo-marker { 
      position: absolute; 
      background: #f14c4c; 
      color: white; 
      width: 24px; 
      height: 24px; 
      line-height: 24px;
      text-align: center; 
      border-radius: 50%; 
      font-size: 14px; 
      z-index: 2147483647; 
      pointer-events: auto; 
      cursor: pointer; 
      box-shadow: 0 2px 5px rgba(0,0,0,0.3);
      font-family: sans-serif;
      font-weight: bold;
    }
    .todo-marker:hover::after {
      content: attr(data-note);
      position: absolute;
      top: 100%;
      left: 50%;
      transform: translateX(-50%);
      background: #313131;
      color: #ccc;
      padding: 6px 12px;
      border: 1px solid #454545;
      border-radius: 4px;
      white-space: pre-wrap;
      margin-top: 5px;
      font-size: 13px;
      font-weight: normal;
      min-width: 150px;
      max-width: 300px;
      word-break: break-all;
      z-index: 1000;
      box-shadow: 0 4px 8px rgba(0,0,0,0.3);
      text-align: left;
    }
    #todo-browser-inspector-label {
      position: fixed;
      padding: 6px 12px;
      background: rgba(0, 0, 0, 0.9);
      color: #eee;
      border: 1px solid #444;
      border-radius: 4px;
      font-size: 12px;
      pointer-events: none;
      z-index: 2147483647;
      word-break: break-all;
      white-space: pre-wrap;
      font-family: "Cascadia Code", "Consolas", monospace;
      display: none;
      max-width: min(450px, calc(100vw - 40px));
      box-shadow: 0 4px 12px rgba(0,0,0,0.5);
      line-height: 1.4;
    }
  \`;
  document.head.appendChild(style);

  // Inspector Label Element
  const labelEl = document.createElement('div');
  labelEl.id = 'todo-browser-inspector-label';
  document.body.appendChild(labelEl);

  // Selector Generator
  function getPath(element) {
      if (element.id !== '') return "#" + CSS.escape(element.id);
      if (element === document.body) return element.tagName;
      var ix = 0;
      var siblings = element.parentNode.childNodes;
      for (var i = 0; i < siblings.length; i++) {
          var sibling = siblings[i];
          if (sibling === element) return getPath(element.parentNode) + '>' + element.tagName + ':nth-of-type(' + (ix + 1) + ')';
          if (sibling.nodeType === 1 && sibling.tagName === element.tagName) ix++;
      }
  }

  function getLabelText(el) {
    // Clone without children to get the tag string (attributes included), 并过滤掉 todo-bg-highlight
    const clone = el.cloneNode(false);
    if (clone.classList && clone.classList.contains('todo-bg-highlight')) {
      clone.classList.remove('todo-bg-highlight');
    }
    // Also remove active node class
    if (clone.classList && clone.classList.contains('todo-active-node')) {
      clone.classList.remove('todo-active-node');
    }
    return clone.outerHTML;
  }

  // Visibility Helper
  const isVisible = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none') return false;
    if (style.visibility === 'hidden') return false;
    // Check size - offsetWidth/Height are 0 for display:none
    if (el.offsetWidth === 0 && el.offsetHeight === 0) return false;
    return true;
  };

  const getEffectiveNode = (selector) => {
    try {
      let el = document.querySelector(selector);
      if (!el) return null;
      let current = el;
      while (current && current !== document.body && current !== document.documentElement) {
        if (isVisible(current)) return current;
        current = current.parentElement;
      }
      return isVisible(document.body) ? document.body : null;
    } catch(e) { return null; }
  };

  // Inspect Interaction
  let highlighted = null;
  window.__setInspectMode = (val) => {
    window.__inspectMode = val;
    if (!val) {
      if (highlighted) {
        highlighted.classList.remove('todo-bg-highlight');
        highlighted = null;
      }
      labelEl.style.display = 'none';
    }
  };

  function updateLabelPos(e) {
    if (!window.__inspectMode) return;
    
    const offset = 15;
    const padding = 20;
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    
    labelEl.style.display = 'block';
    
    let x = e.clientX + offset;
    let y = e.clientY + offset;
    
    const rect = labelEl.getBoundingClientRect();
    
    // Boundary check X
    if (x + rect.width > vw - padding) {
      x = e.clientX - rect.width - offset;
    }
    // Boundary check Y
    if (y + rect.height > vh - padding) {
      y = e.clientY - rect.height - offset;
    }
    
    // Final clamp to ensure it doesn't go negative or touch edges
    x = Math.max(padding, Math.min(x, vw - rect.width - padding));
    y = Math.max(padding, Math.min(y, vh - rect.height - padding));

    labelEl.style.left = x + 'px';
    labelEl.style.top = y + 'px';
  }

  document.addEventListener('mouseover', (e) => {
    if (!window.__inspectMode) return;
    e.stopPropagation();
    
    // update highlight
    if (highlighted) highlighted.classList.remove('todo-bg-highlight');
    highlighted = e.target;
    if (highlighted) highlighted.classList.add('todo-bg-highlight');

    // update content
    labelEl.innerText = getLabelText(e.target);
    updateLabelPos(e);
  });

  document.addEventListener('mousemove', (e) => {
    updateLabelPos(e);
  });

  document.addEventListener('mousedown', (e) => {
    if (window.__inspectMode) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      // 过滤掉 todo-bg-highlight 和 todo-active-node
      const target = e.target;
      if (target.classList) {
        target.classList.remove('todo-bg-highlight');
        target.classList.remove('todo-active-node');
      }
      const selector = getPath(target);
      const label = getLabelText(target);
      console.log('__TODO_BROWSER_ADD:' + JSON.stringify({ selector, label }));
    }
  }, true);

  // Active Highlight
  window.__setActiveNode = (selector) => {
    document.querySelectorAll('.todo-active-node').forEach(el => el.classList.remove('todo-active-node'));
    if (!selector) return;
    const el = getEffectiveNode(selector);
    if (el) {
      el.classList.add('todo-active-node');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // Render Logic
  let lastItems = [];
  let lastActiveId = null;
  let markerEl = null;
  let lastActiveNode = null;

  window.__renderMarkers = (items, activeId) => {
    lastItems = items;
    lastActiveId = activeId;
    updateMarkerImmediate();
  };

  function updateMarkerImmediate() {
    // Clean up old marker if no active or items empty
    if (!lastActiveId || !lastItems.length) {
      if (markerEl) {
        markerEl.remove();
        markerEl = null;
      }
      if (lastActiveNode) {
        lastActiveNode.classList.remove('todo-active-node');
        lastActiveNode = null;
      }
      return;
    }

    const item = lastItems.find(i => i.id === lastActiveId);
    if (!item) {
      if (markerEl) markerEl.style.display = 'none';
      if (lastActiveNode) {
        lastActiveNode.classList.remove('todo-active-node');
        lastActiveNode = null;
      }
      return;
    }

    const el = getEffectiveNode(item.selector);
    if (el) {
      if (!markerEl) {
        markerEl = document.createElement('div');
        markerEl.className = 'todo-marker';
        markerEl.innerText = 'T';
        document.body.appendChild(markerEl);
      }
      
      const rect = el.getBoundingClientRect();
      markerEl.style.display = 'block';
      markerEl.title = '';
      markerEl.setAttribute('data-note', item.note);
      markerEl.style.top = (rect.top + window.scrollY - 12) + 'px';
      markerEl.style.left = (rect.right + window.scrollX - 12) + 'px';
      // 动态高亮
      if (lastActiveNode && lastActiveNode !== el) {
        lastActiveNode.classList.remove('todo-active-node');
        lastActiveNode = null;
      }
      if (!el.classList.contains('todo-active-node')) {
        el.classList.add('todo-active-node');
        lastActiveNode = el;
      }
    } else {
      if (markerEl) markerEl.style.display = 'none';
      if (lastActiveNode) {
        lastActiveNode.classList.remove('todo-active-node');
        lastActiveNode = null;
      }
    }
  }

  // Backgroud sync to handle dynamic visibility and layout changes
  setInterval(updateMarkerImmediate, 500);
})();
`

function injectCoreScript() {
  if (webviewRef.value) {
    webviewRef.value.executeJavaScript(CORE_SCRIPT)
  }
}

function updateInspectMode() {
  if (webviewRef.value) {
    webviewRef.value.executeJavaScript(`window.__setInspectMode(${isInspectMode.value})`)
  }
}

function renderMarkers() {
  try {
    const todos = currentTodos.value
    const plainTodos = JSON.parse(JSON.stringify(todos))
    const activeId = activeTodoId.value
    if (webviewRef.value) {
      webviewRef.value.executeJavaScript(`window.__renderMarkers(${JSON.stringify(plainTodos)}, ${JSON.stringify(activeId)})`)
    }
  } catch (e) {
    console.error('Render Markers Failed', e)
  }
}

function scrollToElement(todo: any) {
  if (activeTodoId.value === todo.id) {
    activeTodoId.value = null
    webviewRef.value?.executeJavaScript(`window.__setActiveNode(null)`)
  } else {
    activeTodoId.value = todo.id
    const code = `window.__setActiveNode(${JSON.stringify(todo.selector)})`
    webviewRef.value?.executeJavaScript(code)
  }
  renderMarkers()
}

function clearActiveTodo() {
  if (activeTodoId.value !== null) {
    activeTodoId.value = null
    webviewRef.value?.executeJavaScript(`window.__setActiveNode(null)`)
    renderMarkers()
  }
}

// --- IPC & DevTools ---
const onWebviewInspect = (_: any, params: any) => {
  if (webviewRef.value) {
    webviewRef.value.inspectElement(params.x || 0, params.y || 0)
  }
}
const onWebviewGoBack = () => webviewRef.value?.goBack()
const onWebviewReload = () => webviewRef.value?.reload()

function openDevTools() {
  webviewRef.value?.openDevTools()
}

// --- Lifecycle ---
onMounted(() => {
  loadData()
  inputUrl.value = url.value
  
  nextTick(() => {
    const wb = webviewRef.value
    if (wb) {
      wb.addEventListener('did-stop-loading', handleDidStopLoading)
      wb.addEventListener('console-message', handleConsoleMessage)
      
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

      // @ts-ignore
      window.electron?.ipcRenderer?.on('webview-inspect', onWebviewInspect)
      // @ts-ignore
      window.electron?.ipcRenderer?.on('webview-go-back', onWebviewGoBack)
      // @ts-ignore
      window.electron?.ipcRenderer?.on('webview-reload', onWebviewReload)
    }
  })
})

onUnmounted(() => {
  // @ts-ignore
  const ipc = window.electron?.ipcRenderer
  if (ipc) {
    ipc.removeAllListeners('webview-inspect')
    ipc.removeAllListeners('webview-go-back')
    ipc.removeAllListeners('webview-reload')
  }
})

watch(isInspectMode, () => {
  updateInspectMode()
})
</script>

<template>
  <div class="todo-browser">
    <!-- Toolbar -->
    <div class="toolbar">
      <div class="nav-grp">
        <button @click="webviewRef?.goBack()" title="后退">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path fill-rule="evenodd" d="M11.354 1.646a.5.5 0 0 1 0 .708L5.707 8l5.647 5.646a.5.5 0 0 1-.708.708l-6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 0-.708l6-6a.5.5 0 0 1 .708 0z"/></svg>
        </button>
        <button @click="webviewRef?.reload()" title="刷新">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M8 3a5 5 0 1 0 5 5h-1a4 4 0 1 1-4-4v1l2-2-2-2v1z"/></svg>
        </button>
      </div>
      
      <input class="url-input" v-model="inputUrl" @keyup.enter="navigate" />
      
      <div class="tool-grp">
        <button 
          class="toggle-btn" 
          :class="{ active: isInspectMode }" 
          @click="isInspectMode = !isInspectMode"
          title="标记模式：点击页面元素添加待办"
        >
          <span>🎯 标记 Todo</span>
        </button>
        <button class="icon-btn" @click="openDevTools" title="开发者工具">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <path d="M14.7 0H1.3C.6 0 0 .6 0 1.3V11c0 .7.6 1.3 1.3 1.3H5L3.9 14.7c-.1.2.1.3.3.3h7.6c.2 0 .3-.1.3-.3l-1.1-2.4h3.7c.7 0 1.3-.6 1.3-1.3V1.3c0-.7-.6-1.3-1.3-1.3zM15 11c0 .2-.2.4-.4.4H1.4c-.2 0-.4-.2-.4-.4V1.4c0-.2.2-.4.4-.4h13.2c.2 0 .4.2.4.4V11zM2 2h12v7H2V2zm1 1h10v5H3V3z"/>
          </svg>
        </button>
        <button class="icon-btn" @click="showSidebar = !showSidebar" title="切换列表">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><path d="M2 4h12v1H2V4zm0 4h12v1H2V8zm0 4h12v1H2v-1z"/></svg>
        </button>
      </div>
    </div>

    <!-- Main Content -->
    <div class="main-body">
      <div class="webview-container">
        <!-- @vue-ignore -->
        <webview 
          ref="webviewRef"
          class="webview"
          :src="url"
          allowpopups
        ></webview>
        <div v-if="isLoading" class="loading-overlay">Loading...</div>
        
        <!-- Note Input Dialog Overlay -->
        <div v-if="showNoteDialog" class="dialog-overlay">
          <div class="dialog-box">
            <h3>添加备注</h3>
            <p class="dialog-tip">目标:<br>{{ pendingLabel }}</p>
            <textarea 
              v-model="noteInput" 
              placeholder="请输入问题或修改建议..." 
              @keydown.ctrl.enter="confirmAddTodo"
              v-focus
              rows="4"
            ></textarea>
            <div class="dialog-actions">
              <button @click="cancelAddTodo">取消</button>
              <button class="primary" @click="confirmAddTodo">确定</button>
            </div>
          </div>
        </div>
      </div>
      
      <!-- Right Sidebar: Todo List -->
      <div v-if="showSidebar" class="todo-sidebar" @click="clearActiveTodo">
        <div class="sidebar-header">
          <span>页面待办 ({{ currentTodos.length }})</span>
        </div>
        <div class="todo-list">
          <div v-if="currentTodos.length === 0" class="empty-tip">
            点击上方 "🎯" 按钮，然后点击页面元素开始记录。
          </div>
          <div 
            v-for="todo in currentTodos" 
            :key="todo.id" 
            class="todo-item"
            :class="{ done: todo.done, active: activeTodoId === todo.id }"
            @click.stop
          >
            <div class="todo-row">
              <input type="checkbox" :checked="todo.done" @change="toggleDone(todo)" />
              <div class="todo-content" @click="scrollToElement(todo)">
                <div class="todo-note">{{ todo.note }}</div>
                <div class="todo-time">{{ new Date(todo.createdAt).toLocaleString() }}</div>
              </div>
              <button class="del-btn" @click="removeTodo(todo.id)">×</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.todo-browser {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
}

.toolbar {
  height: 40px;
  display: flex;
  align-items: center;
  padding: 0 8px;
  background: var(--vscode-editorGroupHeader-tabsBackground);
  border-bottom: 1px solid var(--vscode-panel-border);
  gap: 10px;
}

.nav-grp, .tool-grp {
  display: flex;
  align-items: center;
  gap: 4px;
}

.url-input {
  flex: 1;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  border-radius: 4px;
  padding: 4px 8px;
  outline: none;
}

.nav-grp button, .tool-grp button {
  background: none;
  border: none;
  color: var(--vscode-foreground);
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

.main-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.webview-container {
  flex: 1;
  position: relative;
  background-color: #ffffff;
  overflow: hidden;
}

.webview {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  border: none;
}

.loading-overlay {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,0.1);
  display: flex; 
  align-items: center; 
  justify-content: center;
  pointer-events: none;
}

/* Dialog */
.dialog-overlay {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.dialog-box {
  background: var(--vscode-sideBar-background);
  border: 1px solid var(--vscode-widget-border);
  box-shadow: 0 4px 10px rgba(0,0,0,0.5);
  padding: 16px;
  width: 320px;
  border-radius: 4px;
}

.dialog-box h3 { margin-bottom: 10px; font-size: 14px; }
.dialog-tip { font-size: 11px; opacity: 0.7; margin-bottom: 8px; word-break: break-all; line-height: 1.4; }
.dialog-box textarea {
  width: 100%;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  padding: 6px;
  margin-bottom: 12px;
  resize: vertical;
  font-family: inherit;
  font-size: 13px;
  outline: none;
}
.dialog-box textarea:focus {
  border-color: var(--vscode-focusBorder);
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.dialog-actions button {
  padding: 4px 12px;
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
  border: none;
  border-radius: 2px;
  cursor: pointer;
}

.dialog-actions button.primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}

.dialog-actions button:hover {
  opacity: 0.9;
}

.todo-sidebar {
  width: 300px;
  border-left: 1px solid var(--vscode-panel-border);
  background: var(--vscode-sideBar-background);
  display: flex;
  flex-direction: column;
}

.sidebar-header {
  padding: 10px;
  font-weight: bold;
  border-bottom: 1px solid var(--vscode-panel-border);
  background: var(--vscode-sideBar-sectionHeader-background);
}

.todo-list {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
}

.todo-item {
  background: var(--vscode-list-activeSelectionBackground); /* Default bg */
  background: rgba(255,255,255,0.05);
  margin-bottom: 8px;
  padding: 8px;
  border-radius: 4px;
  border: 1px solid transparent;
}
.todo-item:hover {
  border-color: var(--vscode-focusBorder);
}
.todo-item.active {
  background: var(--vscode-list-activeSelectionBackground);
  color: var(--vscode-list-activeSelectionForeground);
  border-color: var(--vscode-focusBorder);
}
.todo-item.done {
  opacity: 0.6;
}
.todo-item.done .todo-note {
  text-decoration: line-through;
}

.todo-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.todo-content {
  flex: 1;
  cursor: pointer;
}

.todo-note {
  font-size: 13px;
  margin-bottom: 4px;
  white-space: pre-wrap;
  word-break: break-all;
}

.todo-time {
  font-size: 11px;
  opacity: 0.7;
}

.del-btn {
  background: none;
  border: none;
  color: var(--vscode-foreground);
  cursor: pointer;
  opacity: 0.5;
  font-size: 16px;
}
.del-btn:hover {
  opacity: 1;
  color: var(--vscode-errorForeground);
}

.empty-tip {
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
  text-align: center;
  margin-top: 20px;
}
</style>
