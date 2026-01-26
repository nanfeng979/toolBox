<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElInput, ElPopover, ElTree, ElSelect, ElOption } from 'element-plus'
import 'element-plus/dist/index.css'

const props = defineProps<{
  visible: boolean
  isEditing: boolean
  targetLabel: string
  treeData: any[]
  initialNote: string
  initialGroup: string
  initialPriority: string
}>()

const emit = defineEmits<{
  (e: 'update:visible', val: boolean): void
  (e: 'confirm', data: { note: string, group: string, priority: string }): void
  (e: 'cancel'): void
}>()

const note = ref('')
const group = ref('')
const priority = ref('medium')
const showGroupPopover = ref(false)

// Local directive for focus
const vFocus = {
  mounted: (el: HTMLElement) => el.focus()
}

watch(() => props.visible, (val) => {
  if (val) {
    note.value = props.initialNote
    group.value = props.initialGroup
    priority.value = props.initialPriority
  }
})

function handleGroupSelect(data: any) {
  // Add spaces around / for display
  group.value = data.value.split('/').join(' / ')
  showGroupPopover.value = false
}

function onConfirm() {
  emit('confirm', {
    note: note.value,
    group: group.value,
    priority: priority.value
  })
}

function onCancel() {
  emit('update:visible', false)
  emit('cancel')
}
</script>

<template>
  <div v-if="visible" class="dialog-overlay">
    <div class="dialog-box">
      <h3>{{ isEditing ? '编辑待办' : '添加todo' }}</h3>
      <p class="dialog-tip">目标:<br>{{ targetLabel }}</p>
      
      <p class="dialog-tip smaller">分组 (用/分割层级):</p>
      <div class="group-select-container">
        <el-popover
          v-model:visible="showGroupPopover"
          trigger="click"
          placement="bottom-start"
          :width="280"
          popper-class="dark-popper"
        >
          <template #reference>
            <el-input 
              v-model="group" 
              placeholder="默认组 (例如: Project/UI)" 
              size="small"
            />
          </template>
          <div class="group-tree-wrapper">
            <el-tree
              :data="treeData"
              :expand-on-click-node="false"
              default-expand-all
              @node-click="handleGroupSelect"
              empty-text="暂无分组"
            ></el-tree>
          </div>
        </el-popover>
      </div>

      <p class="dialog-tip smaller">优先级:</p>
      <el-select v-model="priority" size="small" style="width: 100%; margin-bottom: 8px" popper-class="dark-popper">
        <el-option label="高" value="high" />
        <el-option label="中" value="medium" />
        <el-option label="低" value="low" />
      </el-select>

      <p class="dialog-tip smaller">todo内容:</p>
      <textarea 
        v-model="note" 
        placeholder="请输入问题或修改建议..." 
        @keydown.ctrl.enter="onConfirm"
        v-focus
        rows="4"
      ></textarea>
      <div class="dialog-actions">
        <button @click="onCancel">取消</button>
        <button class="primary" @click="onConfirm">确定</button>
      </div>
    </div>
  </div>
</template>

<style>
/* Unscoped styles for Element Plus Popover */
.dark-popper.el-popper {
  background: var(--vscode-sideBar-background) !important;
  border: 1px solid var(--vscode-widget-border) !important;
  color: #ffffff !important;
  padding: 4px !important;
}
.dark-popper .el-popper__arrow::before {
  background: var(--vscode-sideBar-background) !important;
  border-color: var(--vscode-widget-border) !important;
}
.dark-popper .el-select-dropdown__item {
  color: #ffffff !important;
}
.dark-popper .el-select-dropdown__item.hover, 
.dark-popper .el-select-dropdown__item:hover {
  background-color: var(--vscode-list-hoverBackground) !important;
}
.dark-popper .el-select-dropdown__item.selected {
  color: var(--vscode-list-activeSelectionForeground) !important;
  background-color: var(--vscode-list-activeSelectionBackground) !important;
}

.dark-popper .el-tree {
  background: transparent !important;
}
.dark-popper .el-tree-node__content,
.dark-popper .el-tree-node__content .el-tree-node__label,
.dark-popper .el-tree-node__content * {
  color: #ffffff !important;
}
.dark-popper .el-tree-node__content:hover {
  background-color: var(--vscode-list-hoverBackground) !important;
}
.dark-popper .el-tree-node:focus > .el-tree-node__content {
  background-color: var(--vscode-list-activeSelectionBackground) !important;
}
</style>

<style scoped>
.dialog-overlay {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.dialog-box {
  background: var(--vscode-sideBar-background);
  border: 1px solid var(--vscode-widget-border);
  box-shadow: 0 4px 10px rgba(0,0,0,0.5);
  padding: 16px;
  width: 320px;
  border-radius: 4px;
}

.dialog-box h3 { margin-bottom: 10px; font-size: 14px; }
.dialog-tip { font-size: 11px; opacity: 0.7; margin-bottom: 8px; word-break: break-all; line-height: 1.4; }
.dialog-tip.smaller { margin-bottom: 4px; margin-top: 8px; opacity: 0.9; }

.group-select-container {
  margin-bottom: 8px;
}

.group-tree-wrapper {
  max-height: 200px;
  overflow-y: auto;
}

.dialog-box textarea {
  width: 100%;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  padding: 6px;
  margin-bottom: 12px;
  resize: vertical;
  font-family: inherit;
  font-size: 13px;
  outline: none;
}
.dialog-box textarea:focus {
  border-color: var(--vscode-focusBorder);
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.dialog-actions button {
  padding: 4px 12px;
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
  border: none;
  border-radius: 2px;
  cursor: pointer;
}

.dialog-actions button.primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}

.dialog-actions button:hover {
  opacity: 0.9;
}

/* Deep override for Element Plus Input inside Scoped */
:deep(.el-input__wrapper) {
  background-color: var(--vscode-input-background) !important;
  box-shadow: 0 0 0 1px var(--vscode-input-border) inset !important;
}
:deep(.el-input__inner) {
  color: #ffffff !important;
}
:deep(.el-input__wrapper.is-focus) {
  box-shadow: 0 0 0 1px var(--vscode-focusBorder) inset !important;
}
</style>
