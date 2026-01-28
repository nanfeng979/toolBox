<script setup lang="ts">
defineProps<{
  src: string
}>()
</script>

<template>
  <div class="pdf-viewer-container">
    <!-- @vue-ignore -->
    <webview 
      v-if="src" 
      :src="src" 
      class="pdf-viewer"
    ></webview>
  </div>
</template>

<style scoped>
.pdf-viewer-container {
  width: 100%;
  height: 100%;
}

.pdf-viewer {
  width: 100%;
  height: 100%;
  border: none;
}
</style>
