<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, nextTick, watch } from 'vue'
import BrowserToolbar from './components/BrowserToolbar.vue'
import TodoSidebar from './components/TodoSidebar.vue'
import TodoDialog from './components/TodoDialog.vue'
import { useTodoTree } from './composables/useTodoTree'
import type { TodoItem } from './types'
import 'element-plus/dist/index.css'

const props = defineProps<{
  config: any
}>()

const url = ref(props.config.settings?.defaultUrl || 'https://cn.vuejs.org/')
// webviewRef
// @ts-ignore
const webviewRef = ref<any>(null)
const isLoading = ref(true)
const isInspectMode = ref(false)
const showSidebar = ref(true)
const activeTodoId = ref<string | null>(null)
const availabilityCheckTimer = ref<number | null>(null)

// Add Note Dialog State
const showNoteDialog = ref(false)
const pendingSelector = ref('')
const pendingLabel = ref('')
const isEditing = ref(false)
const editingTodoId = ref<string | null>(null)

// Initial values for dialog
const initNote = ref('')
const initGroup = ref('')
const initPriority = ref('medium')

// Map<URL, TodoItem[]>
const allTodos = ref<Record<string, TodoItem[]>>({})
const currentTodos = computed(() => {
  const u = new URL(url.value)
  const key = u.origin + u.pathname
  return allTodos.value[key] || []
})

// Composable for tree logic
const { flatDisplayList, elementTreeData, toggleGroup } = useTodoTree(currentTodos)

// Context Menu
const contextMenu = ref({ visible: false, x: 0, y: 0, path: '', todoId: '', type: '' })

const onGroupContextMenu = (e: MouseEvent, path: string) => {
  e.preventDefault()
  contextMenu.value = {
    visible: true,
    x: e.clientX,
    y: e.clientY,
    path,
    todoId: '',
    type: 'group'
  }
}
const onTodoContextMenu = (e: MouseEvent, id: string) => {
  e.preventDefault()
  contextMenu.value = {
    visible: true,
    x: e.clientX,
    y: e.clientY,
    path: '',
    todoId: id,
    type: 'todo'
  }
}
const closeContextMenu = () => {
  contextMenu.value.visible = false
}

const deleteGroup = () => {
  const targetPath = contextMenu.value.path
  if (!targetPath) return closeContextMenu()
  if(!confirm(`确定要删除组 "${targetPath}" 及其下所有待办吗?`)) {
    return closeContextMenu()
  }
  const u = new URL(url.value)
  const key = u.origin + u.pathname
  const todos = allTodos.value[key] || []
  const newTodos = todos.filter(t => {
    const g = t.group || '默认组'
    return g !== targetPath && !g.startsWith(targetPath + '/')
  })
  allTodos.value[key] = newTodos
  if (activeTodoId.value && !newTodos.find(t => t.id === activeTodoId.value)) {
    activeTodoId.value = null
    webviewRef.value?.executeJavaScript(`window.__setActiveNode(null)`)
  }
  saveData()
  renderMarkers()
  closeContextMenu()
}

const copyTodoContent = () => {
  const todoId = contextMenu.value.todoId
  if (!todoId) return closeContextMenu()
  const u = new URL(url.value)
  const key = u.origin + u.pathname
  const todos = allTodos.value[key] || []
  const todo = todos.find(t => t.id === todoId)
  if (todo) {
    const text = todo.note
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text)
    } else {
      const textarea = document.createElement('textarea')
      textarea.value = text
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
  }
  closeContextMenu()
}

const editTodoContent = () => {
  const todoId = contextMenu.value.todoId
  if (!todoId) return closeContextMenu()
  const u = new URL(url.value)
  const key = u.origin + u.pathname
  const todos = allTodos.value[key] || []
  const todo = todos.find(t => t.id === todoId)
  if (todo) {
    isEditing.value = true
    editingTodoId.value = todoId
    
    // Set initial values for dialog
    initNote.value = todo.note
    initGroup.value = todo.group || '默认组'
    initPriority.value = todo.priority || 'medium'
    pendingLabel.value = '正在编辑已有待办'
    
    showNoteDialog.value = true
  }
  closeContextMenu()
}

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
  
  // Reset initial values
  initNote.value = ''
  initGroup.value = ''
  initPriority.value = 'medium'
  
  isEditing.value = false
  editingTodoId.value = null
  showNoteDialog.value = true
}

