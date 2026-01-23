import type { PluginConfig } from '@/types/plugin'

/**
 * 插件加载器
 * 负责从文件系统读取插件配置并加载插件
 */
export class PluginLoader {
  /**
   * 从目录加载插件
   * @param pluginPath 插件目录路径
   * @returns 插件配置
   */
  async loadFromDirectory(pluginPath: string): Promise<PluginConfig | null> {
    try {
      // 在 Electron 环境中，需要使用 fs 模块读取文件
      // 这里使用 fetch 来模拟加载配置文件
      const response = await fetch(`${pluginPath}/plugin.config.json`)
      if (!response.ok) {
        throw new Error(`Failed to load plugin config from ${pluginPath}`)
      }
      const config: PluginConfig = await response.json()
      return config
    } catch (error) {
      console.error(`Failed to load plugin from ${pluginPath}:`, error)
      return null
    }
  }

  /**
   * 加载多个插件
   * @param pluginPaths 插件目录路径数组
   * @returns 插件配置数组
   */
  async loadMultiple(pluginPaths: string[]): Promise<PluginConfig[]> {
    const configs = await Promise.all(
      pluginPaths.map(path => this.loadFromDirectory(path))
    )
    return configs.filter((config): config is PluginConfig => config !== null)
  }

  /**
   * 验证插件配置
   * @param config 插件配置
   * @returns 是否有效
   */
  validateConfig(config: PluginConfig): boolean {
    const required = ['id', 'name', 'version', 'main']
    return required.every(field => config[field as keyof PluginConfig] !== undefined)
  }

  /**
   * 获取插件组件路径
   * @param config 插件配置
   * @returns 组件完整路径
   */
  getComponentPath(config: PluginConfig, basePath = '/plugins'): string {
    return `${basePath}/${config.category || 'default'}/${config.id}/${config.main}`
  }
}

// 导出单例
export const pluginLoader = new PluginLoader()
