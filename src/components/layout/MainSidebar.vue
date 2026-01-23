<script setup lang="ts">
import { computed, watch, ref, onMounted, onUnmounted } from 'vue'
import { useUIStore } from '@/stores/ui'
import { usePluginStore } from '@/stores/plugin'

const ui = useUIStore()
const pluginStore = usePluginStore()

const searchQuery = ref('')

const filteredPlugins = computed(() => {
  const query = searchQuery.value.toLowerCase()
  return pluginStore.allPlugins.filter(p => 
    p.config.name.toLowerCase().includes(query) || 
    p.config.description?.toLowerCase().includes(query) ||
    p.id.toLowerCase().includes(query)
  )
})

const contextMenu = ref<{ x: number, y: number, visible: boolean, pluginId: string | null }>({
  x: 0,
  y: 0,
  visible: false,
  pluginId: null
})

function showContextMenu(e: MouseEvent, pluginId: string) {
  e.preventDefault()
  contextMenu.value = {
    x: e.clientX,
    y: e.clientY,
    visible: true,
    pluginId
  }
}

function hideContextMenu() {
  contextMenu.value.visible = false
}

onMounted(() => {
  window.addEventListener('click', hideContextMenu)
})

onUnmounted(() => {
  window.removeEventListener('click', hideContextMenu)
})

const activeItemTitle = computed(() => {
  const item = ui.activityBarItems.find(item => item.id === ui.activeActivity)
  return item ? item.title : (ui.activeActivity === 'settings' ? '设置' : '')
})

// 监听扩展页打开，打开时扫描已存在的插件
watch(
  () => ui.activeActivity,
  async (newVal) => {
    if (newVal === 'extensions') {
      await refreshPlugins()
    }
  }
)

async function refreshPlugins() {
  try {
    // @ts-ignore
    const configs = await window.electron.scanPlugins()
    for (const config of configs) {
      const existing = pluginStore.getPlugin(config.id)
      if (existing) {
        // 更新现有插件配置
        existing.config = config
      } else {
        pluginStore.registerPlugin(config)
        // 安装时不再自动添加到活动栏，除非 enabled 为 true
        if (config.enabled) {
          ui.addActivityBarItem({
            id: config.id,
            icon: config.icon || 'package',
            title: config.name
          })
        }
      }
    }
  } catch (error) {
    console.error('Failed to scan plugins:', error)
  }
}

function openPlugin(id: string) {
  const plugin = pluginStore.getPlugin(id)
  if (plugin) {
    ui.openTab({
      id: `plugin:${plugin.id}`,
      title: plugin.config.name,
      icon: plugin.config.icon || 'package',
      type: 'plugin',
      pluginId: plugin.id
    })
  }
}

function openSettings(id: string) {
  const plugin = pluginStore.getPlugin(id)
  if (plugin) {
    ui.openTab({
      id: `settings:${plugin.id}`,
      title: `设置: ${plugin.config.name}`,
      icon: 'settings-gear',
      type: 'settings',
      pluginId: plugin.id
    })
  }
}

async function installExternalPlugin() {
  try {
    // @ts-ignore
    const result = await window.electron.selectPlugin()
    if (result) {
      const { config } = result
      // 这里的逻辑可以根据主进程返回的 mainContent 进行物理拷贝
      // 但为了演示，我们假设文件夹已经以某种方式（如同之前 cp 命令）出现在 src/plugins/external 下
      // 这里直接刷新
      await refreshPlugins()
      alert(`插件 ${config.name} 安装成功！`)
    }
  } catch (error: any) {
    alert('安装失败: ' + error.message)
  }
}

async function uninstallPlugin(id: string) {
  const plugin = pluginStore.getPlugin(id)
  if (!plugin) return

  if (confirm(`确定要彻底删除插件 "${plugin.config.name}" 及其文件吗？`)) {
    try {
      // 1. 物理删除
      // @ts-ignore
      const success = await window.electron.deletePlugin(id, plugin.config.category || 'external')
      
      if (success) {
        // 2. 从内存删除
        pluginStore.removePlugin(id)
        if (ui.removeActivityBarItem) {
          ui.removeActivityBarItem(id)
        }
        // 3. 关闭相关标签页
        ui.closeTab(`plugin:${id}`)
        ui.closeTab(`settings:${id}`)
        
        alert('插件已成功删除')
      } else {
        alert('文件删除失败，请检查路径权限')
      }
    } catch (error: any) {
      alert('删除过程中出错: ' + error.message)
    }
  }
}
</script>

