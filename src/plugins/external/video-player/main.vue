<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, computed, watch, nextTick, shallowRef } from 'vue'
import { ElButton, ElSlider, ElDropdown, ElDropdownItem, ElDropdownMenu, ElEmpty } from 'element-plus'
import 'element-plus/dist/index.css'
import videojs from 'video.js'
import type Player from 'video.js/dist/types/player'
import 'video.js/dist/video-js.css'

/* ─── Types ─── */
interface VideoFile {
  path: string
  name: string
}

/* ─── State ─── */
const playlist = ref<VideoFile[]>([])
const currentIndex = ref(-1)
const isPlaying = ref(false)
const currentTime = ref(0)
const duration = ref(0)
const volume = ref(80)
const isMuted = ref(false)
const playbackRate = ref(1)
const isFullscreen = ref(false)
const showPlaylist = ref(true)
const isLoading = ref(false)
const bufferedPercent = ref(0)
const isDraggingProgress = ref(false)
const showControls = ref(true)
const videoError = ref<string | null>(null)

// Playback speed presets
const speedOptions = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3]

// video.js player instance
const vjsPlayer = shallowRef<Player | null>(null)
const videoElement = ref<HTMLVideoElement | null>(null)
const controlsTimer = ref<ReturnType<typeof setTimeout> | null>(null)
const playerWrapper = ref<HTMLElement | null>(null)

/* ─── Computed ─── */
const currentVideo = computed(() => {
  if (currentIndex.value >= 0 && currentIndex.value < playlist.value.length) {
    return playlist.value[currentIndex.value]
  }
  return null
})

const progressPercent = computed(() => {
  if (!duration.value) return 0
  return (currentTime.value / duration.value) * 100
})

/* ─── Formatters ─── */
function formatTime(seconds: number): string {
  if (isNaN(seconds) || !isFinite(seconds)) return '0:00'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }
  return `${m}:${s.toString().padStart(2, '0')}`
}

function formatFileSize(name: string): string {
  const ext = name.split('.').pop()?.toUpperCase() || ''
  return ext
}

/* ─── Player init / destroy ─── */
function initPlayer() {
  if (vjsPlayer.value) {
    destroyPlayer()
  }

  if (!videoElement.value) return

  vjsPlayer.value = videojs(videoElement.value, {
    controls: false, // We use custom controls
    autoplay: false,
    preload: 'auto',
    fluid: false,
    fill: true,
    responsive: true,
    techOrder: ['html5'],
    html5: {
      nativeAudioTracks: true,
      nativeVideoTracks: true,
      nativeTextTracks: true,
    },
    playbackRates: speedOptions,
  })

  // Bind events
  vjsPlayer.value.on('timeupdate', () => {
    if (!isDraggingProgress.value && vjsPlayer.value) {
      currentTime.value = vjsPlayer.value.currentTime() || 0
    }
  })

  vjsPlayer.value.on('durationchange', () => {
    if (vjsPlayer.value) {
      duration.value = vjsPlayer.value.duration() || 0
    }
  })

  vjsPlayer.value.on('loadedmetadata', () => {
    if (vjsPlayer.value) {
      duration.value = vjsPlayer.value.duration() || 0
      // Apply stored settings
      vjsPlayer.value.volume(volume.value / 100)
      vjsPlayer.value.playbackRate(playbackRate.value)
    }
    isLoading.value = false
    videoError.value = null
  })

  vjsPlayer.value.on('play', () => {
    isPlaying.value = true
  })

  vjsPlayer.value.on('pause', () => {
    isPlaying.value = false
  })

  vjsPlayer.value.on('ended', () => {
    isPlaying.value = false
    nextVideo()
  })

  vjsPlayer.value.on('waiting', () => {
    isLoading.value = true
  })

  vjsPlayer.value.on('canplay', () => {
    isLoading.value = false
  })

  vjsPlayer.value.on('progress', () => {
    if (vjsPlayer.value) {
      bufferedPercent.value = (vjsPlayer.value.bufferedPercent() || 0) * 100
    }
  })

  vjsPlayer.value.on('error', () => {
    isLoading.value = false
    const error = vjsPlayer.value?.error()
    if (error) {
      const messages: Record<number, string> = {
        1: '视频加载被中断',
        2: '网络错误导致视频下载失败',
        3: '视频解码失败，格式可能不受支持',
        4: '视频格式不支持或文件损坏',
      }
      videoError.value = messages[error.code] || `播放错误 (${error.code})`
    }
  })

  vjsPlayer.value.on('ratechange', () => {
    if (vjsPlayer.value) {
      playbackRate.value = vjsPlayer.value.playbackRate() || 1
    }
  })

  vjsPlayer.value.on('volumechange', () => {
    if (vjsPlayer.value) {
      isMuted.value = vjsPlayer.value.muted() || false
      const vol = vjsPlayer.value.volume()
      if (typeof vol === 'number') {
        volume.value = Math.round(vol * 100)
      }
    }
  })
}

