<script setup lang="ts">
import { watch, onMounted } from 'vue'
import { usePluginStore } from '@/stores/plugin'
import { useUIStore } from '@/stores/ui'
import type { PluginConfig } from '@/types/plugin'

const pluginStore = usePluginStore()
const ui = useUIStore()

function isPluginEnabled(id: string) {
  const activity = ui.activityBarItems.find(item => item.id === id)
  return !!activity
}

function togglePluginEnabled(id: string) {
  const plugin = pluginStore.getPlugin(id)
  if (!plugin) return

  if (isPluginEnabled(id)) {
    ui.removeActivityBarItem(id)
  } else {
    ui.addActivityBarItem({
      id: plugin.id,
      icon: plugin.config.icon || 'package',
      title: plugin.config.name
    })
  }
}

// 初始化：注册示例插件
onMounted(async () => {
  const config: PluginConfig = {
    id: 'hello-world',
    name: 'Hello World',
    version: '1.0.0',
    author: 'ToolBox',
    description: 'A simple hello world plugin',
    main: 'main.vue',
    icon: 'smile',
    category: 'examples',
    dependencies: {}
  }
  pluginStore.registerPlugin(config)
})

// 监听活动栏切换，设置活动插件
watch(
  () => ui.activeActivity,
  (activityId) => {
    // 如果是插件 ID，设置为活动插件
    if (pluginStore.getPlugin(activityId)) {
      pluginStore.setActivePlugin(activityId)
    } else {
      pluginStore.setActivePlugin(null)
    }
  }
)

// 监听活动插件变化，自动加载插件组件
watch(
  () => pluginStore.activePluginId,
  async (pluginId) => {
    if (pluginId) {
      await pluginStore.loadPluginComponent(pluginId)
    }
  }
)
</script>

<template>
  <div class="editor-area">
    <!-- 插件设置页 -->
    <div v-if="ui.activeActivity === 'settings'" class="settings-page">
      <div v-if="pluginStore.getPlugin(ui.settingsPluginId || '')" class="settings-content">
        <h1>设置: {{ pluginStore.getPlugin(ui.settingsPluginId!)?.config.name }}</h1>
        <div class="settings-section">
          <h3>基本信息</h3>
          <p>ID: {{ ui.settingsPluginId }}</p>
          <p>版本: {{ pluginStore.getPlugin(ui.settingsPluginId!)?.config.version }}</p>
          <p>描述: {{ pluginStore.getPlugin(ui.settingsPluginId!)?.config.description }}</p>
        </div>
        <div class="settings-section">
          <h3>偏好设置</h3>
          <div class="setting-item">
            <label>
              <input 
                type="checkbox" 
                :checked="isPluginEnabled(ui.settingsPluginId!)"
                @change="togglePluginEnabled(ui.settingsPluginId!)"
              >
              在活动栏显示图标
            </label>
          </div>
        </div>
        <div class="settings-section">
          <h3>配置明细 (JSON)</h3>
          <pre class="config-raw">{{ JSON.stringify(pluginStore.getPlugin(ui.settingsPluginId!)?.config, null, 2) }}</pre>
        </div>
      </div>
      <div v-else class="welcome-message">
        <p>未选择设置项</p>
      </div>
    </div>

    <div v-else class="editor-content">
      <!-- 渲染活动插件 -->
      <component
        v-if="pluginStore.activePlugin?.component"
        :is="pluginStore.activePlugin.component"
      />

      <!-- 插件加载错误提示 -->
      <div v-else-if="pluginStore.activePlugin?.error" class="error-message">
        <h2>Plugin Error</h2>
        <p>{{ pluginStore.activePlugin.error }}</p>
      </div>

      <!-- 插件加载中 -->
      <div v-else-if="pluginStore.activePlugin && !pluginStore.activePlugin.loaded" class="loading-message">
        <p>Loading plugin...</p>
      </div>

      <!-- 欢迎消息 -->
      <div v-else class="welcome-message">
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
  padding: 0;
}

.welcome-message {
  text-align: center;
  margin-top: 100px;
  opacity: 0.5;
}

.error-message {
  padding: 20px;
  color: var(--vscode-errorForeground);
  background-color: var(--vscode-editor-background);
}

.error-message h2 {
  margin-bottom: 10px;
}

.loading-message {
  text-align: center;
  margin-top: 100px;
  opacity: 0.7;
}

.settings-page {
  padding: 40px;
  color: var(--vscode-foreground);
  max-width: 800px;
  margin: 0 auto;
  height: 100%;
  overflow-y: auto;
}

.settings-section {
  margin-bottom: 30px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--vscode-sideBar-border);
}

.setting-item {
  margin-top: 10px;
}

.config-raw {
  background: #1e1e1e;
  padding: 15px;
  border-radius: 4px;
  border: 1px solid var(--vscode-sideBar-border);
  overflow-x: auto;
  font-family: monospace;
  font-size: 12px;
  color: #d4d4d4;
  text-align: left;
}
</style>
