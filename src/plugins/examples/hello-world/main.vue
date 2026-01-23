<script setup lang="ts">
import { ref, onMounted } from 'vue'

const counter = ref(0)
const message = ref('Hello World!')

onMounted(() => {
  console.log('Hello World plugin mounted')
})

function increment() {
  counter.value++
}
</script>

<template>
  <div class="hello-world-plugin">
    <h1>{{ message }}</h1>
    <p>This is a sample plugin running in the editor area.</p>

    <div class="counter-section">
      <h3>Counter Demo</h3>
      <div class="counter-display">
        <span>Count: {{ counter }}</span>
      </div>
      <button @click="increment" class="btn">
        Increment
      </button>
    </div>

    <div class="info-section">
      <h3>Plugin Info</h3>
      <ul>
        <li><strong>ID:</strong> hello-world</li>
        <li><strong>Version:</strong> 1.0.0</li>
        <li><strong>Category:</strong> examples</li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.hello-world-plugin {
  padding: 20px;
  color: var(--vscode-foreground);
}

.hello-world-plugin h1 {
  font-size: 28px;
  margin-bottom: 10px;
  color: var(--vscode-activityBar-activeForeground);
}

.hello-world-plugin h3 {
  font-size: 16px;
  margin: 20px 0 10px;
  color: var(--vscode-sideBar-foreground);
}

.counter-section {
  margin: 30px 0;
  padding: 20px;
  background-color: var(--vscode-input-background);
  border-radius: 4px;
}

.counter-display {
  margin: 15px 0;
  font-size: 18px;
}

.btn {
  padding: 8px 16px;
  background-color: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border: none;
  border-radius: 2px;
  cursor: pointer;
  font-size: 14px;
  transition: background-color 0.2s;
}

.btn:hover {
  background-color: var(--vscode-button-hoverBackground);
}

.info-section {
  padding: 20px;
  background-color: var(--vscode-input-background);
  border-radius: 4px;
}

.info-section ul {
  list-style: none;
  padding: 0;
}

.info-section li {
  margin: 8px 0;
}

.info-section strong {
  color: var(--vscode-activityBar-activeForeground);
}
</style>
