export interface TodoItem {
  id: string
  selector: string
  note: string
  group?: string
  priority?: string
  createdAt: number
  done: boolean
  isAvailable?: boolean
}

export interface GroupNode {
  name: string
  fullPath: string
  children: Record<string, GroupNode>
  todos: TodoItem[]
}

export const _dummy = true
