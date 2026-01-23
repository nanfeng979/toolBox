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

### 已完成工作

| 步骤 | 文件 | 说明 |
|------|------|------|
| 1 | package.json | 安装依赖：pinia, @vscode/codicons |
| 2 | src/style.css | VSCode 主题 CSS 变量及全局样式 |
| 3 | src/stores/ui.ts | Pinia UI 状态管理 (活动栏、侧边栏、面板等) |
| 4 | src/components/common/Icon.vue | VSCode Codicons 图标组件 |
| 5 | src/components/layout/MenuBar.vue | 顶部菜单栏 |
| 6 | src/components/layout/ActivityBar.vue | 左侧活动栏 |
| 7 | src/components/layout/MainSidebar.vue | 主侧边栏 |
| 8 | src/components/layout/StatusBar.vue | 底部状态栏 |
| 9 | src/components/layout/EditorArea.vue | 中间编辑区域 |
| 10 | src/App.vue | 根组件布局整合 |
| 11 | src/main.ts | 入口文件，初始化 Pinia |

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
