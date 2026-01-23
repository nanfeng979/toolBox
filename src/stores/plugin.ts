import { defineStore } from 'pinia'
import { ref, computed, markRaw } from 'vue'
import type { Plugin, PluginConfig } from '@/types/plugin'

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
      // 构建插件组件路径 - 匹配 import.meta.glob 返回的路径格式
      const componentPath = `/src/plugins/${plugin.config.category}/${plugin.config.id}/${plugin.config.main}`

      if (componentPath in pluginModules) {
        const module = await pluginModules[componentPath]()
        plugin.component = markRaw(module.default)
        plugin.loaded = true
      } else {
        // 尝试使用其他可能的路径格式
        for (const path in pluginModules) {
          if (path.includes(plugin.config.id) && path.endsWith(plugin.config.main)) {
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

  return {
    plugins,
    activePluginId,
    activePlugin,
    loadedPlugins,
    allPlugins,
    registerPlugin,
    loadPluginComponent,
    unloadPlugin,
    setActivePlugin,
    getPlugin,
    removePlugin,
  }
})