function destroyPlayer() {
  if (vjsPlayer.value) {
    try {
      vjsPlayer.value.pause()
      vjsPlayer.value.dispose()
    } catch (e) {
      console.warn('Error disposing video.js player:', e)
    }
    vjsPlayer.value = null
  }
}

/* ─── Playback controls ─── */
function playVideo(index: number) {
  if (index < 0 || index >= playlist.value.length) return

  const video = playlist.value[index]
  if (!video) return

  videoError.value = null
  isLoading.value = true
  currentIndex.value = index

  nextTick(() => {
    if (!vjsPlayer.value) {
      initPlayer()
    }
    if (vjsPlayer.value) {
      const src = `local-resource://${encodeURIComponent(video.path)}`
      vjsPlayer.value.src({ type: guessVideoType(video.name), src })
      vjsPlayer.value.load()
      vjsPlayer.value.play()?.catch(err => {
        console.error('Playback failed:', err)
        isPlaying.value = false
        isLoading.value = false
      })
    }
  })
}

function guessVideoType(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || ''
  const types: Record<string, string> = {
    mp4: 'video/mp4',
    webm: 'video/webm',
    ogv: 'video/ogg',
    ogg: 'video/ogg',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
    mov: 'video/quicktime',
    wmv: 'video/x-ms-wmv',
    flv: 'video/x-flv',
    ts: 'video/mp2t',
    mpg: 'video/mpeg',
    mpeg: 'video/mpeg',
    m4v: 'video/mp4',
    '3gp': 'video/3gpp',
  }
  return types[ext] || 'video/mp4'
}

function togglePlay() {
  if (!currentVideo.value) {
    if (playlist.value.length > 0) playVideo(0)
    return
  }

  if (vjsPlayer.value) {
    if (isPlaying.value) {
      vjsPlayer.value.pause()
    } else {
      vjsPlayer.value.play()?.catch(() => {})
    }
  }
}

function nextVideo() {
  if (playlist.value.length === 0) return
  let next = currentIndex.value + 1
  if (next >= playlist.value.length) next = 0
  playVideo(next)
}

function prevVideo() {
  if (playlist.value.length === 0) return
  // If more than 3 seconds into video, restart; otherwise go to previous
  if (currentTime.value > 3) {
    seekTo(0)
    return
  }
  let prev = currentIndex.value - 1
  if (prev < 0) prev = playlist.value.length - 1
  playVideo(prev)
}

function seekTo(time: number) {
  if (vjsPlayer.value) {
    vjsPlayer.value.currentTime(time)
    currentTime.value = time
  }
}

/* ─── Volume ─── */
function handleVolumeChange(val: number | number[]) {
  const v = Array.isArray(val) ? (val[0] ?? 0) : val
  volume.value = v
  if (vjsPlayer.value) {
    vjsPlayer.value.volume(v / 100)
    if (v > 0 && isMuted.value) {
      vjsPlayer.value.muted(false)
    }
  }
}

function toggleMute() {
  if (vjsPlayer.value) {
    vjsPlayer.value.muted(!isMuted.value)
  }
}

/* ─── Playback rate ─── */
function setPlaybackRate(rate: number) {
  playbackRate.value = rate
  if (vjsPlayer.value) {
    vjsPlayer.value.playbackRate(rate)
  }
}

