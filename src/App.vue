<script setup lang="ts">
/**
 * bundle 应用根组件：直接渲染从 ServerCraft 搬过来的 Relay 控制台页面。
 * 外层只提供最小 padding / 背景，其余布局由页面自己负责。
 */
import RelayNetwork from './RelayNetwork.vue'
</script>

<template>
  <div class="relay-app-root">
    <RelayNetwork />
  </div>
</template>

<style scoped>
.relay-app-root {
  min-height: 100%;
  padding: 16px 18px 24px;
  background: var(--sc-bg-primary);
  color: var(--sc-text-primary);
}
</style>
