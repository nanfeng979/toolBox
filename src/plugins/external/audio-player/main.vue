<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { ElButton, ElSlider, ElTable, ElTableColumn } from 'element-plus'
import 'element-plus/dist/index.css'

interface AudioFile {
  path: string
  name: string
}

const playlist = ref<AudioFile[]>([])
const currentIndex = ref(-1)
const isPlaying = ref(false)
const currentTime = ref(0)
const duration = ref(0)
const volume = ref(70)

// Audio element
const audio = new Audio()

const currentSong = computed(() => {
  if (currentIndex.value >= 0 && currentIndex.value < playlist.value.length) {
    return playlist.value[currentIndex.value]
  }
  return null
})

const formatTime = (seconds: number) => {
  if (isNaN(seconds)) return '0:00'
  const min = Math.floor(seconds / 60)
  const sec = Math.floor(seconds % 60)
  return `${min}:${sec.toString().padStart(2, '0')}`
}

const playSong = (index: number) => {
  if (index < 0 || index >= playlist.value.length) return
  
  const song = playlist.value[index]
  if (!song) return

  if (currentIndex.value !== index) {
    currentIndex.value = index
    // Use the custom protocol
    audio.src = `local-resource://${encodeURIComponent(song.path)}`
    audio.load()
  }
  
  audio.play().then(() => {
    isPlaying.value = true
  }).catch(err => {
    console.error('Playback failed', err)
    isPlaying.value = false
  })
}

const togglePlay = () => {
  if (!currentSong.value) {
    if (playlist.value.length > 0) playSong(0)
    return
  }
  
  if (isPlaying.value) {
    audio.pause()
    isPlaying.value = false
  } else {
    audio.play()
    isPlaying.value = true
  }
}

const nextSong = () => {
  if (playlist.value.length === 0) return
  let next = currentIndex.value + 1
  if (next >= playlist.value.length) next = 0
  playSong(next)
}

const prevSong = () => {
  if (playlist.value.length === 0) return
  let prev = currentIndex.value - 1
  if (prev < 0) prev = playlist.value.length - 1
  playSong(prev)
}

const handleSeek = (val: any) => {
  if (typeof val === 'number') {
    audio.currentTime = val
  }
}

const updateVolume = (val: number) => {
  audio.volume = val / 100
}

const selectFiles = async () => {
  // @ts-ignore
  const files = await window.electron.selectAudioFiles()
  if (files && files.length > 0) {
    playlist.value = [...playlist.value, ...files]
  }
}

const scanFolder = async () => {
  // @ts-ignore
  const files = await window.electron.scanAudioFolder()
  if (files && files.length > 0) {
    playlist.value = files
  }
}

onMounted(() => {
  audio.volume = volume.value / 100
  
  audio.addEventListener('timeupdate', () => {
    currentTime.value = audio.currentTime
  })
  
  audio.addEventListener('loadedmetadata', () => {
    duration.value = audio.duration
  })
  
  audio.addEventListener('ended', () => {
    nextSong()
  })
})

watch(volume, (newVal) => {
  updateVolume(newVal)
})
</script>

<template>
  <div class="audio-player">
    <div class="toolbar">
      <el-button size="small" @click="selectFiles">选择文件</el-button>
      <el-button size="small" @click="scanFolder">选择文件夹</el-button>
      <el-button size="small" type="danger" @click="playlist = []" v-if="playlist.length">清空列表</el-button>
    </div>

    <div class="content">
      <el-table 
        :data="playlist" 
        style="width: 100%" 
        height="100%"
        :row-class-name="({rowIndex}) => rowIndex === currentIndex ? 'active-row' : ''"
        @row-click="(row) => playSong(playlist.indexOf(row))"
      >
        <el-table-column width="40">
          <template #default="scope">
            <span v-if="scope.$index === currentIndex">
               <i class="codicon codicon-play" v-if="isPlaying"></i>
               <i class="codicon codicon-debug-pause" v-else></i>
            </span>
            <span v-else>{{ scope.$index + 1 }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="曲目" />
      </el-table>
    </div>

    <div class="player-bar" v-if="currentSong">
      <div class="info">
        <div class="song-name">{{ currentSong.name }}</div>
        <div class="time">{{ formatTime(currentTime) }} / {{ formatTime(duration) }}</div>
      </div>
      
      <div class="controls">
        <el-button circle @click="prevSong"><i class="codicon codicon-debug-reverse-continue"></i></el-button>
        <el-button circle size="large" type="primary" @click="togglePlay">
          <i class="codicon" :class="isPlaying ? 'codicon-debug-pause' : 'codicon-play'"></i>
        </el-button>
        <el-button circle @click="nextSong"><i class="codicon codicon-debug-continue"></i></el-button>
      </div>

      <div class="progress">
        <el-slider 
          v-model="currentTime" 
          :max="duration" 
          :format-tooltip="formatTime"
          @input="handleSeek"
        />
      </div>

      <div class="volume-box">
        <i class="codicon codicon-unmute"></i>
        <el-slider v-model="volume" :min="0" :max="100" style="width: 80px; margin-left: 10px;" />
      </div>
    </div>
    <div class="player-bar empty" v-else>
      请选择音频文件开始播放
    </div>
  </div>
</template>

<style scoped>
.audio-player {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--vscode-editor-background);
  color: var(--vscode-foreground);
  overflow: hidden;
}

.toolbar {
  padding: 10px;
  border-bottom: 1px solid var(--vscode-panel-border);
  display: flex;
  gap: 8px;
}

.content {
  flex: 1;
  overflow: hidden;
}

:deep(.el-table) {
  --el-table-bg-color: transparent;
  --el-table-tr-bg-color: transparent;
  --el-table-header-bg-color: var(--vscode-editor-background);
  --el-table-row-hover-bg-color: var(--vscode-list-hoverBackground);
  --el-table-text-color: var(--vscode-foreground);
  --el-table-header-text-color: var(--vscode-foreground);
  --el-table-border-color: var(--vscode-panel-border);
}

:deep(.active-row) {
  color: var(--vscode-textLink-foreground) !important;
  font-weight: bold;
}

.player-bar {
  padding: 10px 20px;
  border-top: 1px solid var(--vscode-panel-border);
  display: flex;
  align-items: center;
  gap: 15px;
  background: var(--vscode-editor-background);
  height: 80px;
}

.player-bar.empty {
  justify-content: center;
  color: var(--vscode-descriptionForeground);
  font-size: 13px;
}

.info {
  width: 150px;
  display: flex;
  flex-direction: column;
}

.song-name {
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-bottom: 4px;
}

.time {
  font-size: 11px;
  color: var(--vscode-descriptionForeground);
}

.controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.progress {
  flex: 1;
  padding: 0 10px;
}

.volume-box {
  display: flex;
  align-items: center;
  width: 120px;
}

.codicon {
  font-size: 16px;
}

:deep(.el-slider) {
  --el-slider-main-bg-color: var(--vscode-progressBar-background, #007acc);
}
</style>
