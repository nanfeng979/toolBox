# VSCode 风格项目实施计划

## 项目目标
构建一个 VSCode 风格的桌面应用，支持从外部导入插件项目，每个插件是一个独立页面，包含 Vue 组件和配置文件。

## 技术选型
- **状态管理**: Pinia
- **图标库**: VSCode Codicons (通过 @vscode/codicons)
- **CSS 风格**: VSCode CSS Variables (自定义实现，完全匹配 VSCode 主题)
- **框架**: Vue 3 + TypeScript + Vite + Electron

---

## 目录结构设计

```
src/
├── main.ts                     # 入口文件
├── App.vue                     # 根组件
├── style.css                   # 全局样式 (VSCode 主题变量)
├── types/                      # 类型定义
│   ├── plugin.d.ts            # 插件类型定义
│   └── index.d.ts             # 全局类型
├── stores/                     # Pinia 状态管理
│   ├── plugin.ts              # 插件管理 store
│   ├── ui.ts                  # UI 状态 store (侧边栏、面板等)
│   └── theme.ts               # 主题 store
├── components/                 # Vue 组件
│   ├── layout/                # 布局组件
│   │   ├── MenuBar.vue        # 菜单栏
│   │   ├── ActivityBar.vue    # 活动栏
│   │   ├── MainSidebar.vue    # 主侧栏
│   │   ├── AuxiliarySidebar.vue # 辅助侧栏
│   │   ├── Panel.vue          # 面板
│   │   ├── StatusBar.vue      # 状态栏
│   │   └── EditorArea.vue     # 编辑区域
│   └── common/                # 通用组件
│       ├── Icon.vue           # 图标组件 (Codicons)
│       └── ToolbarButton.vue  # 工具栏按钮
├── composables/                # 组合式函数
│   ├── usePluginLoader.ts     # 插件加载逻辑
│   ├── useTheme.ts            # 主题切换逻辑
│   └── useElectron.ts         # Electron API 封装
├── services/                   # 服务层
│   ├── pluginLoader.ts        # 插件加载服务
│   ├── pluginRegistry.ts      # 插件注册表
│   └── electronIPC.ts         # Electron IPC 通信
├── router/                     # 路由 (如需要)
│   └── index.ts
└── utils/                      # 工具函数
    └── fileLoader.ts          # 文件加载器

plugins/                        # 外部插件目录 (生产环境动态加载)
└── examples/                   # 示例插件
    └── hello-world/
        ├── plugin.config.json # 插件配置
        ├── main.vue           # 主组件
        └── components/        # 子组件
```

---

## 第一阶段：核心 UI 布局 (已完成)

### 步骤 1: 安装依赖 (已完成)

```bash
npm install pinia @vscode/codicons
npm install -D @types/node
```

---

### 步骤 2: 创建 VSCode CSS 主题变量 (已完成)

**文件**: `src/style.css`

```css
/* VSCode 主题颜色变量 - 参考官方 */
:root {
  /* 基础颜色 */
  --vscode-font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif;
  --vscode-font-size: 13px;

  /* 背景色 */
  --vscode-editor-background: #1e1e1e;
  --vscode-sideBar-background: #252526;
  --vscode-activityBar-background: #333333;
  --vscode-statusBar-background: #007acc;
  --vscode-statusBar-noFolderBackground: #68217a;
  --vscode-panel-background: #1e1e1e;

  /* 文本颜色 */
  --vscode-foreground: #cccccc;
  --vscode-sideBar-foreground: #bbbbbb;
  --vscode-statusBar-foreground: #ffffff;
  --vscode-panel-foreground: #cccccc;

  /* 边框颜色 */
  --vscode-sideBar-border: #000000;
  --vscode-panel-border: #000000;
  --vscode-activityBar-border: #000000;

  /* 活动栏 */
  --vscode-activityBar-inactiveForeground: #858585;
  --vscode-activityBar-activeForeground: #ffffff;
  --vscode-activityBar-activeBackground: #2c2c2c;

  /* 菜单栏 */
  --vscode-menu-background: #3c3c3c;
  --vscode-menu-foreground: #cccccc;
  --vscode-menu-selectionBackground: #094771;
  --vscode-menu-selectionForeground: #ffffff;

  /* 悬停状态 */
  --vscode-list-hoverBackground: #2a2d2e;
  --vscode-list-activeSelectionBackground: #094771;
  --vscode-toolbar-hoverBackground: #2a2d2e;

  /* 输入框 */
  --vscode-input-background: #3c3c3c;
  --vscode-input-foreground: #cccccc;
  --vscode-input-border: #3c3c3c;
}

/* 全局样式重置 */
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  font-family: var(--vscode-font-family);
  font-size: var(--vscode-font-size);
  color: var(--vscode-foreground);
  background-color: var(--vscode-editor-background);
  overflow: hidden;
}

#app {
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: column;
}
```

