<script setup lang="ts">
/**
 * 页面头（设计系统基础组件）
 * @description 统一页面标题、说明、返回与右侧操作区
 */
import { useRouter } from 'vue-router'
import { ArrowLeft } from '@element-plus/icons-vue'

const props = withDefaults(
  defineProps<{
    title: string
    description?: string
    /** 返回目标路由（传入时显示返回按钮） */
    backTo?: string
    /** 是否显示返回按钮但不要跳转（走 back 事件） */
    showBack?: boolean
  }>(),
  { description: '', backTo: '', showBack: false }
)

const emit = defineEmits<{
  (e: 'back'): void
}>()

const router = useRouter()

const handleBack = () => {
  emit('back')
  if (props.backTo) {
    router.push(props.backTo)
  } else if (props.showBack) {
    router.back()
  }
}
</script>

<template>
  <div class="page-header">
    <div class="page-header-main">
      <el-button v-if="backTo || showBack" text :icon="ArrowLeft" class="back-btn" @click="handleBack" />
      <div class="page-header-titles">
        <h1 class="page-title">{{ title }}</h1>
        <p v-if="description" class="page-description">{{ description }}</p>
      </div>
    </div>
    <div v-if="$slots.actions" class="page-header-actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<style scoped>
.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.page-header-main {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
}

.back-btn {
  margin-top: 2px;
}

.page-header-titles {
  min-width: 0;
}

.page-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--sc-text-primary);
  line-height: 1.4;
}

.page-description {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--sc-text-secondary);
  line-height: 1.5;
}

.page-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
</style>