/* ─── Fullscreen ─── */
function toggleFullscreen() {
  if (!playerWrapper.value) return

  if (!document.fullscreenElement) {
    playerWrapper.value.requestFullscreen().then(() => {
      isFullscreen.value = true
    }).catch(() => {})
  } else {
    document.exitFullscreen().then(() => {
      isFullscreen.value = false
    }).catch(() => {})
  }
}

/* ─── Controls auto-hide ─── */
function onMouseMove() {
  showControls.value = true
  resetControlsTimer()
}

function resetControlsTimer() {
  if (controlsTimer.value) {
    clearTimeout(controlsTimer.value)
  }
  if (isPlaying.value) {
    controlsTimer.value = setTimeout(() => {
      showControls.value = false
    }, 3000)
  }
}

/* ─── File management ─── */
async function selectFiles() {
  // @ts-ignore
  const files = await window.electron.selectVideoFiles()
  if (files && files.length > 0) {
    playlist.value = [...playlist.value, ...files]
    if (currentIndex.value === -1) {
      playVideo(0)
    }
  }
}

async function scanFolder() {
  // @ts-ignore
  const files = await window.electron.scanVideoFolder()
  if (files && files.length > 0) {
    playlist.value = files
    playVideo(0)
  }
}

function removeFromPlaylist(index: number) {
  playlist.value.splice(index, 1)
  if (playlist.value.length === 0) {
    currentIndex.value = -1
    destroyPlayer()
  } else if (index === currentIndex.value) {
    const newIdx = Math.min(index, playlist.value.length - 1)
    playVideo(newIdx)
  } else if (index < currentIndex.value) {
    currentIndex.value--
  }
}

function clearPlaylist() {
  playlist.value = []
  currentIndex.value = -1
  destroyPlayer()
}

/* ─── Drag & drop ─── */
function handleDrop(e: DragEvent) {
  e.preventDefault()
  const files = e.dataTransfer?.files
  if (!files) return

  const videoExtensions = ['.mp4', '.mkv', '.avi', '.mov', '.wmv', '.flv', '.webm', '.ts', '.mpg', '.mpeg', '.m4v', '.3gp']
  const newFiles: VideoFile[] = []

  for (let i = 0; i < files.length; i++) {
    const file = files[i]!
    const ext = '.' + (file.name.split('.').pop()?.toLowerCase() ?? '')
    if (videoExtensions.includes(ext)) {
      // @ts-ignore
      const filePath = window.electron.getPathForFile(file)
      newFiles.push({ path: filePath, name: file.name })
    }
  }

  if (newFiles.length > 0) {
    playlist.value = [...playlist.value, ...newFiles]
    if (currentIndex.value === -1) {
      playVideo(0)
    }
  }
}

function handleDragOver(e: DragEvent) {
  e.preventDefault()
}

/* ─── Keyboard shortcuts ─── */
function handleKeydown(e: KeyboardEvent) {
  // Only respond when the video player area is focused
  if (!playerWrapper.value?.contains(document.activeElement) && document.activeElement !== playerWrapper.value) {
    return
  }

  switch (e.key) {
    case ' ':
    case 'k':
      e.preventDefault()
      togglePlay()
      break
    case 'ArrowLeft':
      e.preventDefault()
      seekTo(Math.max(0, currentTime.value - (e.shiftKey ? 10 : 5)))
      break
    case 'ArrowRight':
      e.preventDefault()
      seekTo(Math.min(duration.value, currentTime.value + (e.shiftKey ? 10 : 5)))
      break
    case 'ArrowUp':
      e.preventDefault()
      handleVolumeChange(Math.min(100, volume.value + 5))
      break
    case 'ArrowDown':
      e.preventDefault()
      handleVolumeChange(Math.max(0, volume.value - 5))
      break
    case 'f':
      e.preventDefault()
      toggleFullscreen()
      break
    case 'm':
      e.preventDefault()
      toggleMute()
      break
    case 'n':
      e.preventDefault()
      nextVideo()
      break
    case 'p':
      e.preventDefault()
      prevVideo()
      break
    case ']':
      e.preventDefault()
      {
        const idx = speedOptions.indexOf(playbackRate.value)
        if (idx < speedOptions.length - 1) setPlaybackRate(speedOptions[idx + 1]!)
      }
      break
    case '[':
      e.preventDefault()
      {
        const idx = speedOptions.indexOf(playbackRate.value)
        if (idx > 0) setPlaybackRate(speedOptions[idx - 1]!)
      }
      break
  }
}

