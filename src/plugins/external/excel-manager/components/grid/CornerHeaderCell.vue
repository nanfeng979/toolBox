<template>
  <th class="row-header-cell corner"></th>
</template>

<style scoped>
.row-header-cell {
  background: #f8f9fa;
  border: 1px solid #d4d4d4;
  padding: 4px 8px;
  color: #666;
  font-weight: 600;
  text-align: center;
  width: 40px;
  position: sticky;
  left: 0;
  z-index: 10;
}

.row-header-cell.corner {
  z-index: 20; /* Highest z-index for corner */
  top: 0;
  left: 0;
}
</style>
