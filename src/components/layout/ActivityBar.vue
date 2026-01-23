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
