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
  enabled?: boolean // 是否激活并显示在活动栏
  settings?: Record<string, any> // 插件配置属性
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
