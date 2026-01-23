<script setup lang="ts">
import { ref, computed, onUnmounted } from 'vue'

const WORK_TIME = 25 * 60
const BREAK_TIME = 5 * 60

const timeLeft = ref(WORK_TIME)
const isRunning = ref(false)
const isBreak = ref(false)
let timer: ReturnType<typeof setInterval> | null = null

const displayTime = computed(() => {
  const minutes = Math.floor(timeLeft.value / 60)
  const seconds = timeLeft.value % 60
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
})

const progress = computed(() => {
  const total = isBreak.value ? BREAK_TIME : WORK_TIME
  return ((total - timeLeft.value) / total) * 100
})

function toggleTimer() {
  if (isRunning.value) {
    stopTimer()
  } else {
    startTimer()
  }
}

function startTimer() {
  if (timer) return
  isRunning.value = true
  timer = setInterval(() => {
    if (timeLeft.value > 0) {
      timeLeft.value--
    } else {
      switchMode()
    }
  }, 1000)
}

function stopTimer() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  isRunning.value = false
}

function resetTimer() {
  stopTimer()
  timeLeft.value = isBreak.value ? BREAK_TIME : WORK_TIME
}

function switchMode() {
  stopTimer()
  isBreak.value = !isBreak.value
  timeLeft.value = isBreak.value ? BREAK_TIME : WORK_TIME
  // 自动开始下一阶段
  startTimer()
}

onUnmounted(() => {
  stopTimer()
})
</script>

<template>
  <div class="pomodoro-container">
    <div class="timer-card">
      <h2 class="title">{{ isBreak ? '休息时间' : '专注时间' }}</h2>
      
      <div class="timer-display">
        <svg class="progress-ring" width="200" height="200">
          <circle
            class="progress-ring__background"
            stroke="rgba(255, 255, 255, 0.1)"
            stroke-width="8"
            fill="transparent"
            r="90"
            cx="100"
            cy="100"
          />
          <circle
            class="progress-ring__circle"
            :stroke="isBreak ? '#4caf50' : '#f44336'"
            stroke-width="8"
            stroke-linecap="round"
            fill="transparent"
            r="90"
            cx="100"
            cy="100"
            :style="{
              strokeDasharray: '565.48',
              strokeDashoffset: 565.48 - (565.48 * progress) / 100
            }"
          />
        </svg>
        <div class="time-text">{{ displayTime }}</div>
      </div>

      <div class="controls">
        <button class="btn primary" @click="toggleTimer">
          {{ isRunning ? '暂停' : '开始' }}
        </button>
        <button class="btn" @click="resetTimer">重置</button>
        <button class="btn" @click="switchMode">
          切换到{{ isBreak ? '专注' : '休息' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pomodoro-container {
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100%;
  color: #fff;
}

.timer-card {
  background-color: var(--vscode-editor-background);
  padding: 2rem;
  border-radius: 12px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
  text-align: center;
  width: 300px;
}

.title {
  margin-bottom: 1.5rem;
  font-weight: 400;
  opacity: 0.9;
}

.timer-display {
  position: relative;
  display: inline-block;
  margin-bottom: 2rem;
}

.progress-ring {
  transform: rotate(-90deg);
}

.progress-ring__circle {
  transition: stroke-dashoffset 0.35s;
}

.time-text {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  font-size: 3rem;
  font-weight: 300;
}

.controls {
  display: flex;
  gap: 0.5rem;
  justify-content: center;
}

.btn {
  padding: 0.5rem 1rem;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  background-color: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
  font-size: 0.9rem;
  transition: opacity 0.2s;
}

.btn:hover {
  opacity: 0.8;
}

.btn.primary {
  background-color: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}
</style>