<template>
  <div v-if="ui.sidebarVisible" class="main-sidebar">
    <div class="sidebar-header">
      {{ activeItemTitle }}
    </div>
    <div class="sidebar-content">
      <!-- 侧边栏内容区域 -->
      <div v-if="ui.activeActivity === 'extensions'" class="extensions-view">
        <div class="search-section">
          <input
            v-model="searchQuery"
            type="text"
            placeholder="搜索扩展..."
            class="search-input"
          />
        </div>
        <div class="install-section">
          <button class="install-btn" @click="installExternalPlugin">
            从外部安装插件
          </button>
        </div>
        <div class="plugin-list">
          <div
            v-for="plugin in filteredPlugins"
            :key="plugin.id"
            :class="['plugin-item', { active: ui.activeTabId === `plugin:${plugin.id}` || ui.activeTabId === `settings:${plugin.id}` }]"
            @click="openPlugin(plugin.id)"
            @contextmenu="showContextMenu($event, plugin.id)"
          >
            <div class="plugin-main-info">
              <div class="plugin-info">
                <span class="plugin-name">{{ plugin.config.name }}</span>
                <span class="plugin-version">v{{ plugin.config.version }}</span>
              </div>
            </div>
            <div class="plugin-desc">{{ plugin.config.description }}</div>
          </div>
        </div>
      </div>
    </div>
    
    <!-- 右键菜单 -->
    <div
      v-if="contextMenu.visible"
      class="context-menu"
      :style="{ top: contextMenu.y + 'px', left: contextMenu.x + 'px' }"
    >
      <div class="menu-item" @click="contextMenu.pluginId && openSettings(contextMenu.pluginId)">设置扩展</div>
      <div class="menu-item delete" @click="contextMenu.pluginId && uninstallPlugin(contextMenu.pluginId)">彻底删除</div>
    </div>
  </div>
</template>

<style scoped>
.main-sidebar {
  width: 250px;
  background-color: var(--vscode-sideBar-background);
  color: var(--vscode-sideBar-foreground);
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--vscode-sideBar-border);
}

.sidebar-header {
  height: 35px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.sidebar-content {
  flex: 1;
  overflow-y: auto;
}

.extensions-view {
  padding: 10px;
}

.search-section {
  margin-bottom: 12px;
}

.search-input {
  width: 100%;
  padding: 4px 8px;
  background-color: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  outline: none;
  font-size: 13px;
}

.search-input:focus {
  border-color: var(--vscode-focusBorder);
}

.install-section {
  margin-bottom: 20px;
}

.install-btn {
  width: 100%;
  padding: 8px;
  background-color: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border: none;
  cursor: pointer;
}

.install-btn:hover {
  background-color: var(--vscode-button-hoverBackground);
}

.plugin-item {
  padding: 12px 8px;
  border-bottom: 1px solid var(--vscode-sideBar-border);
  cursor: pointer;
  transition: background-color 0.2s;
}

.plugin-item:hover {
  background-color: var(--vscode-list-hoverBackground);
}

.plugin-item.active {
  background-color: var(--vscode-list-activeSelectionBackground);
  color: var(--vscode-menu-selectionForeground);
}

.plugin-item.active .plugin-desc {
  color: #dddddd;
}

.plugin-item.active .plugin-version {
  color: #cccccc;
}

.plugin-main-info {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.delete-btn {
  background: transparent;
  color: #f44336;
  border: 1px solid #f44336;
  border-radius: 2px;
  padding: 2px 6px;
  font-size: 10px;
  cursor: pointer;
  opacity: 0.7;
}

.delete-btn:hover {
  opacity: 1;
  background: rgba(244, 67, 54, 0.1);
}

.plugin-name {
  font-weight: bold;
}

.plugin-version {
  font-size: 0.8em;
  opacity: 0.7;
  margin-left: 8px;
}

.plugin-desc {
  font-size: 0.9em;
  opacity: 0.8;
  margin-top: 4px;
}

.context-menu {
  position: fixed;
  background: var(--vscode-menu-background);
  color: var(--vscode-menu-foreground);
  border: 1px solid var(--vscode-menu-border);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  z-index: 1000;
  padding: 4px 0;
  min-width: 120px;
}

.menu-item {
  padding: 4px 12px;
  cursor: pointer;
  font-size: 13px;
}

.menu-item:hover {
  background: var(--vscode-menu-selectionBackground);
  color: var(--vscode-menu-selectionForeground);
}

.menu-item.delete {
  color: #f44336;
}
</style>
