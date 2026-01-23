<script setup lang="ts">
import { useUIStore } from '@/stores/ui'
import Icon from '@/components/common/Icon.vue'

const ui = useUIStore()

function handleTabClick(id: string) {
  ui.setActiveTab(id)
}

function handleCloseClick(e: MouseEvent, id: string) {
  e.stopPropagation()
  ui.closeTab(id)
}
</script>

<template>
  <div class="tab-bar-container" v-if="ui.tabs.length > 0">
    <div
      v-for="tab in ui.tabs"
      :key="tab.id"
      :class="['tab-item', { active: ui.activeTabId === tab.id }]"
      @click="handleTabClick(tab.id)"
      :title="tab.title"
    >
      <div class="tab-icon">
        <Icon :name="tab.icon || 'file'" :size="14" />
      </div>
      <div class="tab-label">{{ tab.title }}</div>
      <div class="tab-close" @click="handleCloseClick($event, tab.id)">
        <Icon name="close" :size="14" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.tab-bar-container {
  height: 35px;
  background-color: var(--vscode-editorGroupHeader-tabsBackground);
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
}

.tab-bar-container::-webkit-scrollbar {
  display: none;
}

.tab-item {
  min-width: 120px;
  max-width: 200px;
  height: 35px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  background-color: var(--vscode-tab-inactiveBackground);
  color: var(--vscode-tab-inactiveForeground);
  border-right: 1px solid var(--vscode-tab-border);
  cursor: pointer;
  user-select: none;
  position: relative;
  font-size: 13px;
}

.tab-item:hover {
  background-color: var(--vscode-tab-hoverBackground);
  color: var(--vscode-tab-hoverForeground);
}

.tab-item.active {
  background-color: var(--vscode-tab-activeBackground);
  color: var(--vscode-tab-activeForeground);
  border-bottom: 1px solid var(--vscode-tab-activeBackground); /* 覆盖底部的边框线以示连接 */
}

.tab-item.active::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px; /* 稍微加粗一点点更加醒目 */
  background-color: var(--vscode-tab-activeBorderTop);
}

.tab-icon {
  margin-right: 6px;
  display: flex;
  align-items: center;
  opacity: 0.8;
}

.tab-label {
  flex: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-right: 8px;
}

.tab-close {
  display: flex;
  align-items: center;
  border-radius: 3px;
  padding: 2px;
  opacity: 0;
  transition: opacity 0.2s, background-color 0.2s;
}

.tab-item:hover .tab-close,
.tab-item.active .tab-close {
  opacity: 0.8;
}

.tab-close:hover {
  background-color: var(--vscode-tab-hoverBackground);
  opacity: 1 !important;
}
</style>
