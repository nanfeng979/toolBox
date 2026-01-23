import { pluginLoader } from './pluginLoader'
import type { PluginConfig } from '@/types/plugin'

/**
 * 插件注册表
 * 负责扫描、注册和管理所有可用插件
 */
export class PluginRegistry {
  private static instance: PluginRegistry

  private constructor() {}

  static getInstance(): PluginRegistry {
    if (!PluginRegistry.instance) {
      PluginRegistry.instance = new PluginRegistry()
    }
    return PluginRegistry.instance
  }

  private getPluginStore() {
    const { usePluginStore } = require('@/stores/plugin')
    return usePluginStore()
  }

  /**
   * 从配置注册单个插件
   */
  async registerFromConfig(config: PluginConfig): Promise<boolean> {
    if (!pluginLoader.validateConfig(config)) {
      console.error(`Invalid plugin config: ${config.id}`)
      return false
    }

    this.getPluginStore().registerPlugin(config)
    return true
  }

  /**
   * 从目录扫描并注册插件
   */
  async scanAndRegister(pluginPath: string): Promise<boolean> {
    const config = await pluginLoader.loadFromDirectory(pluginPath)
    if (!config) return false

    return this.registerFromConfig(config)
  }

  /**
   * 批量注册插件
   */
  async registerBatch(pluginPaths: string[]): Promise<number> {
    const configs = await pluginLoader.loadMultiple(pluginPaths)
    let count = 0

    for (const config of configs) {
      if (await this.registerFromConfig(config)) {
        count++
      }
    }

    return count
  }

  /**
   * 加载插件组件
   */
  async loadPlugin(id: string): Promise<boolean> {
    await this.getPluginStore().loadPluginComponent(id)
    const plugin = this.getPluginStore().getPlugin(id)
    return plugin?.loaded ?? false
  }

  /**
   * 批量加载插件
   */
  async loadAll(): Promise<void> {
    const plugins = this.getPluginStore().allPlugins
    for (const plugin of plugins) {
      await this.loadPlugin(plugin.id)
    }
  }

  /**
   * 卸载插件
   */
  unloadPlugin(id: string): void {
    this.getPluginStore().unloadPlugin(id)
  }

  /**
   * 获取所有插件
   */
  getAllPlugins() {
    return this.getPluginStore().allPlugins
  }

  /**
   * 获取已加载的插件
   */
  getLoadedPlugins() {
    return this.getPluginStore().loadedPlugins
  }
}

// 导出类，让调用者自己创建实例
export { PluginRegistry }

