<script setup lang="ts">
/**
 * 错误状态（设计系统基础组件）
 * @description 统一"发生了什么 + 为什么 + 下一步"的错误呈现
 */
import { useI18n } from 'vue-i18n'

withDefaults(
  defineProps<{
    title?: string
    message: string
    /** 可执行的下一步建议 */
    hint?: string
    retryLabel?: string
    /** 是否显示展开详情（原始错误） */
    detail?: string
  }>(),
  { title: '', hint: '', retryLabel: '', detail: '' }
)

const emit = defineEmits<{
  (e: 'retry'): void
}>()

const { t } = useI18n()
</script>

<template>
  <div class="error-state">
    <div class="error-icon">⚠️</div>
    <div class="error-title">{{ title || t('status.failed') }}</div>
    <div class="error-message">{{ message }}</div>
    <div v-if="hint" class="error-hint">{{ hint }}</div>
    <div class="error-actions">
      <el-button v-if="retryLabel !== '' || !$slots.actions" size="small" @click="emit('retry')">
        {{ retryLabel || t('action.retry') }}
      </el-button>
      <slot name="actions" />
    </div>
    <el-collapse v-if="detail" class="error-detail">
      <el-collapse-item :title="t('common.info')">
        <pre>{{ detail }}</pre>
      </el-collapse-item>
    </el-collapse>
  </div>
</template>

<style scoped>
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px 24px;
  text-align: center;
  border: 1px solid color-mix(in srgb, var(--sc-error) 30%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--sc-error) 6%, transparent);
}

.error-icon {
  font-size: 26px;
}

.error-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--sc-error);
}

.error-message {
  font-size: 13px;
  color: var(--sc-text-primary);
  max-width: 640px;
  line-height: 1.6;
  word-break: break-word;
}

.error-hint {
  font-size: 12px;
  color: var(--sc-text-secondary);
  max-width: 640px;
  line-height: 1.6;
}

.error-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.error-detail {
  width: 100%;
  max-width: 720px;
  text-align: left;
  margin-top: 8px;
}

.error-detail pre {
  margin: 0;
  max-height: 200px;
  overflow: auto;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
