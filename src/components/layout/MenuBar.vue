<script setup lang="ts">
import { useUIStore } from '@/stores/ui'

const ui = useUIStore()
</script>

<template>
  <div class="menu-bar">
    <div class="menu-item" v-for="menu in ui.menuItems" :key="menu.id">
      {{ menu.label }}
    </div>
  </div>
</template>

<style scoped>
.menu-bar {
  height: 30px;
  background-color: var(--vscode-menu-background);
  color: var(--vscode-menu-foreground);
  display: flex;
  align-items: center;
  padding: 0 8px;
  border-bottom: 1px solid var(--vscode-sideBar-border);
}

.menu-item {
  padding: 0 8px;
  cursor: pointer;
  font-size: 13px;
  user-select: none;
}

.menu-item:hover {
  background-color: var(--vscode-list-hoverBackground);
}
</style>
