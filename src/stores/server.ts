/**
 * Server store —— 宿主 SDK shim
 *
 * RelayNetwork.vue 只用到了 ServerCraft 里 server store 的很小一部分：
 *   - `servers`：下拉框里的候选服务器（id/name/host）
 *   - `currentServer`：默认选中的控制面服务器
 *   - `init()`：首次加载
 * 因此这里用 pinia 重写一个最小 store，数据来自宿主 SDK：
 *   - `sc.servers()`        → {id,name,host,port,group,status,agentAvailable}[]
 *   - `sc.currentServer()`  → 宿主当前选中的服务器（没有则 null）
 *
 * 近似实现：宿主不提供"把某台服务器设为当前"的 SDK 能力，`select()` 只改本地状态。
 */
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import sc from '@/api/sdk'
import type { HostServerInfo } from '@/types/sdk'

export type HostServer = HostServerInfo

export const useServerStore = defineStore('server', () => {
  /** 宿主服务器列表（脱敏） */
  const servers = ref<HostServerInfo[]>([])
  /** 宿主当前选中的服务器 */
  const currentServer = ref<HostServerInfo | null>(null)
  const loading = ref(false)
  const initialized = ref(false)
  const error = ref('')

  /** 当前服务器的 id（无则空串） */
  const currentServerId = computed(() => currentServer.value?.id ?? '')

  /** 按 id 查服务器 */
  const byId = (id: string): HostServerInfo | null =>
    servers.value.find((server) => server.id === id) ?? null

  /** 拉取服务器列表 + 宿主当前服务器 */
  const load = async (): Promise<void> => {
    loading.value = true
    error.value = ''
    try {
      const list = await sc.servers()
      servers.value = Array.isArray(list) ? list : []
      let current: HostServerInfo | null = null
      try {
        current = await sc.currentServer()
      } catch (currentError) {
        // 宿主未选服务器 / 版本不支持：不阻塞列表展示
        console.warn('[servercraft-app-relay] servers.current 读取失败:', currentError)
      }
      currentServer.value =
        current && servers.value.some((server) => server.id === current.id)
          ? current
          : null
      initialized.value = true
    } catch (loadError) {
      servers.value = []
      currentServer.value = null
      error.value = loadError instanceof Error ? loadError.message : String(loadError)
      throw loadError
    } finally {
      loading.value = false
    }
  }

  /** 页面 onMounted 调用；重复调用不重复拉取 */
  const init = async (): Promise<void> => {
    if (initialized.value) return
    await load()
  }

  /** 本地切换当前服务器（宿主无对应写接口，仅影响本应用内的选择） */
  const select = (id: string): void => {
    currentServer.value = byId(id)
  }

  return {
    servers,
    currentServer,
    currentServerId,
    loading,
    initialized,
    error,
    byId,
    load,
    init,
    select
  }
})