/* ─── Double-click to toggle fullscreen ─── */
function handleVideoDoubleClick() {
  toggleFullscreen()
}

/* ─── Progress bar click ─── */
function handleProgressClick(e: MouseEvent) {
  const bar = e.currentTarget as HTMLElement
  const rect = bar.getBoundingClientRect()
  const x = e.clientX - rect.left
  const percent = x / rect.width
  seekTo(percent * duration.value)
}

/* ─── Lifecycle ─── */
onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
  document.addEventListener('fullscreenchange', () => {
    isFullscreen.value = !!document.fullscreenElement
  })
})

onBeforeUnmount(() => {
  // Clean up all handles properly
  destroyPlayer()
  document.removeEventListener('keydown', handleKeydown)
  if (controlsTimer.value) {
    clearTimeout(controlsTimer.value)
  }
})

/* ─── Watch play state to manage controls timer ─── */
watch(isPlaying, (playing) => {
  if (playing) {
    resetControlsTimer()
  } else {
    showControls.value = true
    if (controlsTimer.value) {
      clearTimeout(controlsTimer.value)
    }
  }
})
</script>

<template>
  <div
    class="video-player"
    @drop="handleDrop"
    @dragover="handleDragOver"
  >
    <!-- Toolbar -->
    <div class="toolbar">
      <div class="toolbar-left">
        <el-button size="small" @click="selectFiles">
          <i class="codicon codicon-file-media"></i>
          <span>选择文件</span>
        </el-button>
        <el-button size="small" @click="scanFolder">
          <i class="codicon codicon-folder-opened"></i>
          <span>打开文件夹</span>
        </el-button>
      </div>
      <div class="toolbar-right">
        <el-button
          size="small"
          :type="showPlaylist ? 'primary' : 'default'"
          @click="showPlaylist = !showPlaylist"
        >
          <i class="codicon codicon-list-unordered"></i>
          <span>播放列表 ({{ playlist.length }})</span>
        </el-button>
      </div>
    </div>

    <!-- Main content -->
    <div class="main-content">
      <!-- Video area -->
      <div
        ref="playerWrapper"
        class="player-wrapper"
        :class="{ 'hide-cursor': !showControls && isPlaying }"
        tabindex="0"
        @mousemove="onMouseMove"
        @mouseleave="showControls = true"
      >
        <!-- Empty state -->
        <div v-if="currentIndex === -1 && playlist.length === 0" class="empty-state">
          <div class="drop-area">
            <i class="codicon codicon-cloud-upload large-icon"></i>
            <h3>拖拽视频文件到此处</h3>
            <p>或使用上方按钮选择文件</p>
            <p class="format-hint">支持 MP4, MKV, AVI, MOV, WebM, FLV 等格式</p>
          </div>
        </div>

        <!-- Video element -->
        <div
          v-show="currentIndex !== -1"
          ref="videoContainer"
          class="video-container"
          @dblclick="handleVideoDoubleClick"
          @click.self="togglePlay"
        >
          <video
            ref="videoElement"
            class="video-js"
          ></video>

          <!-- Loading overlay -->
          <div v-if="isLoading" class="video-overlay loading-overlay">
            <div class="spinner"></div>
          </div>

          <!-- Error overlay -->
          <div v-if="videoError" class="video-overlay error-overlay">
            <i class="codicon codicon-error large-icon"></i>
            <p>{{ videoError }}</p>
            <el-button size="small" @click="playVideo(currentIndex)">重试</el-button>
          </div>

          <!-- Big play button (when paused) -->
          <div
            v-if="!isPlaying && !isLoading && !videoError && currentVideo"
            class="video-overlay play-overlay"
            @click="togglePlay"
          >
            <div class="big-play-btn">
              <i class="codicon codicon-play"></i>
            </div>
          </div>
        </div>

        <!-- Custom controls bar -->
        <div
          v-if="currentVideo"
          class="controls-bar"
          :class="{ 'controls-hidden': !showControls }"
        >
          <!-- Progress bar -->
          <div
            class="progress-bar-wrapper"
            @click="handleProgressClick"
          >
            <div class="progress-bar">
              <div class="buffered" :style="{ width: bufferedPercent + '%' }"></div>
              <div class="played" :style="{ width: progressPercent + '%' }"></div>
              <div class="scrubber" :style="{ left: progressPercent + '%' }"></div>
            </div>
          </div>

          <div class="controls-row">
            <!-- Left controls -->
            <div class="controls-left">
              <button class="ctrl-btn" @click="prevVideo" title="上一个 (P)">
                <i class="codicon codicon-debug-reverse-continue"></i>
              </button>
              <button class="ctrl-btn play-btn" @click="togglePlay" :title="isPlaying ? '暂停 (空格)' : '播放 (空格)'">
                <i class="codicon" :class="isPlaying ? 'codicon-debug-pause' : 'codicon-play'"></i>
              </button>
              <button class="ctrl-btn" @click="nextVideo" title="下一个 (N)">
                <i class="codicon codicon-debug-continue"></i>
              </button>

              <div class="volume-control">
                <button class="ctrl-btn" @click="toggleMute" :title="isMuted ? '取消静音 (M)' : '静音 (M)'">
                  <i class="codicon" :class="isMuted || volume === 0 ? 'codicon-mute' : 'codicon-unmute'"></i>
                </button>
                <div class="volume-slider">
                  <el-slider
                    :model-value="isMuted ? 0 : volume"
                    :min="0"
                    :max="100"
                    :show-tooltip="false"
                    @input="handleVolumeChange"
                  />
                </div>
              </div>

              <span class="time-display">
                {{ formatTime(currentTime) }} / {{ formatTime(duration) }}
              </span>
            </div>

            <!-- Right controls -->
            <div class="controls-right">
              <!-- Playback speed -->
              <el-dropdown trigger="click" @command="setPlaybackRate">
                <button class="ctrl-btn speed-btn" title="播放速度">
                  {{ playbackRate === 1 ? '倍速' : playbackRate + 'x' }}
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-for="rate in speedOptions"
                      :key="rate"
                      :command="rate"
                      :class="{ 'active-rate': playbackRate === rate }"
                    >
                      {{ rate === 1 ? '正常' : rate + 'x' }}
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>

              <button class="ctrl-btn" @click="toggleFullscreen" :title="isFullscreen ? '退出全屏 (F)' : '全屏 (F)'">
                <i class="codicon" :class="isFullscreen ? 'codicon-screen-normal' : 'codicon-screen-full'"></i>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Playlist sidebar -->
      <div v-show="showPlaylist" class="playlist-sidebar">
        <div class="playlist-header">
          <span class="playlist-title">播放列表</span>
          <el-button
            v-if="playlist.length"
            size="small"
            type="danger"
            text
            @click="clearPlaylist"
          >清空</el-button>
        </div>

        <div v-if="playlist.length === 0" class="playlist-empty">
          <el-empty description="暂无视频" :image-size="60" />
        </div>

        <div v-else class="playlist-items">
          <div
            v-for="(video, idx) in playlist"
            :key="video.path"
            class="playlist-item"
            :class="{ active: idx === currentIndex }"
            @click="playVideo(idx)"
          >
            <div class="item-index">
              <i v-if="idx === currentIndex && isPlaying" class="codicon codicon-play"></i>
              <i v-else-if="idx === currentIndex" class="codicon codicon-debug-pause"></i>
              <span v-else>{{ idx + 1 }}</span>
            </div>
            <div class="item-info">
              <div class="item-name" :title="video.name">{{ video.name }}</div>
              <div class="item-tag">{{ formatFileSize(video.name) }}</div>
            </div>
            <button
              class="item-remove"
              @click.stop="removeFromPlaylist(idx)"
              title="移除"
            >
              <i class="codicon codicon-close"></i>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ─── Layout ─── */
