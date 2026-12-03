<script setup lang="ts">
/**
 * 指标卡片（设计系统基础组件）
 * @description 统一的数值 + 标签 + 提示 + 进度条卡片
 */
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    label: string
    value: string | number
    suffix?: string
    hint?: string
    /** 数值语义色 */
    tone?: 'success' | 'warning' | 'danger' | 'info' | 'muted'
    /** 0-100 的进度（传入时显示进度条） */
    progress?: number
    loading?: boolean
  }>(),
  { suffix: '', hint: '', tone: 'muted', progress: undefined, loading: false }
)

const progressPercent = computed(() => {
  if (props.progress === undefined) return undefined
  return Math.max(0, Math.min(100, props.progress))
})

const progressStatus = computed<'success' | 'warning' | 'exception'>(() => {
  const percent = progressPercent.value ?? 0
  if (percent >= 90) return 'exception'
  if (percent >= 75) return 'warning'
  return 'success'
})
</script>

<template>
  <div class="stat-card" :class="`tone-${tone}`">
    <div class="stat-label">{{ label }}</div>
    <el-skeleton v-if="loading" :rows="1" animated class="stat-skeleton" />
    <template v-else>
      <div class="stat-value-row">
        <span class="stat-value">{{ value }}</span>
        <span v-if="suffix" class="stat-suffix">{{ suffix }}</span>
      </div>
      <el-progress
        v-if="progressPercent !== undefined"
        :percentage="progressPercent"
        :status="progressStatus"
        :stroke-width="5"
        :show-text="false"
        class="stat-progress"
      />
      <div v-if="hint" class="stat-hint">{{ hint }}</div>
      <slot />
    </template>
  </div>
</template>

<style scoped>
.stat-card {
  height: 100%;
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--sc-bg-secondary);
  border: 1px solid var(--sc-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.stat-label {
  font-size: 12px;
  color: var(--sc-text-muted);
}

.stat-value-row {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
}

.stat-value {
  font-size: 22px;
  font-weight: 600;
  color: var(--sc-text-primary);
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stat-suffix {
  font-size: 13px;
  color: var(--sc-text-secondary);
}

.stat-hint {
  font-size: 12px;
  color: var(--sc-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stat-progress {
  margin-top: 2px;
}

.stat-skeleton {
  padding-top: 4px;
}

.tone-success .stat-value {
  color: var(--sc-success);
}

.tone-warning .stat-value {
  color: var(--sc-warning);
}

.tone-danger .stat-value {
  color: var(--sc-error);
}

.tone-info .stat-value {
  color: var(--sc-info);
}
</style>
