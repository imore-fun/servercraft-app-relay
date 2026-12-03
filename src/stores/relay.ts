/**
 * Relay（出口网络）状态
 *
 * 页面只需要选择"控制面服务器"，由 store 负责探测 + 拉取管理 API 数据。
 * 所有写操作也收敛在这里：调用 API → 局部刷新 → 组件只处理提示与弹窗。
 */
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import * as relayApi from '@/api/relay'
import type {
  RelayAuditEntry,
  RelayBundleStatus,
  RelayCreateUserRequest,
  RelayDevice,
  RelayNode,
  RelayOverview,
  RelayProbe,
  RelayUpdateUserRequest,
  RelayUsage,
  RelayUser
} from '@/types/relay'

export const useRelayStore = defineStore('relay', () => {
  /** 当前选中的控制面服务器 */
  const serverId = ref('')
  const probe = ref<RelayProbe | null>(null)
  /** 内置 Linux 二进制状态（部署向导展示） */
  const bundle = ref<RelayBundleStatus | null>(null)
  const overview = ref<RelayOverview | null>(null)
  const users = ref<RelayUser[]>([])
  const nodes = ref<RelayNode[]>([])
  const usage = ref<RelayUsage | null>(null)
  const audit = ref<RelayAuditEntry[]>([])
  const devices = ref<RelayDevice[]>([])
  const devicesLoading = ref(false)
  const loading = ref(false)
  const adminError = ref('')

  /** 当前服务器是否部署了控制面（角色为 control 或探测到控制面信息） */
  const hasControl = computed(
    () => probe.value?.role === 'control' || Boolean(probe.value?.control)
  )
  /** 管理 API 是否可用（控制面 + admin token 有效） */
  const adminReady = computed(() => hasControl.value && Boolean(probe.value?.adminOk))
  /** 在线节点数 */
  const onlineNodes = computed(
    () => nodes.value.filter((node) => node.online || node.status === 'online').length
  )

  /** 读取内置二进制状态（不依赖 SSH） */
  const loadBundle = async (): Promise<void> => {
    try {
      bundle.value = await relayApi.bundleStatus()
    } catch (error) {
      console.warn('读取内置 Relay 二进制状态失败:', error)
      bundle.value = null
    }
  }

  /** 探测指定服务器（不拉取管理数据） */
  const loadProbe = async (id: string): Promise<RelayProbe> => {
    serverId.value = id
    const result = await relayApi.probe(id)
    probe.value = result
    return result
  }

  /** 并行拉取运营数据；单个接口失败不影响其他标签页 */
  const loadAdmin = async (): Promise<void> => {
    if (!adminReady.value) {
      overview.value = null
      users.value = []
      nodes.value = []
      usage.value = null
      audit.value = []
      return
    }
    loading.value = true
    adminError.value = ''
    // 切换服务器时先清空，避免把上一台控制面的数据展示成当前服务器的
    overview.value = null
    users.value = []
    nodes.value = []
    usage.value = null
    audit.value = []
    const results = await Promise.allSettled([
      relayApi.overview(serverId.value),
      relayApi.listUsers(serverId.value),
      relayApi.listNodes(serverId.value),
      relayApi.usage(serverId.value, 7),
      relayApi.audit(serverId.value, 100)
    ])
    const errors: string[] = []
    if (results[0].status === 'fulfilled') overview.value = results[0].value
    else errors.push(relayApi.errorMessage(results[0].reason))
    if (results[1].status === 'fulfilled') users.value = results[1].value
    else errors.push(relayApi.errorMessage(results[1].reason))
    if (results[2].status === 'fulfilled') nodes.value = results[2].value
    else errors.push(relayApi.errorMessage(results[2].reason))
    if (results[3].status === 'fulfilled') usage.value = results[3].value
    else errors.push(relayApi.errorMessage(results[3].reason))
    if (results[4].status === 'fulfilled') audit.value = results[4].value
    else errors.push(relayApi.errorMessage(results[4].reason))
    adminError.value = errors[0] ?? ''
    loading.value = false
  }

  /** 探测 + 拉取运营数据（失败时保留错误信息供页面展示） */
  const refresh = async (id: string): Promise<void> => {
    serverId.value = id
    loading.value = true
    adminError.value = ''
    try {
      probe.value = await relayApi.probe(id)
    } catch (error) {
      probe.value = null
      adminError.value = relayApi.errorMessage(error)
      overview.value = null
      users.value = []
      nodes.value = []
      usage.value = null
      audit.value = []
      loading.value = false
      return
    }
    loading.value = false
    await loadAdmin()
  }

  const loadUsers = async (q?: string): Promise<void> => {
    if (!adminReady.value) return
    users.value = await relayApi.listUsers(serverId.value, q ?? null)
  }

  const createUser = async (request: RelayCreateUserRequest): Promise<RelayUser> => {
    const user = await relayApi.createUser(serverId.value, request)
    await reloadAfterWrite()
    return user
  }

  const updateUser = async (
    id: string,
    patch: RelayUpdateUserRequest
  ): Promise<RelayUser> => {
    const user = await relayApi.updateUser(serverId.value, id, patch)
    await reloadAfterWrite()
    return user
  }

  const deleteUser = async (id: string): Promise<void> => {
    await relayApi.deleteUser(serverId.value, id)
    await reloadAfterWrite()
  }

  const loadDevices = async (userId: string): Promise<void> => {
    devicesLoading.value = true
    devices.value = []
    try {
      devices.value = await relayApi.listDevices(serverId.value, userId)
    } finally {
      devicesLoading.value = false
    }
  }

  const revokeDevice = async (deviceId: string): Promise<void> => {
    await relayApi.revokeDevice(serverId.value, deviceId)
    devices.value = devices.value.filter((device) => device.id !== deviceId)
  }

  const deleteNode = async (nodeId: string): Promise<void> => {
    await relayApi.deleteNode(serverId.value, nodeId)
    // 删除已经成功：后续刷新失败不应让调用方误判为删除失败
    try {
      overview.value = await relayApi.overview(serverId.value)
      nodes.value = await relayApi.listNodes(serverId.value)
    } catch (error) {
      console.warn('Relay 节点已删除，但刷新列表失败:', error)
    }
  }

  const rotateNodeToken = async (nodeId: string): Promise<string> => {
    return await relayApi.rotateNodeToken(serverId.value, nodeId)
  }

  const loadUsage = async (days: number): Promise<void> => {
    usage.value = await relayApi.usage(serverId.value, days)
  }

  const loadAudit = async (limit: number): Promise<void> => {
    audit.value = await relayApi.audit(serverId.value, limit)
  }

  /** 写操作成功后的刷新（失败只记录日志，不覆盖写操作的成功结果） */
  const reloadAfterWrite = async (): Promise<void> => {
    if (!adminReady.value) return
    try {
      overview.value = await relayApi.overview(serverId.value)
    } catch (error) {
      console.warn('Relay 概览刷新失败:', error)
    }
    try {
      users.value = await relayApi.listUsers(serverId.value)
    } catch (error) {
      console.warn('Relay 用户列表刷新失败:', error)
    }
  }

  const reset = (): void => {
    serverId.value = ''
    probe.value = null
    overview.value = null
    users.value = []
    nodes.value = []
    usage.value = null
    audit.value = []
    devices.value = []
    adminError.value = ''
    loading.value = false
  }

  return {
    serverId,
    probe,
    bundle,
    overview,
    users,
    nodes,
    usage,
    audit,
    devices,
    devicesLoading,
    loading,
    adminError,
    hasControl,
    adminReady,
    onlineNodes,
    refresh,
    loadProbe,
    loadBundle,
    loadAdmin,
    loadUsers,
    createUser,
    updateUser,
    deleteUser,
    loadDevices,
    revokeDevice,
    deleteNode,
    rotateNodeToken,
    loadUsage,
    loadAudit,
    reset
  }
})
