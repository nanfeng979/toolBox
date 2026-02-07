<script setup lang="ts">
import { watch, onMounted, computed } from 'vue'
import { usePluginStore } from '@/stores/plugin'
import { useUIStore } from '@/stores/ui'
import type { PluginConfig } from '@/types/plugin'
import TabBar from './TabBar.vue'

const pluginStore = usePluginStore()
const ui = useUIStore()

const activeTab = computed(() => {
  return ui.tabs.find(t => t.id === ui.activeTabId) || null
})

// 获取所有插件类型的标签页
const pluginTabs = computed(() => {
  return ui.tabs.filter(t => t.type === 'plugin' && t.pluginId)
})

function getPlugin(id: string) {
  return pluginStore.getPlugin(id)
}

function isPluginEnabled(id: string) {
  const activity = ui.activityBarItems.find(item => item.id === id)
  return !!activity
}

async function togglePluginEnabled(id: string) {
  const plugin = pluginStore.getPlugin(id)
  if (!plugin) return

  const willEnable = !isPluginEnabled(id)

  if (!willEnable) {
    ui.removeActivityBarItem(id)
  } else {
    ui.addActivityBarItem({
      id: plugin.id,
      icon: plugin.config.icon || 'package',
      title: plugin.config.name
    })
  }

  // 尝试持久化到对应插件目录下的 plugin.config.json
  try {
    plugin.config.enabled = willEnable

    // 列出插件目录下的文件以获取绝对路径（主进程会将相对路径解析为应用目录下的绝对路径）
    const relDir = `src/plugins/${plugin.config.category || 'external'}/${plugin.id}`
    // @ts-ignore
    const listRes = await window.electron.listFiles(relDir, ['.json'])
    let targetPath: string | null = null
    if (listRes && listRes.success && Array.isArray(listRes.files)) {
      const found = listRes.files.find((f: any) => f.name === 'plugin.config.json')
      if (found) targetPath = found.path
    }

    if (!targetPath) {
      console.warn('plugin.config.json not found for', plugin.id, 'skip persisting')
      return
    }

    const content = JSON.stringify(plugin.config, null, 2)
    const arrayBuffer = new TextEncoder().encode(content).buffer
    // @ts-ignore
    const writeRes = await window.electron.writeFileToPath(arrayBuffer, targetPath)
    if (!writeRes || !writeRes.success) {
      console.error('Failed to write plugin.config.json:', writeRes?.error)
    }
  } catch (err) {
    console.error('Error persisting plugin config:', err)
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

// 监听活动栏切换，处理插件激活
watch(
  () => ui.activeActivity,
  (activityId) => {
    const plugin = pluginStore.getPlugin(activityId)
    if (plugin) {
      ui.openTab({
        id: `plugin:${plugin.id}`,
        title: plugin.config.name,
        icon: plugin.config.icon,
        type: 'plugin',
        pluginId: plugin.id
      })
    }
  }
)

// 监听活动标签变化，自动加载对应插件组件
watch(
  () => ui.activeTabId,
  async (tabId) => {
    if (tabId?.startsWith('plugin:')) {
      const pluginId = tabId.replace('plugin:', '')
      await pluginStore.loadPluginComponent(pluginId)
    }
  }
)
</script>

<template>
  <div class="editor-area">
    <TabBar />
    
    <div class="editor-container">
      <!-- 插件设置页 -->
      <div v-if="activeTab?.type === 'settings'" class="settings-page">
        <div v-if="pluginStore.getPlugin(activeTab.pluginId || '')" class="settings-content">
          <h1>设置: {{ pluginStore.getPlugin(activeTab.pluginId!)?.config.name }}</h1>
          <div class="settings-section">
            <h3>基本信息</h3>
            <p>ID: {{ activeTab.pluginId }}</p>
            <p>版本: {{ pluginStore.getPlugin(activeTab.pluginId!)?.config.version }}</p>
            <p>描述: {{ pluginStore.getPlugin(activeTab.pluginId!)?.config.description }}</p>
          </div>
          <div class="settings-section">
            <h3>偏好设置</h3>
            <div class="setting-item">
              <label>
                <input 
                  type="checkbox" 
                  :checked="activeTab.pluginId ? isPluginEnabled(activeTab.pluginId) : false"
                  @change="activeTab.pluginId && togglePluginEnabled(activeTab.pluginId)"
                >
                在活动栏显示图标
              </label>
            </div>
          </div>
          <div class="settings-section">
            <h3>配置明细 (JSON)</h3>
            <pre class="config-raw">{{ JSON.stringify(pluginStore.getPlugin(activeTab.pluginId!)?.config, null, 2) }}</pre>
          </div>
        </div>
      </div>

      <!-- 渲染活动插件 (改为渲染所有打开的插件Tab并控制显隐) -->
      <template v-for="tab in pluginTabs" :key="tab.id">
        <div 
          v-show="activeTab?.id === tab.id" 
          class="editor-content"
          style="height: 100%;"
        >
          <template v-if="getPlugin(tab.pluginId!)">
            <component
              v-if="getPlugin(tab.pluginId!)?.component"
              :is="getPlugin(tab.pluginId!)?.component"
              :config="getPlugin(tab.pluginId!)?.config"
            />

            <!-- 插件加载错误提示 -->
            <div v-else-if="getPlugin(tab.pluginId!)?.error" class="error-message">
              <h2>Plugin Error</h2>
              <p>{{ getPlugin(tab.pluginId!)?.error }}</p>
            </div>

            <!-- 插件加载中 -->
            <div v-else class="loading-message">
              <p>Loading plugin...</p>
            </div>
          </template>
        </div>
      </template>

      <!-- 欢迎消息 (如果没有活动标签) -->
      <div v-if="!activeTab" class="welcome-message">
        <h2>欢迎使用 ToolBox</h2>
        <p>从活动栏、侧边栏或搜索打开一个项目开始</p>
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

.editor-container {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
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
