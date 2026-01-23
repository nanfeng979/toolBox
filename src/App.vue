<script setup lang="ts">
import { onMounted } from 'vue'
import MenuBar from '@/components/layout/MenuBar.vue'
import ActivityBar from '@/components/layout/ActivityBar.vue'
import MainSidebar from '@/components/layout/MainSidebar.vue'
import StatusBar from '@/components/layout/StatusBar.vue'
import EditorArea from '@/components/layout/EditorArea.vue'
import { usePluginStore } from '@/stores/plugin'
import { useUIStore } from '@/stores/ui'

const pluginStore = usePluginStore()
const ui = useUIStore()

onMounted(async () => {
  try {
    // 首次启动扫描所有已安装插件
    // @ts-ignore
    const configs = await window.electron.scanPlugins()
    for (const config of configs) {
      if (!pluginStore.getPlugin(config.id)) {
        pluginStore.registerPlugin(config)
        // 如果插件配置为启用且不在活动栏，则添加它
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
    console.error('Initial plugin scan failed:', error)
  }
})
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
