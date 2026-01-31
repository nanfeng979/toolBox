<script setup lang="ts">
defineProps<{
  fileName: string
  isEditing: boolean
}>()

defineEmits<{
  (e: 'open'): void
  (e: 'save'): void
  (e: 'saveAs'): void
}>()
</script>

<template>
  <div class="controls">
    <button class="btn primary" @click="$emit('open')">
      <span class="icon">📂</span> 打开 Excel 文件
    </button>
    <button :class="['btn', { primary: isEditing }]" :disabled="!isEditing" @click="$emit('save')">
      💾 保存
    </button>
    <button class="btn" :disabled="!isEditing" @click="$emit('saveAs')">
      另存为
    </button>
    <span v-if="fileName" class="file-name">{{ fileName }}</span>
  </div>
</template>

<style scoped>
.controls {
  display: flex;
  gap: 8px;
  align-items: center;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--vscode-panel-border);
}

.btn {
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-panel-border);
  color: var(--vscode-foreground);
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.btn.primary {
  background: #107c41; /* Excel green */
  color: white;
  border-color: #107c41;
}

.btn.primary:hover {
  background: #0c5e31;
}

.file-name {
  font-size: 12px;
  color: var(--vscode-descriptionForeground);
}
</style>
