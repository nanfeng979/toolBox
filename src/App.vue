<script setup lang="ts">
import MenuBar from '@/components/layout/MenuBar.vue'
import ActivityBar from '@/components/layout/ActivityBar.vue'
import MainSidebar from '@/components/layout/MainSidebar.vue'
import StatusBar from '@/components/layout/StatusBar.vue'
import EditorArea from '@/components/layout/EditorArea.vue'
</script>

<template>
  <div class="app-container">
    <!-- 菜单栏 -->
    <MenuBar />

    <!-- 主体区域 -->
    <div class="main-area">
      <!-- 活动栏 -->
      <ActivityBar />

      <!-- 侧边栏 + 编辑器 -->
      <div class="content-area">
        <MainSidebar />
        <EditorArea />
      </div>
    </div>

    <!-- 状态栏 -->
    <StatusBar />
  </div>
</template>

<style scoped>
.app-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
}

.main-area {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.content-area {
  flex: 1;
  display: flex;
  overflow: hidden;
}
</style>