.video-player {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: #000;
  color: var(--vscode-foreground);
  overflow: hidden;
  user-select: none;
}

.toolbar {
  padding: 8px 12px;
  border-bottom: 1px solid var(--vscode-panel-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--vscode-editor-background);
  gap: 8px;
  flex-shrink: 0;
  z-index: 10;
}

.toolbar-left, .toolbar-right {
  display: flex;
  gap: 6px;
  align-items: center;
}

.toolbar .el-button .codicon {
  margin-right: 4px;
}

.main-content {
  flex: 1;
  display: flex;
  overflow: hidden;
  position: relative;
}

/* ─── Player area ─── */
.player-wrapper {
  flex: 1;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #000;
  outline: none;
  overflow: hidden;
}

.player-wrapper.hide-cursor {
  cursor: none;
}

.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
}

.drop-area {
  text-align: center;
  padding: 60px;
  border: 2px dashed rgba(255, 255, 255, 0.15);
  border-radius: 16px;
  color: rgba(255, 255, 255, 0.5);
  transition: border-color 0.2s, background 0.2s;
}

.drop-area:hover {
  border-color: rgba(255, 255, 255, 0.3);
  background: rgba(255, 255, 255, 0.02);
}

.drop-area h3 {
  margin: 16px 0 8px;
  font-weight: 500;
}

