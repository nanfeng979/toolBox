<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, nextTick, watch } from 'vue'
import { ElInput, ElPopover, ElTree, ElButton, ElSelect, ElOption } from 'element-plus'
import 'element-plus/dist/index.css'

const props = defineProps<{
  config: any
}>()

const url = ref(props.config.settings?.defaultUrl || 'https://cn.vuejs.org/')
const inputUrl = ref(url.value)
const urlHistory = ref<string[]>([])
const showHistoryPopover = ref(false)
// @ts-ignore
const webviewRef = ref<any>(null)
const isLoading = ref(true)
const isInspectMode = ref(false)
const showSidebar = ref(true)
const activeTodoId = ref<string | null>(null)
const availabilityCheckTimer = ref<number | null>(null)

// Add Note Dialog State
const showNoteDialog = ref(false)
const noteInput = ref('')
const groupInput = ref('') // New
const priorityInput = ref('medium') // New
const showGroupPopover = ref(false)
const pendingSelector = ref('')
const pendingLabel = ref('')
const isEditing = ref(false)
const editingTodoId = ref<string | null>(null)

interface TodoItem {
  id: string
  selector: string
  note: string
  group?: string // New
  priority?: string // New
  createdAt: number
  done: boolean
  isAvailable?: boolean // Track if element exists in current page
}

// Map<URL, TodoItem[]>
const allTodos = ref<Record<string, TodoItem[]>>({})
const currentTodos = computed(() => {
  // 简单的 URL 匹配，忽略 hash
  const u = new URL(url.value)
  const key = u.origin + u.pathname
  return allTodos.value[key] || []
})

// Element Tree Data for Dropdown
const elementTreeData = computed(() => {
  const transform = (node: GroupNode): any => {
    const childrenVals = Object.values(node.children)
    // sort by name?
    childrenVals.sort((a,b) => a.name.localeCompare(b.name))
    
    const children = childrenVals.map(transform)
    
    return {
      label: node.name,
      value: node.fullPath,
      children: children.length ? children : undefined
    }
  }
  // Root children
  const roots = Object.values(todoTree.value.children).sort((a,b) => a.name.localeCompare(b.name))
  return roots.map(transform)
})

const handleGroupSelect = (data: any) => {
  // Add spaces around / for display
  groupInput.value = data.value.split('/').join(' / ')
  // Close the popover immediately after selecting an item
  showGroupPopover.value = false
}

const getPriorityLabel = (p?: string) => {
  switch(p) {
    case 'high': return '高'
    case 'low': return '低'
    default: return '中'
  }
}

// Expanded state for tree
const expandedGroups = ref<Record<string, boolean>>({})

// Tree Structure
interface GroupNode {
  name: string
  fullPath: string
  children: Record<string, GroupNode>
  todos: TodoItem[]
}

const todoTree = computed(() => {
  const root: GroupNode = { name: 'Root', fullPath: '', children: {}, todos: [] }
  
  currentTodos.value.forEach(todo => {
    const path = todo.group || '默认组'
    const parts = path.split('/').filter(p => p.trim() !== '')
    
    let current = root
    let currentPath = ''
    
    parts.forEach((part, index) => {
      currentPath = currentPath ? `${currentPath}/${part}` : part
      if (!current.children[part]) {
        current.children[part] = {
          name: part,
          fullPath: currentPath,
          children: {},
          todos: []
        }
      }
      current = current.children[part]
      
      if (expandedGroups.value[currentPath] === undefined) {
        expandedGroups.value[currentPath] = true
      }
    })
    
    current.todos.push(todo)
  })
  
  return root
})

const flatDisplayList = computed(() => {
  const list: any[] = []
  
  function walk(node: GroupNode, level: number) {
    const childKeys = Object.keys(node.children).sort()
    childKeys.forEach(key => {
      const child = node.children[key]
      list.push({
        type: 'group',
        id: child.fullPath,
        name: child.name,
        path: child.fullPath,
        level: level,
        expanded: !!expandedGroups.value[child.fullPath]
      })
      
      if (expandedGroups.value[child.fullPath]) {
        walk(child, level + 1)
      }
    })
    
    node.todos.forEach(todo => {
      list.push({
        type: 'todo',
        id: todo.id,
        todo: todo,
        level: level
      })
    })
  }
  
  walk(todoTree.value, 0)
  return list
})

