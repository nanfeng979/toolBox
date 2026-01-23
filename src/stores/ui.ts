import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface ActivityBarItem {
  id: string
  icon: string
  title: string
}

export interface SidebarPanel {
  id: string
  title: string
  component?: string
  visible: boolean
}

export interface StatusItem {
  id: string
  text?: string
  icon?: string
  position: 'left' | 'right'
}

export interface MenuItem {
  id: string
  label: string
  children?: MenuItem[]
}

export interface EditorTab {
  id: string
  title: string
  icon?: string
  type: 'plugin' | 'settings' | 'welcome'
  pluginId?: string
}

export const useUIStore = defineStore('ui', () => {
  // 活动栏项目
  const activityBarItems = ref<ActivityBarItem[]>([
    { id: 'explorer', icon: 'files', title: '资源管理器' },
    { id: 'search', icon: 'search', title: '搜索' },
    { id: 'git', icon: 'source-control', title: '源代码管理' },
    { id: 'debug', icon: 'debug-alt', title: '运行和调试' },
    { id: 'extensions', icon: 'extensions', title: '扩展' },
  ])

  // 标签页列表
  const tabs = ref<EditorTab[]>([])
  // 当前活动标签页 ID
  const activeTabId = ref<string | null>(null)

  // 设置活动的设置页面插件ID (用于查看插件详情/配置)
  const settingsPluginId = ref<string | null>(null)

  // 当前活动项
  const activeActivity = ref('explorer')

  // 主侧边栏可见性
  const sidebarVisible = ref(true)

  // 主侧边栏宽度
  const sidebarWidth = ref(250)

  // 面板可见性
  const panelVisible = ref(false)

  // 菜单栏项目
  const menuItems = ref<MenuItem[]>([
    { id: 'file', label: '文件', children: [] },
    { id: 'edit', label: '编辑', children: [] },
    { id: 'selection', label: '选择', children: [] },
    { id: 'view', label: '视图', children: [] },
    { id: 'go', label: '转到', children: [] },
    { id: 'run', label: '运行', children: [] },
    { id: 'terminal', label: '终端', children: [] },
    { id: 'help', label: '帮助', children: [] },
  ])

  // 状态栏项目
  const statusItems = ref<StatusItem[]>([
    { id: 'branch', text: 'main', position: 'left' },
    { id: 'sync', icon: 'sync', position: 'right' },
    { id: 'errors', text: '0 Errors, 0 Warnings', position: 'right' },
  ])

  // Actions
  function setActiveActivity(id: string) {
    activeActivity.value = id
  }

  function toggleSidebar() {
    sidebarVisible.value = !sidebarVisible.value
  }

  function togglePanel() {
    panelVisible.value = !panelVisible.value
  }

  const addActivityBarItem = (item: ActivityBarItem) => {
    if (!activityBarItems.value.find(i => i.id === item.id)) {
      activityBarItems.value.push(item)
    }
  }

  const removeActivityBarItem = (id: string) => {
    console.log('Removing activity bar item:', id)
    const index = activityBarItems.value.findIndex(i => i.id === id)
    if (index !== -1) {
      activityBarItems.value.splice(index, 1)
      if (activeActivity.value === id) {
        activeActivity.value = 'explorer'
      }
    }
  }

  const setSettingsPlugin = (id: string | null) => {
    settingsPluginId.value = id
    if (id) {
      activeActivity.value = 'settings'
    }
  }

  const openTab = (tab: EditorTab) => {
    // 检查标签页是否已打开
    const existingTab = tabs.value.find(t => t.id === tab.id)
    if (!existingTab) {
      tabs.value.push(tab)
    }
    activeTabId.value = tab.id
  }

  const closeTab = (id: string) => {
    const index = tabs.value.findIndex(t => t.id === id)
    if (index !== -1) {
      tabs.value.splice(index, 1)
      
      // 如果关闭的是当前活动标签，切换到另一个标签（如果存在）
      if (activeTabId.value === id) {
        if (tabs.value.length > 0) {
          activeTabId.value = tabs.value[Math.max(0, index - 1)].id
        } else {
          activeTabId.value = null
          // 如果没有标签了，且当前活动项是插件，则切换回资源管理器
          const isPluginActivity = activityBarItems.value.some(item => item.id === activeActivity.value && item.id !== 'explorer' && item.id !== 'extensions')
          if (isPluginActivity) {
            activeActivity.value = 'explorer'
          }
        }
      }
    }
  }

  const setActiveTab = (id: string) => {
    activeTabId.value = id
    
    // 同步活动栏高亮
    const tab = tabs.value.find(t => t.id === id)
    if (tab?.type === 'plugin' && tab.pluginId) {
      activeActivity.value = tab.pluginId
    } else if (tab?.type === 'settings') {
      activeActivity.value = 'extensions'
    }
  }

  return {
    // Actions
    setActiveActivity,
    toggleSidebar,
    togglePanel,
    addActivityBarItem,
    removeActivityBarItem,
    setSettingsPlugin,
    openTab,
    closeTab,
    setActiveTab,
    // State
    activityBarItems,
    activeActivity,
    settingsPluginId,
    tabs,
    activeTabId,
    sidebarVisible,
    sidebarWidth,
    panelVisible,
    menuItems,
    statusItems,
  }
})