function handleDialogConfirm(data: { note: string, group: string, priority: string }) {
  const text = data.note.trim() || '未命名待办'
  const rawGroup = data.group || '默认组'
  const group = rawGroup.split('/').map(s => s.trim()).filter(s => s).join('/') || '默认组'
  
  const u = new URL(url.value)
  const key = u.origin + u.pathname

  if (isEditing.value && editingTodoId.value) {
    const todos = allTodos.value[key]
    if (todos) {
      const todo = todos.find(t => t.id === editingTodoId.value)
      if (todo) {
        todo.note = text
        todo.group = group
        todo.priority = data.priority
      }
    }
    isEditing.value = false
    editingTodoId.value = null
  } else {
    const selector = pendingSelector.value
    if (!allTodos.value[key]) allTodos.value[key] = []
    
    const newTodo: TodoItem = {
      id: Date.now().toString(),
      selector,
      note: text,
      group: group,
      priority: data.priority,
      createdAt: Date.now(),
      done: false
    }
    
    allTodos.value[key].push(newTodo)
  }
  
  saveData()
  renderMarkers()
  
  showNoteDialog.value = false
  
  // Exit inspect mode automatically
  isInspectMode.value = false
  updateInspectMode()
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

function toggleDoneState(todo: TodoItem) {
  todo.done = !todo.done
  saveData()
}

// --- Browser Logic ---
function handleNavigate() {
  // Triggered by Toolbar update
  if (webviewRef.value) webviewRef.value.loadURL(url.value)
}

function handleDidStopLoading() {
  isLoading.value = false
  if (webviewRef.value) {
    // Sync URL but don't re-navigate
    const currentUrl = webviewRef.value.getURL()
    if (currentUrl !== url.value) {
      url.value = currentUrl
    }
    
    // 注入必要的脚本
    injectCoreScript()
    // 渲染 Todo
    renderMarkers()
    // 启动定时检测
    startAvailabilityCheck()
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
    const clone = el.cloneNode(false);
    if (clone.classList && clone.classList.contains('todo-bg-highlight')) {
      clone.classList.remove('todo-bg-highlight');
    }
    if (clone.classList && clone.classList.contains('todo-active-node')) {
      clone.classList.remove('todo-active-node');
    }
    return clone.outerHTML;
  }

  const isVisible = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none') return false;
    if (style.visibility === 'hidden') return false;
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
    if (x + rect.width > vw - padding) x = e.clientX - rect.width - offset;
    if (y + rect.height > vh - padding) y = e.clientY - rect.height - offset;
    x = Math.max(padding, Math.min(x, vw - rect.width - padding));
    y = Math.max(padding, Math.min(y, vh - rect.height - padding));

    labelEl.style.left = x + 'px';
    labelEl.style.top = y + 'px';
  }

  document.addEventListener('mouseover', (e) => {
    if (!window.__inspectMode) return;
    e.stopPropagation();
    if (highlighted) highlighted.classList.remove('todo-bg-highlight');
    highlighted = e.target;
    if (highlighted) highlighted.classList.add('todo-bg-highlight');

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

  window.__setActiveNode = (selector) => {
    document.querySelectorAll('.todo-active-node').forEach(el => el.classList.remove('todo-active-node'));
    if (!selector) return;
    const el = getEffectiveNode(selector);
    if (el) {
      el.classList.add('todo-active-node');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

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

async function checkElementExists(selector: string): Promise<boolean> {
  try {
    const result = await webviewRef.value?.executeJavaScript(`
      (function() {
        try {
          const el = document.querySelector(${JSON.stringify(selector)});
          return el !== null;
        } catch(e) {
          return false;
        }
      })()
    `)
    return result === true
  } catch {
    return false
  }
}

async function checkAllTodosAvailability() {
  if (!webviewRef.value || isLoading.value) return
  const todos = currentTodos.value
  if (todos.length === 0) return
  
  const u = new URL(url.value)
  const key = u.origin + u.pathname
  const todoList = allTodos.value[key] || []
  
  let hasChanges = false
  for (const todo of todos) {
    const exists = await checkElementExists(todo.selector)
    const targetTodo = todoList.find(t => t.id === todo.id)
    if (targetTodo && targetTodo.isAvailable !== exists) {
      targetTodo.isAvailable = exists
      hasChanges = true
    }
  }
  if (hasChanges) saveData()
}

function startAvailabilityCheck() {
  stopAvailabilityCheck()
  availabilityCheckTimer.value = window.setInterval(() => {
    checkAllTodosAvailability()
  }, 2000)
  checkAllTodosAvailability()
}

function stopAvailabilityCheck() {
  if (availabilityCheckTimer.value !== null) {
    clearInterval(availabilityCheckTimer.value)
    availabilityCheckTimer.value = null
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
  stopAvailabilityCheck()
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
    <BrowserToolbar 
      v-model:url="url"
      v-model:is-inspect-mode="isInspectMode"
      v-model:show-sidebar="showSidebar"
      @navigate="handleNavigate"
      @go-back="webviewRef?.goBack()"
      @reload="webviewRef?.reload()"
      @open-dev-tools="openDevTools"
    />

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
        
        <TodoDialog
          v-model:visible="showNoteDialog"
          :is-editing="isEditing"
          :target-label="pendingLabel"
          :tree-data="elementTreeData"
          :initial-note="initNote"
          :initial-group="initGroup"
          :initial-priority="initPriority"
          @confirm="handleDialogConfirm"
        />
      </div>
      
      <TodoSidebar 
        v-if="showSidebar"
        :list="flatDisplayList"
        :active-todo-id="activeTodoId"
        @toggle-group="toggleGroup"
        @select-todo="scrollToElement"
        @remove-todo="removeTodo"
        @toggle-done="toggleDoneState"
        @clear-active="clearActiveTodo"
        @context-menu-group="onGroupContextMenu"
        @context-menu-todo="onTodoContextMenu"
      />
    </div>

    <!-- Context Menu Component -->
    <div v-if="contextMenu.visible" class="ctx-backdrop" @click="closeContextMenu" @contextmenu.prevent="closeContextMenu"></div>
    <div 
      v-if="contextMenu.visible" 
      class="ctx-menu" 
      :style="{ top: contextMenu.y + 'px', left: contextMenu.x + 'px' }"
      @contextmenu.prevent
    >
      <template v-if="contextMenu.type === 'group'">
        <div class="ctx-item" @click="deleteGroup">删除组</div>
        <div class="ctx-item" @click="closeContextMenu">取消</div>
      </template>
      <template v-else-if="contextMenu.type === 'todo'">
        <div class="ctx-item" @click="editTodoContent">编辑内容</div>
        <div class="ctx-item" @click="copyTodoContent">复制内容</div>
        <div class="ctx-item" @click="closeContextMenu">取消</div>
      </template>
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

/* Context Menu */
.ctx-backdrop {
  position: fixed;
  top: 0; left: 0; right: 0; bottom: 0;
  z-index: 9998;
}

.ctx-menu {
  position: fixed;
  z-index: 9999;
  background: var(--vscode-menu-background);
  color: var(--vscode-menu-foreground);
  border: 1px solid var(--vscode-menu-border, #454545);
  box-shadow: 0 2px 8px rgba(0,0,0,0.5);
  padding: 4px 0;
  border-radius: 3px;
  min-width: 120px;
}

.ctx-item {
  padding: 6px 16px;
  cursor: pointer;
  font-size: 13px;
}

.ctx-item:hover {
  background: var(--vscode-menu-selectionBackground);
  color: var(--vscode-menu-selectionForeground);
}
</style>