function toggleGroup(path: string) {
  expandedGroups.value[path] = !expandedGroups.value[path]
}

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
const onTodoContextMenu = (e: MouseEvent, todoId: string) => {
  e.preventDefault()
  contextMenu.value = {
    visible: true,
    x: e.clientX,
    y: e.clientY,
    path: '',
    todoId,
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
      // fallback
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
    noteInput.value = todo.note
    groupInput.value = todo.group || '默认组'
    priorityInput.value = todo.priority || 'medium'
    pendingLabel.value = '正在编辑已有待办'
    showNoteDialog.value = true
  }
  closeContextMenu()
}

// Persistence
const STORAGE_KEY = 'todo-browser-data'
const HISTORY_KEY = 'todo-browser-history'

function loadData() {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw) {
    try {
      allTodos.value = JSON.parse(raw)
    } catch {
      allTodos.value = {}
    }
  }

  const rawHistory = localStorage.getItem(HISTORY_KEY)
  if (rawHistory) {
    try {
      urlHistory.value = JSON.parse(rawHistory)
    } catch {
      urlHistory.value = []
    }
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(allTodos.value))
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

function selectHistoryUrl(hUrl: string) {
  inputUrl.value = hUrl
  showHistoryPopover.value = false
  navigate()
}

function clearHistory() {
  urlHistory.value = []
  saveHistory()
}

// Triggered by click in webview
function initiateAddTodo(selector: string, label: string) {
  pendingSelector.value = selector
  pendingLabel.value = label
  noteInput.value = ''
  groupInput.value = '' // Reset group input
  priorityInput.value = 'medium' // Reset priority
  isEditing.value = false
  editingTodoId.value = null
  showNoteDialog.value = true
}

function confirmAddTodo() {
  const text = noteInput.value.trim() || '未命名待办'
  const rawGroup = groupInput.value || '默认组'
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
        todo.priority = priorityInput.value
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
      priority: priorityInput.value,
      createdAt: Date.now(),
      done: false
    }
    
    allTodos.value[key].push(newTodo)
  }
  
  saveData()
  renderMarkers()
  
  showNoteDialog.value = false
  showGroupPopover.value = false // Close
  
  // Exit inspect mode automatically
  isInspectMode.value = false
  updateInspectMode()
}

function cancelAddTodo() {
  showNoteDialog.value = false
  pendingSelector.value = ''
  isEditing.value = false
  editingTodoId.value = null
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
  addToHistory(targetUrl)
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

// Batch check all current todos availability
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
  
  if (hasChanges) {
    saveData()
  }
}

