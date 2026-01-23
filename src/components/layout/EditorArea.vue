<script setup lang="ts">
import { watch, onMounted } from 'vue'
import { usePluginStore } from '@/stores/plugin'
import { useUIStore } from '@/stores/ui'
import type { PluginConfig } from '@/types/plugin'

const pluginStore = usePluginStore()
const ui = useUIStore()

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
    <div class="editor-content">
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
</style>
