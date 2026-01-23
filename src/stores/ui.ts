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

export const useUIStore = defineStore('ui', () => {
  // 活动栏项目
  const activityBarItems = ref<ActivityBarItem[]>([
    { id: 'explorer', icon: 'files', title: '资源管理器' },
    { id: 'search', icon: 'search', title: '搜索' },
    { id: 'git', icon: 'source-control', title: '源代码管理' },
    { id: 'debug', icon: 'debug-alt', title: '运行和调试' },
    { id: 'extensions', icon: 'extensions', title: '扩展' },
    { id: 'hello-world', icon: 'heart', title: 'Hello World' },
  ])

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

  return {
    activityBarItems,
    activeActivity,
    sidebarVisible,
    sidebarWidth,
    panelVisible,
    menuItems,
    statusItems,
    setActiveActivity,
    toggleSidebar,
    togglePanel,
  }
})
