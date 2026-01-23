// 插件配置接口
export interface PluginConfig {
  id: string
  name: string
  version: string
  author?: string
  description?: string
  main: string // 主组件路径，相对于插件目录
  icon?: string
  category?: string
  dependencies?: Record<string, string>
}

// 插件状态
export interface Plugin {
  id: string
  config: PluginConfig
  component?: any // Vue 组件
  loaded: boolean
  error?: string
}

// 插件分类
export interface PluginCategory {
  id: string
  name: string
  plugins: string[]
}
