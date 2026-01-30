<script setup lang="ts">
const props = defineProps<{
  show: boolean
  message: string
}>()

const emit = defineEmits<{
  retry(): void
  cancel(): void
}>()
</script>

<template>
  <transition name="fade">
    <div v-if="props.show" class="overlay">
      <div class="dialog">
        <h3>保存失败</h3>
        <p>{{ props.message }}</p>
        <div class="actions">
          <button class="btn primary" @click="emit('retry')">重试</button>
          <button class="btn" @click="emit('cancel')">取消</button>
        </div>
      </div>
    </div>
  </transition>
</template>

<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
}

.dialog {
  width: min(420px, 90%);
  padding: 24px;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
  color: #0b0b0b;
  border: 1px solid #d1d5db;
}

.dialog h3 {
  margin: 0 0 12px;
  font-size: 18px;
  color: #151515;
}

.dialog p {
  margin: 0 0 18px;
  line-height: 1.5;
  color: #3b3b3b;
}

.actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.btn {
  border-radius: 6px;
  padding: 6px 18px;
  font-size: 13px;
  border: 1px solid #b0b4ba;
  background: #f5f5f5;
  color: #111;
  cursor: pointer;
}

.btn.primary {
  background: #107c41;
  color: white;
  border-color: #107c41;
}

.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