// Start periodic availability check
function startAvailabilityCheck() {
  stopAvailabilityCheck()
  // Check every 2 seconds
  availabilityCheckTimer.value = window.setInterval(() => {
    checkAllTodosAvailability()
  }, 2000)
  // Do an immediate check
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
      
      <div class="url-input-container">
        <input class="url-input" v-model="inputUrl" @keyup.enter="navigate" />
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
            <h3>{{ isEditing ? '编辑待办' : '添加todo' }}</h3>
            <p class="dialog-tip">目标:<br>{{ pendingLabel }}</p>
            
            <p class="dialog-tip smaller">分组 (用/分割层级):</p>
            <div class="group-select-container">
              <el-popover
                v-model:visible="showGroupPopover"
                trigger="click"
                placement="bottom-start"
                :width="280"
                popper-class="dark-popper"
              >
                <template #reference>
                  <el-input 
                    v-model="groupInput" 
                    placeholder="默认组 (例如: Project/UI)" 
                    size="small"
                  />
                </template>
                <div class="group-tree-wrapper">
                  <el-tree
                    :data="elementTreeData"
                    :expand-on-click-node="false"
                    default-expand-all
                    @node-click="handleGroupSelect"
                    empty-text="暂无分组"
                  ></el-tree>
                </div>
              </el-popover>
            </div>

            <p class="dialog-tip smaller">优先级:</p>
            <el-select v-model="priorityInput" size="small" style="width: 100%; margin-bottom: 8px" popper-class="dark-popper">
              <el-option label="高" value="high" />
              <el-option label="中" value="medium" />
              <el-option label="低" value="low" />
            </el-select>

            <p class="dialog-tip smaller">todo内容:</p>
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
        <div class="todo-list tree-view">
          <div v-if="currentTodos.length === 0" class="empty-tip">
            点击上方 "🎯" 按钮，然后点击页面元素开始记录。
          </div>
          
          <div 
            v-for="item in flatDisplayList" 
            :key="item.type + '-' + item.id"
            class="tree-row"
            :class="{ 
              'group-row': item.type === 'group', 
              'todo-row-item': item.type === 'todo',
              'active': item.type === 'todo' && activeTodoId === item.id 
            }"
            :style="{ paddingLeft: (item.level * 12 + 8) + 'px' }"
            @click.stop="item.type === 'group' ? toggleGroup(item.path) : null"
            @contextmenu.prevent="item.type === 'group' ? onGroupContextMenu($event, item.path) : (item.type === 'todo' ? onTodoContextMenu($event, item.id) : null)"
          >
            <!-- Group Row -->
            <template v-if="item.type === 'group'">
              <span class="chevron" :class="{ 'is-open': item.expanded }">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M6 12.796V3.204L11.481 8 6 12.796zm.659-8.935v8.278L10.144 8 6.659 3.861z"/></svg>
              </span>
              <span class="folder-icon">
                <svg v-if="!item.expanded" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M14.5 3H7.71l-1.85-1.85-.35-.15H1.5C.67 1 0 1.67 0 2.5v11c0 .83.67 1.5 1.5 1.5h13c.83 0 1.5-.67 1.5-1.5v-9c0-.83-.67-1.5-1.5-1.5zM15 13.5c0 .28-.22.5-.5.5h-13a.48.48 0 0 1-.5-.5v-11c0-.28.22-.5.5-.5h4.15l1.85 1.85.35.15H14.5c.28 0 .5.22.5.5v9z"/></svg>
                <svg v-else width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M14.5 5h-13c-.83 0-1.5.67-1.5 1.5v6c0 .83.67 1.5 1.5 1.5h13c.83 0 1.5-.67 1.5-1.5v-6c0-.83-.67-1.5-1.5-1.5zm.5 7.5c0 .28-.22.5-.5.5h-13a.48.48 0 0 1-.5-.5v-6c0-.28.22-.5.5-.5h13c.28 0 .5.22.5.5v6zm-13.5-9h4l1.5 1.5h1V4H7l-1.5-1.5H1.5c-.28 0-.5.22-.5.5v1H0V3c0-.83.67-1.5 1.5-1.5z"/></svg>
              </span>
              <span class="group-name">{{ item.name }}</span>
            </template>

            <!-- Todo Row -->
            <template v-else>
              <div class="todo-item" :class="{ done: item.todo.done }" @click.stop>
                <div class="todo-inner-row">
                  <input type="checkbox" :checked="item.todo.done" @change="toggleDone(item.todo)" />
                  <div class="todo-content" @click="scrollToElement(item.todo)">
                    <div class="todo-meta">
                      <span class="priority-tag" :class="item.todo.priority || 'medium'">{{ getPriorityLabel(item.todo.priority) }}</span>
                      <span class="todo-time">{{ new Date(item.todo.createdAt).toLocaleString() }}</span>
                    </div>
                    <div class="todo-note" :class="{ 'unavailable': item.todo.isAvailable === false }">{{ item.todo.note }}</div>
                  </div>
                  <button class="del-btn" @click="removeTodo(item.todo.id)">×</button>
                </div>
              </div>
            </template>
          </div>
        </div>
      </div>
    </div>
    <!-- Context Menu -->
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

