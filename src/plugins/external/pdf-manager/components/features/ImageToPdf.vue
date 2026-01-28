<script setup lang="ts">
import { ref } from 'vue'

const STORAGE_DIR = 'src/plugins/external/pdf-manager/files'
import { PDFDocument } from 'pdf-lib'

const emit = defineEmits<{
  (e: 'generated', filePath: string): void
}>()

const files = ref<{ name: string; path: string; file: File }[]>([])
const outputName = ref('images.pdf')
const isGenerating = ref(false)

const addFiles = (fileList: FileList | null) => {
  if (!fileList) return
  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i]
    if (!file.type.startsWith('image/')) continue
    // @ts-ignore
    const path = window.electron?.getPathForFile ? window.electron.getPathForFile(file) : (file as any).path
    if (path && !files.value.find(f => f.path === path)) {
      files.value.push({ name: file.name, path, file })
    }
  }
}

const onInput = (e: Event) => {
  const target = e.target as HTMLInputElement
  addFiles(target.files)
  target.value = ''
}

const onDrop = (e: DragEvent) => {
  e.preventDefault()
  addFiles(e.dataTransfer?.files ?? null)
}

const onGenerate = async () => {
  if (!files.value.length || isGenerating.value) return
  
  isGenerating.value = true
  try {
    const pdfDoc = await PDFDocument.create()

    for (const item of files.value) {
      const arrayBuffer = await item.file.arrayBuffer()
      const uint8Array = new Uint8Array(arrayBuffer)
      
      let image
      const ext = item.name.split('.').pop()?.toLowerCase()
      
      if (ext === 'png') {
        image = await pdfDoc.embedPng(uint8Array)
      } else if (ext === 'jpg' || ext === 'jpeg') {
        image = await pdfDoc.embedJpg(uint8Array)
      } else {
        console.warn(`不支持的图片格式: ${ext}`)
        continue
      }

      const page = pdfDoc.addPage([image.width, image.height])
      page.drawImage(image, {
        x: 0,
        y: 0,
        width: image.width,
        height: image.height,
      })
    }

    const pdfBytes = await pdfDoc.save()
    const blob = new Blob([pdfBytes], { type: 'application/pdf' })
    
    // 使用通用文件保存接口
    const fileName = outputName.value || 'images.pdf'
    // @ts-ignore
    // @ts-ignore
    const result = await window.electron.saveFile(blob, fileName, 'pdf')

    if (result.success && result.filePath) {
      const normalized = result.filePath.replace(/\\/g, '/').toLowerCase()
      const storageSegment = STORAGE_DIR.replace(/\\/g, '/').toLowerCase()

      if (normalized.includes(storageSegment)) {
        emit('generated', result.filePath)
      } else {
        // @ts-ignore
        const copied = await window.electron.copyFileToDir({
          sourcePath: result.filePath,
          targetDir: STORAGE_DIR,
          preferredName: fileName
        })

        if (copied?.success && copied.filePath) {
          emit('generated', copied.filePath)
        } else {
          emit('generated', result.filePath)
        }
      }
      // 清空列表
      files.value = []
      outputName.value = 'images.pdf'
    } else if (result.error !== 'Canceled') {
      alert(`保存失败: ${result.error}`)
    }
  } catch (err) {
    console.error(err)
    alert('生成 PDF 失败')
  } finally {
    isGenerating.value = false
  }
}

const onRemove = (path: string) => {
  files.value = files.value.filter(f => f.path !== path)
}
</script>

<template>
  <div class="feature-wrap" @dragover.prevent @drop="onDrop">
    <div class="inputs">
      <label class="btn">选择图片
        <input type="file" accept="image/*" multiple @change="onInput" />
      </label>
      <input class="text" v-model="outputName" placeholder="输出文件名，如 images.pdf" />
      <button class="btn primary" :disabled="!files.length || isGenerating" @click="onGenerate">
        {{ isGenerating ? '生成中...' : '生成 PDF' }}
      </button>
    </div>
    <div class="list" v-if="files.length">
      <div v-for="f in files" :key="f.path" class="item">
        <span class="name" :title="f.path">{{ f.name }}</span>
        <button class="link" @click="onRemove(f.path)">移除</button>
      </div>
    </div>
    <div v-else class="placeholder">拖拽或选择图片，点击生成 PDF</div>
  </div>
</template>

<style scoped>
.feature-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px;
  color: var(--vscode-foreground);
}
.inputs {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.btn {
  position: relative;
  overflow: hidden;
  background: var(--vscode-button-secondaryBackground);
  border: 1px solid var(--vscode-panel-border);
  color: var(--vscode-foreground);
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
}
.btn input[type="file"] {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}
.btn.primary {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
  border-color: var(--vscode-focusBorder);
}
.btn.primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.text {
  min-width: 200px;
  padding: 6px 8px;
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  background: var(--vscode-input-background);
  color: var(--vscode-foreground);
}
.list {
  border: 1px solid var(--vscode-panel-border);
  border-radius: 6px;
  padding: 8px;
  background: var(--vscode-sideBar-background);
  max-height: 260px;
  overflow: auto;
}
.item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 0;
}
.name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-right: 8px;
}
.link {
  background: none;
  border: none;
  color: var(--vscode-textLink-foreground);
  cursor: pointer;
}
.placeholder {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--vscode-descriptionForeground);
  border: 1px dashed var(--vscode-panel-border);
  border-radius: 6px;
  padding: 20px;
}
</style>
