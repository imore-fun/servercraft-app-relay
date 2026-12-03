<script setup lang="ts">
/**
 * 状态徽标（设计系统基础组件）
 * @description 统一"健康/连接/服务/事件"状态的颜色与文案
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { STATUS_I18N_KEY, toneOfStatus, type Tone } from '@/utils/vocabulary'

const props = withDefaults(
  defineProps<{
    status: string
    /** 覆盖显示文案 */
    label?: string
    /** 是否显示圆点 */
    dot?: boolean
    size?: 'small' | 'default'
  }>(),
  { label: '', dot: true, size: 'small' }
)

const { t } = useI18n()

const tone = computed<Tone>(() => toneOfStatus(props.status))

const text = computed(() => {
  if (props.label) return props.label
  const key = STATUS_I18N_KEY[props.status]
  return key ? t(key) : props.status
})
</script>

<template>
  <span class="status-pill" :class="[`tone-${tone}`, `size-${size}`]">
    <span v-if="dot" class="status-dot" />
    <slot>{{ text }}</slot>
  </span>
</template>

<style scoped>
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border-radius: 999px;
  border: 1px solid transparent;
  font-weight: 500;
  white-space: nowrap;
  line-height: 1.4;
}

.size-small {
  font-size: 12px;
  padding: 1px 8px;
}

.size-default {
  font-size: 13px;
  padding: 2px 10px;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: none;
}

.tone-success {
  color: var(--sc-success);
  background: color-mix(in srgb, var(--sc-success) 14%, transparent);
  border-color: color-mix(in srgb, var(--sc-success) 30%, transparent);
}

.tone-warning {
  color: var(--sc-warning);
  background: color-mix(in srgb, var(--sc-warning) 14%, transparent);
  border-color: color-mix(in srgb, var(--sc-warning) 30%, transparent);
}

.tone-danger {
  color: var(--sc-error);
  background: color-mix(in srgb, var(--sc-error) 14%, transparent);
  border-color: color-mix(in srgb, var(--sc-error) 30%, transparent);
}

.tone-info {
  color: var(--sc-info);
  background: color-mix(in srgb, var(--sc-info) 14%, transparent);
  border-color: color-mix(in srgb, var(--sc-info) 30%, transparent);
}

.tone-muted {
  color: var(--sc-text-secondary);
  background: color-mix(in srgb, var(--sc-text-secondary) 12%, transparent);
  border-color: color-mix(in srgb, var(--sc-text-secondary) 26%, transparent);
}
</style>
