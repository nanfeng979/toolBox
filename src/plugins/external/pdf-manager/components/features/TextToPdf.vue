<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits<{
  (e: 'generate', payload: { content: string; outputName: string }): void
}>()

const content = ref('')
const outputName = ref('text.pdf')

const onGenerate = () => {
  if (!content.value.trim()) return
  emit('generate', { content: content.value, outputName: outputName.value || 'text.pdf' })
}
</script>

<template>
  <div class="feature-wrap">
    <div class="controls">
      <input class="text" v-model="outputName" placeholder="输出文件名，如 text.pdf" />
      <button class="btn primary" :disabled="!content.trim().length" @click="onGenerate">生成 PDF</button>
    </div>
    <textarea class="editor" v-model="content" placeholder="在这里输入要导出的文字，支持多行"></textarea>
  </div>
</template>

<style scoped>
.feature-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  color: var(--vscode-foreground);
}
.controls {
  display: flex;
  gap: 8px;
  align-items: center;
}
.text {
  min-width: 200px;
  padding: 6px 8px;
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  background: var(--vscode-input-background);
  color: var(--vscode-foreground);
}
.btn {
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-panel-border);
  color: var(--vscode-foreground);
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
}
.btn.primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border-color: var(--vscode-focusBorder);
}
.btn.primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.editor {
  flex: 1;
  width: 100%;
  min-height: 240px;
  padding: 10px;
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
  resize: vertical;
  line-height: 1.5;
}
</style>
