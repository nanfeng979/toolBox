import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import type { TodoItem, GroupNode } from '../types'

export function useTodoTree(todos: Ref<TodoItem[]>) {
  const expandedGroups = ref<Record<string, boolean>>({})

  const todoTree = computed(() => {
    const root: GroupNode = { name: 'Root', fullPath: '', children: {}, todos: [] }
    
    todos.value.forEach(todo => {
      const path = todo.group || '默认组'
      const parts = path.split('/').filter(p => p.trim() !== '')
      
      let current = root
      let currentPath = ''
      
      parts.forEach((part, index) => {
        currentPath = currentPath ? `${currentPath}/${part}` : part
        if (!current.children[part]) {
          current.children[part] = {
            name: part,
            fullPath: currentPath,
            children: {},
            todos: []
          }
        }
        current = current.children[part]
        
        if (expandedGroups.value[currentPath] === undefined) {
          expandedGroups.value[currentPath] = true
        }
      })
      
      current.todos.push(todo)
    })
    
    return root
  })

  const flatDisplayList = computed(() => {
    const list: any[] = []
    
    function walk(node: GroupNode, level: number) {
      const childKeys = Object.keys(node.children).sort()
      childKeys.forEach(key => {
        const child = node.children[key]
        list.push({
          type: 'group',
          id: child.fullPath,
          name: child.name,
          path: child.fullPath,
          level: level,
          expanded: !!expandedGroups.value[child.fullPath]
        })
        
        if (expandedGroups.value[child.fullPath]) {
          walk(child, level + 1)
        }
      })
      
      node.todos.forEach(todo => {
        list.push({
          type: 'todo',
          id: todo.id,
          todo: todo,
          level: level
        })
      })
    }
    
    walk(todoTree.value, 0)
    return list
  })

  const elementTreeData = computed(() => {
    const transform = (node: GroupNode): any => {
      const childrenVals = Object.values(node.children)
      childrenVals.sort((a,b) => a.name.localeCompare(b.name))
      
      const children = childrenVals.map(transform)
      
      return {
        label: node.name,
        value: node.fullPath,
        children: children.length ? children : undefined
      }
    }
    const roots = Object.values(todoTree.value.children).sort((a,b) => a.name.localeCompare(b.name))
    return roots.map(transform)
  })

  function toggleGroup(path: string) {
    expandedGroups.value[path] = !expandedGroups.value[path]
  }

  return {
    expandedGroups,
    todoTree,
    flatDisplayList,
    elementTreeData,
    toggleGroup
  }
}