<style>
/* Unscoped styles for Element Plus Popover */
.dark-popper.el-popper {
  background: var(--vscode-sideBar-background) !important;
  border: 1px solid var(--vscode-widget-border) !important;
  color: #ffffff !important;
  padding: 4px !important;
}
.dark-popper .el-popper__arrow::before {
  background: var(--vscode-sideBar-background) !important;
  border-color: var(--vscode-widget-border) !important;
}
/* Select Options styling */
.dark-popper .el-select-dropdown__item {
  color: #ffffff !important;
}
.dark-popper .el-select-dropdown__item.hover, 
.dark-popper .el-select-dropdown__item:hover {
  background-color: var(--vscode-list-hoverBackground) !important;
}
.dark-popper .el-select-dropdown__item.selected {
  color: var(--vscode-list-activeSelectionForeground) !important;
  background-color: var(--vscode-list-activeSelectionBackground) !important;
}

.dark-popper .el-tree {
  background: transparent !important;
}
/* Ensure all tree node text and labels are white */
.dark-popper .el-tree-node__content,
.dark-popper .el-tree-node__content .el-tree-node__label,
.dark-popper .el-tree-node__content * {
  color: #ffffff !important;
}
.dark-popper .el-tree-node__content:hover {
  background-color: var(--vscode-list-hoverBackground) !important;
}
.dark-popper .el-tree-node:focus > .el-tree-node__content {
  background-color: var(--vscode-list-activeSelectionBackground) !important;
}
</style>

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
.dialog-tip.smaller { margin-bottom: 4px; margin-top: 8px; opacity: 0.9; }

.group-input {
  width: 100%;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  padding: 4px 6px;
  margin-bottom: 8px;
  font-size: 12px;
  outline: none;
}
.group-input:focus {
  border-color: var(--vscode-focusBorder);
}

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
}

.tree-view {
  user-select: none;
}

.tree-row {
  display: flex;
  align-items: center;
  padding: 4px 8px;
  cursor: pointer;
  min-height: 22px;
}

.tree-row:hover {
  background: var(--vscode-list-hoverBackground);
}

.tree-row.active {
  background: var(--vscode-list-activeSelectionBackground);
  color: var(--vscode-list-activeSelectionForeground);
}

.group-row {
  font-weight: 600;
  font-size: 12px;
  color: var(--vscode-sideBarTitle-foreground);
  gap: 6px;
}

.chevron {
  transition: transform 0.1s ease;
  display: flex;
  align-items: center;
  opacity: 0.8;
}

.chevron.is-open {
  transform: rotate(0deg); /* The icon itself is already rotated if it's open or not? Wait, VS Code chevron points right when closed, down when open. */
}
/* My SVG is a right-pointing triangle. Let's adjust. */
.chevron svg {
  transform: rotate(0deg); 
  transition: transform 0.1s ease;
}
.chevron.is-open svg {
  transform: rotate(90deg);
}

.folder-icon {
  display: flex;
  align-items: center;
  opacity: 0.8;
}

.todo-row-item {
  padding-top: 2px;
  padding-bottom: 2px;
}

.todo-item {
  flex: 1;
  border-radius: 4px;
}

.todo-item.done {
  opacity: 0.6;
}
.todo-item.done .todo-note {
  text-decoration: line-through;
}

.todo-inner-row {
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
  margin-bottom: 2px;
  white-space: pre-wrap;
  word-break: break-all;
}

.todo-note.unavailable {
  color: #808080;
}

.todo-time {
  font-size: 10px;
  opacity: 0.6;
}

.del-btn {
  background: none;
  border: none;
  color: var(--vscode-foreground);
  cursor: pointer;
  opacity: 0.5;
  font-size: 16px;
  padding: 0 4px;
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

.group-select-container {
  margin-bottom: 8px;
}

.group-tree-wrapper {
  max-height: 200px;
  overflow-y: auto;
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

/* Deep override for Element Plus Input inside Scoped */
:deep(.el-input__wrapper) {
  background-color: var(--vscode-input-background) !important;
  box-shadow: 0 0 0 1px var(--vscode-input-border) inset !important;
}
:deep(.el-input__inner) {
  color: #ffffff !important;
}
:deep(.el-input__wrapper.is-focus) {
  box-shadow: 0 0 0 1px var(--vscode-focusBorder) inset !important;
}

.todo-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
}

.priority-tag {
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
  color: #fff;
  font-weight: bold;
}

.priority-tag.high {
  background-color: #f56c6c;
}

.priority-tag.medium {
  background-color: #e6a23c;
}

.priority-tag.low {
  background-color: #67c23a;
}
</style>
