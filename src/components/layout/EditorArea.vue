<script setup lang="ts">
// 编辑区域 - 用于渲染插件内容
</script>

<template>
  <div class="editor-area">
    <div class="editor-content">
      <!-- 插件内容将在这里渲染 -->
      <div class="welcome-message">
        <h2>欢迎使用 ToolBox</h2>
        <p>从活动栏选择一个项目开始</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor-area {
  flex: 1;
  background-color: var(--vscode-editor-background);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.editor-content {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
}

.welcome-message {
  text-align: center;
  margin-top: 100px;
  opacity: 0.5;
}
</style>
