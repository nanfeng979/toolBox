<script setup lang="ts">
const props = defineProps<{ show: boolean; message?: string }>()
</script>
<template>
  <transition name="fade">
    <div v-if="props.show" class="toast">
      <span>{{ props.message || '保存成功' }}</span>
    </div>
  </transition>
</template>
<style scoped>
.toast {
  position: fixed;
  right: 32px;
  bottom: 32px;
  background: #107c41;
  color: #fff;
  padding: 12px 32px;
  border-radius: 8px;
  font-size: 15px;
  box-shadow: 0 4px 24px rgba(0,0,0,0.18);
  z-index: 9999;
  pointer-events: none;
}
.fade-enter-active, .fade-leave-active {
  transition: opacity 0.4s;
}
.fade-enter-from, .fade-leave-to {
  opacity: 0;
}
</style>
