<script setup lang="ts">
const props = defineProps<{
  features: { id: string; label: string }[]
  current: string
}>()

const emit = defineEmits<{
  (e: 'change', id: string): void
}>()
</script>

<template>
  <div class="feature-nav">
    <button
      v-for="feat in features"
      :key="feat.id"
      class="feature-btn"
      :class="{ active: feat.id === current }"
      @click="emit('change', feat.id)"
    >
      {{ feat.label }}
    </button>
  </div>
</template>

<style scoped>
.feature-nav {
  display: flex;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--vscode-panel-border);
  background: var(--vscode-sideBar-background);
}
.feature-btn {
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-panel-border);
  color: var(--vscode-foreground);
  padding: 6px 10px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
}
.feature-btn:hover {
  background: var(--vscode-button-hoverBackground);
}
.feature-btn.active {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border-color: var(--vscode-focusBorder);
}
</style>