---

### 步骤 3: 创建 Pinia 状态管理 (已完成)

**文件**: `src/stores/ui.ts`

```typescript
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

export const useUIStore = defineStore('ui', () => {
  // 活动栏项目
  const activityBarItems = ref<ActivityBarItem[]>([
    { id: 'explorer', icon: 'files', title: '资源管理器' },
    { id: 'search', icon: 'search', title: '搜索' },
    { id: 'git', icon: 'source-control', title: '源代码管理' },
    { id: 'debug', icon: 'debug-alt', title: '运行和调试' },
    { id: 'extensions', icon: 'extensions', title: '扩展' },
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
  const menuItems = ref([
    { id: 'file', label: '文件', children: [...] },
    { id: 'edit', label: '编辑', children: [...] },
    { id: 'selection', label: '选择', children: [...] },
    { id: 'view', label: '视图', children: [...] },
    { id: 'go', label: '转到', children: [...] },
    { id: 'run', label: '运行', children: [...] },
    { id: 'terminal', label: '终端', children: [...] },
    { id: 'help', label: '帮助', children: [...] },
  ])

  // 状态栏项目
  const statusItems = ref([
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
```

---

### 步骤 4: 创建图标组件 (已完成)

**文件**: `src/components/common/Icon.vue`

```typescript
<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  name: string
  size?: number
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  size: 16,
  class: '',
})

// 动态导入 VSCode Codicons
const iconSvg = computed(() => {
  // VSCode Codicons 使用 codicon-[name] 类名
  return `<i class="codicon codicon-${props.name}"></i>`
})
</script>

<template>
  <span
    class="vscode-icon"
    :class="props.class"
    :style="{ fontSize: `${size}px`, width: `${size}px`, height: `${size}px` }"
    v-html="iconSvg"
  />
</template>

<style>
/* 导入 VSCode Codicons */
@import '@vscode/codicons/dist/codicon.css';

.vscode-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.vscode-icon .codicon {
  font-size: inherit;
  width: 100%;
  height: 100%;
}
</style>
```

---

### 步骤 5: 创建布局组件 (已完成)

**文件**: `src/components/layout/MenuBar.vue`

```typescript
<script setup lang="ts">
import { useUIStore } from '@/stores/ui'

const ui = useUIStore()
</script>

<template>
  <div class="menu-bar">
    <div class="menu-item" v-for="menu in ui.menuItems" :key="menu.id">
      {{ menu.label }}
    </div>
  </div>
</template>

<style scoped>
.menu-bar {
  height: 30px;
  background-color: var(--vscode-menu-background);
  color: var(--vscode-menu-foreground);
  display: flex;
  align-items: center;
  padding: 0 8px;
  border-bottom: 1px solid var(--vscode-sideBar-border);
}

.menu-item {
  padding: 0 8px;
  cursor: pointer;
  font-size: 13px;
  user-select: none;
}

.menu-item:hover {
  background-color: var(--vscode-list-hoverBackground);
}
</style>
```

---

**文件**: `src/components/layout/ActivityBar.vue`

```typescript
<script setup lang="ts">
import Icon from '@/components/common/Icon.vue'
import { useUIStore } from '@/stores/ui'

const ui = useUIStore()
</script>

<template>
  <div class="activity-bar">
    <div
      v-for="item in ui.activityBarItems"
      :key="item.id"
      :class="['activity-item', { active: ui.activeActivity === item.id }]"
      :title="item.title"
      @click="ui.setActiveActivity(item.id)"
    >
      <Icon :name="item.icon" :size="24" />
    </div>
  </div>
</template>

<style scoped>
.activity-bar {
  width: 48px;
  background-color: var(--vscode-activityBar-background);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 4px;
  border-right: 1px solid var(--vscode-activityBar-border);
}

.activity-item {
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--vscode-activityBar-inactiveForeground);
}

.activity-item:hover {
  color: var(--vscode-activityBar-activeForeground);
}

.activity-item.active {
  color: var(--vscode-activityBar-activeForeground);
  border-left: 2px solid var(--vscode-activityBar-activeForeground);
}
</style>
```

---

**文件**: `src/components/layout/MainSidebar.vue`

```typescript
<script setup lang="ts">
import { useUIStore } from '@/stores/ui'

const ui = useUIStore()
</script>

<template>
  <div v-if="ui.sidebarVisible" class="main-sidebar">
    <div class="sidebar-header">
      <!-- 侧边栏标题 -->
    </div>
    <div class="sidebar-content">
      <!-- 侧边栏内容区域 -->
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
</style>
```

---

**文件**: `src/components/layout/StatusBar.vue`

