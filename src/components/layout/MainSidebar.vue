<script setup lang="ts">
import { computed } from 'vue'
import { useUIStore } from '@/stores/ui'

const ui = useUIStore()

const activeItemTitle = computed(() => {
  const item = ui.activityBarItems.find(item => item.id === ui.activeActivity)
  return item ? item.title : ''
})
</script>

<template>
  <div v-if="ui.sidebarVisible" class="main-sidebar">
    <div class="sidebar-header">
      {{ activeItemTitle }}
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