.drop-area p {
  margin: 4px 0;
  font-size: 13px;
}

.format-hint {
  margin-top: 12px !important;
  font-size: 11px !important;
  opacity: 0.6;
}

.large-icon {
  font-size: 48px;
}

/* ─── Video container ─── */
.video-container {
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}

.video-container :deep(.video-js) {
  width: 100%;
  height: 100%;
  background: transparent;
}

.video-container :deep(.vjs-tech) {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

/* Hide default video.js UI */
.video-container :deep(.vjs-control-bar),
.video-container :deep(.vjs-big-play-button),
.video-container :deep(.vjs-loading-spinner),
.video-container :deep(.vjs-modal-dialog) {
  display: none !important;
}

/* ─── Overlays ─── */
.video-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 5;
}

.loading-overlay {
  background: rgba(0, 0, 0, 0.3);
  pointer-events: none;
}

.error-overlay {
  background: rgba(0, 0, 0, 0.7);
  gap: 12px;
  color: rgba(255, 255, 255, 0.8);
}

.error-overlay .codicon {
  color: #f44336;
}

.play-overlay {
  cursor: pointer;
  background: transparent;
}

.big-play-btn {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.15);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.15s, background 0.15s;
}

.big-play-btn:hover {
  transform: scale(1.1);
  background: rgba(255, 255, 255, 0.25);
}

.big-play-btn .codicon {
  font-size: 32px;
  color: #fff;
  margin-left: 4px;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 3px solid rgba(255, 255, 255, 0.1);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

/* ─── Controls Bar ─── */
.controls-bar {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.85));
  padding: 20px 12px 10px;
  z-index: 10;
  transition: opacity 0.3s, transform 0.3s;
}

.controls-bar.controls-hidden {
  opacity: 0;
  transform: translateY(8px);
  pointer-events: none;
}

/* ─── Progress bar ─── */
.progress-bar-wrapper {
  padding: 6px 0;
  cursor: pointer;
}

.progress-bar {
  position: relative;
  height: 4px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 2px;
  transition: height 0.1s;
}

.progress-bar-wrapper:hover .progress-bar {
  height: 6px;
}

.buffered {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 2px;
  pointer-events: none;
}

