<script setup lang="ts">
/**
 * 加载状态（设计系统基础组件）
 * @description 统一的骨架/加载占位，避免各页面自己写 el-skeleton
 */
withDefaults(
  defineProps<{
    /** 骨架行数 */
    rows?: number
    /** 可选提示文案 */
    text?: string
    /** 卡片式骨架（用于卡片网格） */
    cards?: number
  }>(),
  { rows: 4, text: '', cards: 0 }
)
</script>

<template>
  <div class="loading-state">
    <div v-if="text" class="loading-text">{{ text }}</div>
    <div v-if="cards > 0" class="loading-cards">
      <el-skeleton v-for="index in cards" :key="index" animated class="loading-card">
        <template #template>
          <el-skeleton-item variant="rect" style="height: 92px; border-radius: 10px" />
        </template>
      </el-skeleton>
    </div>
    <el-skeleton v-else :rows="rows" animated />
  </div>
</template>

<style scoped>
.loading-state {
  padding: 12px 4px;
}

.loading-text {
  font-size: 13px;
  color: var(--sc-text-secondary);
  margin-bottom: 10px;
}

.loading-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}

.loading-card {
  width: 100%;
}
</style>
