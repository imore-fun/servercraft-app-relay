/**
 * Relay（出口网络）API —— ServerCraft 宿主 Plugin SDK 版
 *
 * 原实现直接 `invoke('relay_*')` 走 Tauri IPC；bundle 应用运行在 opaque sandbox
 * iframe 里，没有 Tauri IPC，因此统一改走宿主注入的 Plugin SDK（`sc.relay.*`）。
 * 方法名/参数对象与原来的 invoke 命令一一对应，页面与 store 不需要感知差异。
 *
 * 契约见 ServerCraft `docs/PLUGIN-SDK.md` §“relay 能力”：部署类方法 SDK 内部不限时，
 * 进度通过 `relay.progress` 事件推送。
 */
import type { UnlistenFn } from '@tauri-apps/api/event'
import sc from './sdk'
import type {
  RelayAdminHealth,
  RelayAuditEntry,
  RelayBundleStatus,
  RelayControlInstallOptions,
  RelayCreateUserRequest,
  RelayDevice,
  RelayInstallReport,
  RelayNode,
  RelayNodeInstallOptions,
  RelayOverview,
  RelayProbe,
  RelayProgressEvent,
  RelayUpdateUserRequest,
  RelayUpgradeOptions,
  RelayUsage,
  RelayUser
} from '@/types/relay'

/** 部署进度事件名（宿主事件 topic 为 `relay.progress`，此处保留原常量值） */
export const RELAY_PROGRESS_EVENT = 'relay:progress'

// ==================== 运行时检测 / 错误处理 ====================

/**
 * 是否运行在 Tauri 桌面前端。
 *
 * bundle 应用一定运行在宿主窗口里（通过宿主 SDK 调能力），页面用这个开关禁用
 * 「需要桌面环境」的按钮，因此恒为 true。
 */
export function isTauriRuntime(): boolean {
  return true
}

/** 归一化 SDK 抛出的错误（宿主的 RPC 错误形如 { code, message }） */
export function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error
  if (error instanceof Error) return error.message
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string' && message) return message
  }
  try {
    const serialized = JSON.stringify(error)
    if (serialized && serialized !== '{}') return serialized
  } catch {
    // 忽略循环引用等序列化失败
  }
  return String(error)
}

// ==================== 探测 / 部署 ====================

/** 内置 Linux 二进制状态（不依赖 SSH） */
export const bundleStatus = async (): Promise<RelayBundleStatus> => {
  return await sc.relay.status()
}

/** 探测服务器上的 Relay 安装情况 */
export const probe = async (serverId: string): Promise<RelayProbe> => {
  return await sc.relay.probe({ serverId })
}

/** 部署/重装控制面 */
export const installControl = async (
  serverId: string,
  options: RelayControlInstallOptions
): Promise<RelayInstallReport> => {
  return await sc.relay.controlInstall({ serverId, options })
}

/** 部署/重装节点 */
export const installNode = async (
  serverId: string,
  options: RelayNodeInstallOptions
): Promise<RelayInstallReport> => {
  return await sc.relay.nodeInstall({ serverId, options })
}

/** 升级控制面或节点 */
export const upgrade = async (
  serverId: string,
  role: string,
  options: RelayUpgradeOptions
): Promise<RelayInstallReport> => {
  return await sc.relay.upgrade({ serverId, role, options })
}

/** 卸载控制面或节点（purgeData 时同时删除数据目录） */
export const uninstall = async (
  serverId: string,
  role: string,
  purgeData = false
): Promise<string> => {
  return await sc.relay.uninstall({ serverId, role, purgeData })
}

// ==================== 管理 API ====================

/** 管理 API 健康（验证隧道 + admin token） */
export const adminHealth = async (serverId: string): Promise<RelayAdminHealth> => {
  return await sc.relay.health({ serverId })
}

/** 概览 */
export const overview = async (serverId: string): Promise<RelayOverview> => {
  return await sc.relay.overview({ serverId })
}

/** 用户列表 */
export const listUsers = async (serverId: string, q?: string | null): Promise<RelayUser[]> => {
  return await sc.relay.usersList({ serverId, q: q ?? null })
}

/** 新建用户 */
export const createUser = async (
  serverId: string,
  request: RelayCreateUserRequest
): Promise<RelayUser> => {
  return await sc.relay.userCreate({ serverId, request })
}

/** 更新用户 */
export const updateUser = async (
  serverId: string,
  id: string,
  patch: RelayUpdateUserRequest
): Promise<RelayUser> => {
  return await sc.relay.userUpdate({ serverId, id, patch })
}

/** 删除用户 */
export const deleteUser = async (serverId: string, id: string): Promise<void> => {
  return await sc.relay.userDelete({ serverId, id })
}

/** 设备列表 */
export const listDevices = async (
  serverId: string,
  userId?: string | null
): Promise<RelayDevice[]> => {
  return await sc.relay.devicesList({ serverId, userId: userId ?? null })
}

/** 吊销设备 */
export const revokeDevice = async (serverId: string, deviceId: string): Promise<void> => {
  return await sc.relay.deviceRevoke({ serverId, deviceId })
}

/** 节点列表 */
export const listNodes = async (serverId: string): Promise<RelayNode[]> => {
  return await sc.relay.nodesList({ serverId })
}

/** 从控制面删除节点 */
export const deleteNode = async (serverId: string, nodeId: string): Promise<void> => {
  return await sc.relay.nodeDelete({ serverId, nodeId })
}

/** 轮换节点 token（只显示一次） */
export const rotateNodeToken = async (serverId: string, nodeId: string): Promise<string> => {
  return await sc.relay.nodeRotateToken({ serverId, nodeId })
}

/** 用量统计 */
export const usage = async (serverId: string, days = 7): Promise<RelayUsage> => {
  return await sc.relay.usage({ serverId, days })
}

/** 审计日志 */
export const audit = async (serverId: string, limit = 100): Promise<RelayAuditEntry[]> => {
  return await sc.relay.audit({ serverId, limit })
}

/** 导出客户端构建数据（build-profile.json 文本） */
export const exportClientProfile = async (serverId: string): Promise<string> => {
  return await sc.relay.profile({ serverId })
}

// ==================== 事件 ====================

/**
 * 把宿主推送的进度载荷归一化成页面使用的 `RelayProgressEvent`。
 *
 * ServerCraft 宿主目前直接把 Rust 的 `RelayProgress`（{job, stage, ok, message}）
 * 透传过来；SDK 文档里写的是 {job, step, status, message}，这里两种都兼容。
 */
function normalizeProgressEvent(raw: unknown): RelayProgressEvent {
  const event = (raw ?? {}) as Partial<RelayProgressEvent> & {
    step?: unknown
    status?: unknown
  }
  return {
    job: typeof event.job === 'string' ? event.job : '',
    stage:
      typeof event.stage === 'string'
        ? event.stage
        : typeof event.step === 'string'
          ? event.step
          : '',
    ok: typeof event.ok === 'boolean' ? event.ok : event.status === 'ok',
    message: typeof event.message === 'string' ? event.message : ''
  }
}

/** 订阅部署进度事件（返回取消订阅函数） */
export const listenRelayProgress = async (
  handler: (event: RelayProgressEvent) => void
): Promise<UnlistenFn> => {
  return sc.on('relay.progress', (data: unknown) => {
    handler(normalizeProgressEvent(data))
  })
}