.played {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  background: var(--vscode-progressBar-background, #007acc);
  border-radius: 2px;
  pointer-events: none;
}

.scrubber {
  position: absolute;
  top: 50%;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  transform: translate(-50%, -50%) scale(0);
  transition: transform 0.1s;
  pointer-events: none;
}

.progress-bar-wrapper:hover .scrubber {
  transform: translate(-50%, -50%) scale(1);
}

/* ─── Controls row ─── */
.controls-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.controls-left, .controls-right {
  display: flex;
  align-items: center;
  gap: 4px;
}

.ctrl-btn {
  background: none;
  border: none;
  color: #fff;
  cursor: pointer;
  padding: 6px 8px;
  border-radius: 4px;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s;
  line-height: 1;
}

.ctrl-btn:hover {
  background: rgba(255, 255, 255, 0.15);
}

.play-btn .codicon {
  font-size: 20px;
}

.speed-btn {
  font-size: 12px;
  font-weight: 600;
  min-width: 44px;
  letter-spacing: 0.5px;
}

.time-display {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.8);
  margin-left: 8px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* ─── Volume control ─── */
.volume-control {
  display: flex;
  align-items: center;
}

.volume-slider {
  width: 80px;
  margin-left: 2px;
  opacity: 0.8;
}

.volume-slider:hover {
  opacity: 1;
}

.volume-slider :deep(.el-slider__runway) {
  height: 4px;
  background: rgba(255, 255, 255, 0.2);
}

.volume-slider :deep(.el-slider__bar) {
  height: 4px;
  background: #fff;
}

.volume-slider :deep(.el-slider__button-wrapper) {
  top: -16px;
}

.volume-slider :deep(.el-slider__button) {
  width: 12px;
  height: 12px;
  border: 2px solid #fff;
  background: #fff;
}

/* ─── Playlist sidebar ─── */
.playlist-sidebar {
  width: 280px;
  min-width: 280px;
  background: var(--vscode-editor-background);
  border-left: 1px solid var(--vscode-panel-border);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.playlist-header {
  padding: 10px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--vscode-panel-border);
  flex-shrink: 0;
}

.playlist-title {
  font-size: 13px;
  font-weight: 600;
}

.playlist-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

.playlist-items {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0;
}

.playlist-item {
  display: flex;
  align-items: center;
  padding: 8px 12px;
  cursor: pointer;
  gap: 10px;
  transition: background 0.1s;
  border-left: 3px solid transparent;
}

.playlist-item:hover {
  background: var(--vscode-list-hoverBackground);
}

.playlist-item.active {
  background: var(--vscode-list-activeSelectionBackground);
  color: var(--vscode-list-activeSelectionForeground);
  border-left-color: var(--vscode-progressBar-background, #007acc);
}

.item-index {
  width: 24px;
  text-align: center;
  font-size: 12px;
  flex-shrink: 0;
  color: var(--vscode-descriptionForeground);
}

.playlist-item.active .item-index {
  color: var(--vscode-list-activeSelectionForeground);
}

.item-info {
  flex: 1;
  min-width: 0;
}

.item-name {
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-tag {
  font-size: 10px;
  color: var(--vscode-descriptionForeground);
  margin-top: 2px;
}

.playlist-item.active .item-tag {
  color: var(--vscode-list-activeSelectionForeground);
  opacity: 0.7;
}

.item-remove {
  opacity: 0;
  background: none;
  border: none;
  color: var(--vscode-foreground);
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 3px;
  transition: opacity 0.15s, background 0.15s;
  flex-shrink: 0;
}

.playlist-item:hover .item-remove {
  opacity: 0.6;
}

.item-remove:hover {
  opacity: 1 !important;
  background: rgba(255, 255, 255, 0.1);
}

/* ─── Speed dropdown active indicator ─── */
:deep(.active-rate) {
  color: var(--vscode-progressBar-background, #007acc) !important;
  font-weight: 600;
}

/* ─── Element Plus theme overrides for dark ─── */
:deep(.el-slider) {
  --el-slider-main-bg-color: var(--vscode-progressBar-background, #007acc);
}

:deep(.el-dropdown-menu) {
  background: var(--vscode-menu-background, #252526) !important;
  border-color: var(--vscode-menu-border, #454545) !important;
}

:deep(.el-dropdown-menu__item) {
  color: var(--vscode-menu-foreground, #ccc) !important;
}

:deep(.el-dropdown-menu__item:hover) {
  background: var(--vscode-menu-selectionBackground, #094771) !important;
  color: var(--vscode-menu-selectionForeground, #fff) !important;
}

/* ─── Scrollbar styling ─── */
.playlist-items::-webkit-scrollbar {
  width: 6px;
}
.playlist-items::-webkit-scrollbar-track {
  background: transparent;
}
.playlist-items::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.15);
  border-radius: 3px;
}
.playlist-items::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.25);
}
</style>
