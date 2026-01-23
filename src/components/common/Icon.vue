<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  name: string
  size?: number
  class?: string
}

const props = withDefaults(defineProps<Props>(), {
  size: 16,
  class: '',
})

// 动态导入 VSCode Codicons
const iconSvg = computed(() => {
  // VSCode Codicons 使用 codicon-[name] 类名
  return `<i class="codicon codicon-${props.name}"></i>`
})
</script>

<template>
  <span
    class="vscode-icon"
    :class="props.class"
    :style="{ fontSize: `${size}px`, width: `${size}px`, height: `${size}px` }"
    v-html="iconSvg"
  />
</template>

<style>
/* 导入 VSCode Codicons */
@import '@vscode/codicons/dist/codicon.css';

.vscode-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.vscode-icon .codicon {
  font-size: inherit;
  width: 100%;
  height: 100%;
}
</style>
