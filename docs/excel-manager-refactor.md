# ExcelManager 拆分与结构优化记录

日期：2026-02-01

## 目标
- 降低 ExcelManager 主组件体积
- 通过 composable/组件化方式拆分逻辑
- 把样式独立到文件，便于统一管理
- 保留现有行为，减少改动风险

## 本次优化内容
### 1) 业务逻辑拆分为 composables
- 新增文件加载与工作簿状态管理：
  - src/plugins/external/excel-manager/composables/useWorkbook.ts
- 新增选区与头部高亮逻辑：
  - src/plugins/external/excel-manager/composables/useSelection.ts
- 新增自动填充逻辑：
  - src/plugins/external/excel-manager/composables/useAutofill.ts
- 新增保存/另存为与提示流程：
  - src/plugins/external/excel-manager/composables/useSaveFlow.ts
- 新增网格尺寸与滚动扩展逻辑：
  - src/plugins/external/excel-manager/composables/useGridSizing.ts

### 2) UI 拆分为小组件
- 行头/列头/角标拆分：
  - src/plugins/external/excel-manager/components/grid/RowHeaderCell.vue
  - src/plugins/external/excel-manager/components/grid/ColHeaderCell.vue
  - src/plugins/external/excel-manager/components/grid/CornerHeaderCell.vue

### 3) 样式抽离
- ExcelManager 样式统一迁移至：
  - src/plugins/external/excel-manager/styles/ExcelManager.css

### 4) 类型统一
- 新增统一类型定义：
  - src/plugins/external/excel-manager/types.ts
- ExcelTabs 与其它模块复用类型

## ExcelManager 当前职责
- 仅保留：组件编排、事件转发、上下文注入与关键计算触发
- 复杂逻辑已迁出，便于未来扩展与单元测试

## 后续可继续优化的方向
1. 将公式计算缓存/刷新逻辑抽为 useFormulaCache
2. 提取“空态/加载态/错误态”展示为通用 UI 组件
3. 将表格主体拆分为 GridBody 组件，进一步精简模板
4. 若插件继续增多，统一在 plugins 目录下定义共享 UI 与工具库
