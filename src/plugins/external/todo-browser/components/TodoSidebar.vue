<script setup lang="ts">
import type { TodoItem } from '../types'

defineProps<{
  list: any[]
  activeTodoId: string | null
}>()

const emit = defineEmits<{
  (e: 'toggle-group', path: string): void
  (e: 'select-todo', todo: TodoItem): void
  (e: 'remove-todo', id: string): void
  (e: 'toggle-done', todo: TodoItem): void
  (e: 'clear-active'): void
  (e: 'context-menu-group', event: MouseEvent, path: string): void
  (e: 'context-menu-todo', event: MouseEvent, id: string): void
}>()

const getPriorityLabel = (p?: string) => {
  switch(p) {
    case 'high': return '高'
    case 'low': return '低'
    default: return '中'
  }
}
</script>

<template>
  <div class="todo-sidebar" @click="$emit('clear-active')">
    <div class="sidebar-header">
      <span>页面待办</span>
    </div>
    <div class="todo-list tree-view">
      <div v-if="!list || list.length === 0" class="empty-tip">
        点击上方 "🎯" 按钮，然后点击页面元素开始记录。
      </div>
      
      <div 
        v-for="item in list" 
        :key="item.type + '-' + item.id"
        class="tree-row"
        :class="{ 
          'group-row': item.type === 'group', 
          'todo-row-item': item.type === 'todo',
          'active': item.type === 'todo' && activeTodoId === item.id 
        }"
        :style="{ paddingLeft: (item.level * 12 + 8) + 'px' }"
        @click.stop="item.type === 'group' ? $emit('toggle-group', item.path) : null"
        @contextmenu.prevent="item.type === 'group' ? $emit('context-menu-group', $event, item.path) : (item.type === 'todo' ? $emit('context-menu-todo', $event, item.id) : null)"
      >
        <!-- Group Row -->
        <template v-if="item.type === 'group'">
          <span class="chevron" :class="{ 'is-open': item.expanded }">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M6 12.796V3.204L11.481 8 6 12.796zm.659-8.935v8.278L10.144 8 6.659 3.861z"/></svg>
          </span>
          <span class="folder-icon">
            <svg v-if="!item.expanded" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M14.5 3H7.71l-1.85-1.85-.35-.15H1.5C.67 1 0 1.67 0 2.5v11c0 .83.67 1.5 1.5 1.5h13c.83 0 1.5-.67 1.5-1.5v-9c0-.83-.67-1.5-1.5-1.5zM15 13.5c0 .28-.22.5-.5.5h-13a.48.48 0 0 1-.5-.5v-11c0-.28.22-.5.5-.5h4.15l1.85 1.85.35.15H14.5c.28 0 .5.22.5.5v9z"/></svg>
            <svg v-else width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M14.5 5h-13c-.83 0-1.5.67-1.5 1.5v6c0 .83.67 1.5 1.5 1.5h13c.83 0 1.5-.67 1.5-1.5v-6c0-.83-.67-1.5-1.5-1.5zm.5 7.5c0 .28-.22.5-.5.5h-13a.48.48 0 0 1-.5-.5v-6c0-.28.22-.5.5-.5h13c.28 0 .5.22.5.5v6zm-13.5-9h4l1.5 1.5h1V4H7l-1.5-1.5H1.5c-.28 0-.5.22-.5.5v1H0V3c0-.83.67-1.5 1.5-1.5z"/></svg>
          </span>
          <span class="group-name">{{ item.name }}</span>
        </template>

        <!-- Todo Row -->
        <template v-else>
          <div class="todo-item" :class="{ done: item.todo.done }" @click.stop>
            <div class="todo-inner-row">
              <input type="checkbox" :checked="item.todo.done" @change="$emit('toggle-done', item.todo)" />
              <div class="todo-content" @click="$emit('select-todo', item.todo)">
                <div class="todo-meta">
                  <span class="priority-tag" :class="item.todo.priority || 'medium'">{{ getPriorityLabel(item.todo.priority) }}</span>
                  <span class="todo-time">{{ new Date(item.todo.createdAt).toLocaleString() }}</span>
                </div>
                <div class="todo-note" :class="{ 'unavailable': item.todo.isAvailable === false }">{{ item.todo.note }}</div>
              </div>
              <button class="del-btn" @click="$emit('remove-todo', item.todo.id)">×</button>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.todo-sidebar {
  width: 300px;
  border-left: 1px solid var(--vscode-panel-border);
  background: var(--vscode-sideBar-background);
  display: flex;
  flex-direction: column;
}

.sidebar-header {
  padding: 10px;
  font-weight: bold;
  border-bottom: 1px solid var(--vscode-panel-border);
  background: var(--vscode-sideBar-sectionHeader-background);
}

.todo-list {
  flex: 1;
  overflow-y: auto;
}

.tree-view {
  user-select: none;
}

.tree-row {
  display: flex;
  align-items: center;
  padding: 4px 8px;
  cursor: pointer;
  min-height: 22px;
}

.tree-row:hover {
  background: var(--vscode-list-hoverBackground);
}

.tree-row.active {
  background: var(--vscode-list-activeSelectionBackground);
  color: var(--vscode-list-activeSelectionForeground);
}

.group-row {
  font-weight: 600;
  font-size: 12px;
  color: var(--vscode-sideBarTitle-foreground);
  gap: 6px;
}

.chevron {
  transition: transform 0.1s ease;
  display: flex;
  align-items: center;
  opacity: 0.8;
}

.chevron svg {
  transform: rotate(0deg); 
  transition: transform 0.1s ease;
}
.chevron.is-open svg {
  transform: rotate(90deg);
}

.folder-icon {
  display: flex;
  align-items: center;
  opacity: 0.8;
}

.todo-row-item {
  padding-top: 2px;
  padding-bottom: 2px;
}

.todo-item {
  flex: 1;
  border-radius: 4px;
}

.todo-item.done {
  opacity: 0.6;
}
.todo-item.done .todo-note {
  text-decoration: line-through;
}

.todo-inner-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.todo-content {
  flex: 1;
  cursor: pointer;
}

.todo-note {
  font-size: 13px;
  margin-bottom: 2px;
  white-space: pre-wrap;
  word-break: break-all;
}

.todo-note.unavailable {
  color: #808080;
}

.todo-time {
  font-size: 10px;
  opacity: 0.6;
}

.del-btn {
  background: none;
  border: none;
  color: var(--vscode-foreground);
  cursor: pointer;
  opacity: 0.5;
  font-size: 16px;
  padding: 0 4px;
}
.del-btn:hover {
  opacity: 1;
  color: var(--vscode-errorForeground);
}

.empty-tip {
  color: var(--vscode-descriptionForeground);
  font-size: 12px;
  text-align: center;
  margin-top: 20px;
}

.todo-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
}

.priority-tag {
  font-size: 10px;
  padding: 1px 4px;
  border-radius: 3px;
  color: #fff;
  font-weight: bold;
}

.priority-tag.high {
  background-color: #f56c6c;
}

.priority-tag.medium {
  background-color: #e6a23c;
}

.priority-tag.low {
  background-color: #67c23a;
}
</style>
