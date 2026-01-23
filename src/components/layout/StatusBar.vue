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
