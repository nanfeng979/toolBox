import { defineStore } from 'pinia'
import { ref, computed, markRaw } from 'vue'
import type { Plugin, PluginConfig } from '@/types/plugin'
import * as Vue from 'vue'

// 预先导入所有插件组件
const pluginModules = import.meta.glob('@/plugins/**/*.vue')

export const usePluginStore = defineStore('plugin', () => {
  // 插件列表
  const plugins = ref<Map<string, Plugin>>(new Map())

  // 当前活动的插件
  const activePluginId = ref<string | null>(null)

  // 当前活动的插件
  const activePlugin = computed(() => {
    if (!activePluginId.value) return null
    return plugins.value.get(activePluginId.value) || null
  })

  // 已加载的插件列表
  const loadedPlugins = computed(() => {
    return Array.from(plugins.value.values()).filter(p => p.loaded)
  })

  // 所有插件列表
  const allPlugins = computed(() => {
    return Array.from(plugins.value.values())
  })

  // 注册插件
  function registerPlugin(config: PluginConfig) {
    const plugin: Plugin = {
      id: config.id,
      config,
      loaded: false,
    }
    plugins.value.set(config.id, plugin)
    return plugin
  }

  // 加载插件组件
  async function loadPluginComponent(id: string) {
    const plugin = plugins.value.get(id)
    if (!plugin) return

    try {
      // 检查是否已经在内存中加载（例如外部插件特殊处理）
      if (plugin.component && plugin.loaded) {
        return
      }

      // 构建渲染进程内可以识别的路径
      // 注意：由于 Vite 的限制，import.meta.glob 只能识别源码树内的文件
      // 对于真实的生产环境外部安装，通常需要将插件解压或链接到特定目录，或者使用动态加载 SystemJS/ESM
      // 这里我们在 external 类别下依然尝试匹配
      const mainFile = plugin.config.main || (plugin.config as any).entry
      const componentPath = `/src/plugins/${plugin.config.category}/${plugin.config.id}/${mainFile}`

      if (componentPath in pluginModules) {
        const module = await pluginModules[componentPath]()
        plugin.component = markRaw(module.default)
        plugin.loaded = true
      } else {
        // 尝试使用其他可能的路径格式
        for (const path in pluginModules) {
          if (path.includes(plugin.config.id) && path.endsWith(mainFile)) {
            const module = await pluginModules[path]()
            plugin.component = markRaw(module.default)
            plugin.loaded = true
            return
          }
        }
        throw new Error(`Plugin component not found at ${componentPath}`)
      }
    } catch (error) {
      plugin.error = error instanceof Error ? error.message : 'Unknown error'
      console.error(`Failed to load plugin ${id}:`, error)
    }
  }

  // 卸载插件
  function unloadPlugin(id: string) {
    const plugin = plugins.value.get(id)
    if (plugin) {
      plugin.component = undefined
      plugin.loaded = false
    }
  }

  // 设置活动插件
  function setActivePlugin(id: string | null) {
    activePluginId.value = id
  }

  // 获取插件
  function getPlugin(id: string) {
    return plugins.value.get(id)
  }

  // 移除插件
  function removePlugin(id: string) {
    plugins.value.delete(id)
    if (activePluginId.value === id) {
      activePluginId.value = null
    }
  }

  // 动态编译外部 Vue 组件并注册
  function registerExternalPlugin(config: PluginConfig, componentContent: string) {
    // 这是一个非常简化的模拟，实际中外部安装涉及到加载对应的js或通过SFC编译
    // 这里我们假设 componentContent 已经是可以作为 template 处理的或简单的组件对象
    // 在本示例中，我们将使用 registerPlugin 并标记为已加载
    
    // 注意：在真实的渲染进程中，我们无法直接编译 .vue 文本流，除非包含编译器
    // 这里仅作为架构演示，我们将原本的逻辑模拟为“已注册”
    const plugin: Plugin = {
      id: config.id,
      config,
      loaded: true,
      // 实际上我们可能需要一个专门的渲染逻辑或预编译
      // 这里为了演示演示，我们还是依赖于 pluginModules 中已有的（因为是在同一个开发环境下）
      // 如果真的是纯外部，通常需要动态加载 umd/mjs 
    }
    
    plugins.value.set(config.id, plugin)
    
    // 对于演示，我们认为只要注册成功，我们就可以跳转过去
    // 实际上我们会调用 loadPluginComponent，如果是外部的，我们要特殊处理
    return plugin
  }

  return {
    plugins,
    activePluginId,
    activePlugin,
    loadedPlugins,
    allPlugins,
    registerPlugin,
    registerExternalPlugin,
    loadPluginComponent,
    unloadPlugin,
    setActivePlugin,
    getPlugin,
    removePlugin,
  }
})
