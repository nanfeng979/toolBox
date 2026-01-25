<script setup lang="ts">
import Icon from '@/components/common/Icon.vue'
import { useUIStore } from '@/stores/ui'
import { usePluginStore } from '@/stores/plugin'

const ui = useUIStore()
const pluginStore = usePluginStore()

function handleActivityClick(id: string) {
  if (ui.activeActivity === id) {
    // 如果当前已激活，再次点击则切换侧边栏可见性
    ui.toggleSidebar()
  } else {
    ui.setActiveActivity(id)
    // 如果切换到新活动，确保侧边栏可见
    if (!ui.sidebarVisible) ui.toggleSidebar()
    // 如果点击的是插件图标，同步打开/切换到标签页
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
}
</script>

<template>
  <div class="activity-bar">
    <div
      v-for="item in ui.activityBarItems"
      :key="item.id"
      :class="['activity-item', { active: ui.activeActivity === item.id }]"
      :title="item.title"
      @click="handleActivityClick(item.id)"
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