```typescript
<script setup lang="ts">
import Icon from '@/components/common/Icon.vue'
import { useUIStore } from '@/stores/ui'

const ui = useUIStore()
</script>

<template>
  <div class="status-bar">
    <div class="status-left">
      <div v-for="item in ui.statusItems.filter(i => i.position === 'left')" :key="item.id">
        {{ item.text }}
      </div>
    </div>
    <div class="status-right">
      <div v-for="item in ui.statusItems.filter(i => i.position === 'right')" :key="item.id" class="status-item">
        <Icon v-if="item.icon" :name="item.icon" :size="12" />
        <span v-if="item.text">{{ item.text }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.status-bar {
  height: 22px;
  background-color: var(--vscode-statusBar-background);
  color: var(--vscode-statusBar-foreground);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  font-size: 12px;
  user-select: none;
}

.status-left, .status-right {
  display: flex;
  align-items: center;
  gap: 12px;
}

.status-item {
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}

.status-item:hover {
  opacity: 0.8;
}
</style>
```

---

**文件**: `src/components/layout/EditorArea.vue`

```typescript
<script setup lang="ts">
// 编辑区域 - 用于渲染插件内容
</script>

<template>
  <div class="editor-area">
    <div class="editor-content">
      <!-- 插件内容将在这里渲染 -->
      <div class="welcome-message">
        <h2>欢迎使用 ToolBox</h2>
        <p>从活动栏选择一个项目开始</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor-area {
  flex: 1;
  background-color: var(--vscode-editor-background);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.editor-content {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
}

.welcome-message {
  text-align: center;
  margin-top: 100px;
  opacity: 0.5;
}
</style>
```

---

### 步骤 6: 更新根组件 (已完成)

**文件**: `src/App.vue`

```typescript
<script setup lang="ts">
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import MenuBar from '@/components/layout/MenuBar.vue'
import ActivityBar from '@/components/layout/ActivityBar.vue'
import MainSidebar from '@/components/layout/MainSidebar.vue'
import StatusBar from '@/components/layout/StatusBar.vue'
import EditorArea from '@/components/layout/EditorArea.vue'

// 初始化 Pinia
const pinia = createPinia()
</script>

<template>
  <div class="app-container">
    <!-- 菜单栏 -->
    <MenuBar />

    <!-- 主体区域 -->
    <div class="main-area">
      <!-- 活动栏 -->
      <ActivityBar />

      <!-- 侧边栏 + 编辑器 -->
      <div class="content-area">
        <MainSidebar />
        <EditorArea />
      </div>
    </div>

    <!-- 状态栏 -->
    <StatusBar />
  </div>
</template>

<style scoped>
.app-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.main-area {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.content-area {
  flex: 1;
  display: flex;
  overflow: hidden;
}
</style>
```

---

### 步骤 7: 更新 main.ts (已完成)

**文件**: `src/main.ts`

```typescript
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './style.css'

const app = createApp(App)
app.use(createPinia())
app.mount('#app')
```

---

## 第二阶段：插件系统 (后续实现)

### 插件配置格式

```json
{
  "id": "hello-world",
  "name": "Hello World",
  "version": "1.0.0",
  "author": "Your Name",
  "description": "A sample plugin",
  "main": "./main.vue",
  "icon": "smile",
  "category": "examples",
  "dependencies": {}
}
```

### 插件加载机制
- 动态导入 Vue 组件
- 插件注册表管理
- 插件生命周期管理

---

## 关键文件清单

### 已创建的文件
1. `src/stores/ui.ts` - UI 状态管理
2. `src/components/common/Icon.vue` - 图标组件
3. `src/components/layout/MenuBar.vue` - 菜单栏
4. `src/components/layout/ActivityBar.vue` - 活动栏
5. `src/components/layout/MainSidebar.vue` - 主侧栏
6. `src/components/layout/StatusBar.vue` - 状态栏
7. `src/components/layout/EditorArea.vue` - 编辑区域

### 已修改的文件
1. `src/style.css` - 添加 VSCode CSS 变量
2. `src/App.vue` - 更新布局结构
3. `src/main.ts` - 添加 Pinia
4. `package.json` - 添加依赖

---

## 验证步骤

1. **运行应用**
   ```bash
   npm run dev
   ```
   - 验证 Electron 窗口打开
   - 验证菜单栏、活动栏、侧边栏、状态栏正确显示
   - 验证 VSCode 主题样式正确应用

2. **测试 UI 交互**
   - 点击活动栏图标，验证高亮状态
   - 验证悬停效果
   - 验证布局响应式（侧边栏显示/隐藏）

3. **视觉验证**
   - 对比 VSCode 官方界面
   - 验证颜色、间距、字体大小
   - 验证图标显示正确
