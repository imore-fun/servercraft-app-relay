<script setup lang="ts">
/**
 * 空状态（设计系统基础组件）
 * @description 统一空列表/未配置/无数据时的引导
 */
withDefaults(
  defineProps<{
    title: string
    description?: string
    /** 行动按钮文案（传入时显示按钮） */
    actionLabel?: string
    icon?: 'empty' | 'server' | 'search' | 'file' | 'alert'
  }>(),
  { description: '', actionLabel: '', icon: 'empty' }
)

const emit = defineEmits<{
  (e: 'action'): void
}>()

const icons: Record<string, string> = {
  empty: '📭',
  server: '🖥️',
  search: '🔍',
  file: '📁',
  alert: '⚠️'
}
</script>

<template>
  <div class="empty-state">
    <div class="empty-icon">{{ icons[icon] }}</div>
    <div class="empty-title">{{ title }}</div>
    <div v-if="description" class="empty-description">{{ description }}</div>
    <el-button v-if="actionLabel" type="primary" class="empty-action" @click="emit('action')">
      {{ actionLabel }}
    </el-button>
    <slot />
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 24px;
  text-align: center;
  color: var(--sc-text-secondary);
}

.empty-icon {
  font-size: 32px;
  line-height: 1;
  opacity: 0.85;
}

.empty-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--sc-text-primary);
}

.empty-description {
  font-size: 13px;
  max-width: 520px;
  line-height: 1.6;
}

.empty-action {
  margin-top: 6px;
}
</style>
