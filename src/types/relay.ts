/**
 * Relay（出口网络）类型定义
 *
 * 与 Rust `src-tauri/src/relay/types.rs` 一一对应：后端统一输出 camelCase，
 * 管理 API 的 snake_case 字段在 Rust 侧完成转换。时间均为 Unix 秒，流量为字节。
 */

/** 角色：控制面 / 节点 */
export type RelayRole = 'control' | 'node'

/** `GET /admin/v1/health` */
export interface RelayAdminHealth {
  ok: boolean
  version: string
  protocol: number
}

/** `GET /admin/v1/overview` */
export interface RelayOverview {
  users: number
  devices: number
  nodes: number
  nodesOnline: number
  todayBytes: number
}

/** 管理 API 用户对象 */
export interface RelayUser {
  id: string
  username: string
  role: string
  status: string
  quotaBytes: number
  usedBytes: number
  period: string
  expiresAt: number
  maxDevices: number
  createdAt: number
  deviceCount: number
}

/** 管理 API 设备对象 */
export interface RelayDevice {
  id: string
  userId: string
  name: string
  platform: string
  appVersion: string
  lastSeenAt: number
  createdAt: number
}

/** 管理 API 节点对象 */
export interface RelayNode {
  id: string
  name: string
  address: string
  portMin: number
  portMax: number
  region: string
  weight: number
  status: string
  online: boolean
  lastSeenAt: number
  version: string
  portUsed: number
}

/** 单日用量 */
export interface RelayUsageDay {
  day: string
  bytes: number
}

/** 用量最高的用户 */
export interface RelayUsageUser {
  userId: string
  username: string
  bytes: number
}

/** `GET /admin/v1/usage?days=` */
export interface RelayUsage {
  days: RelayUsageDay[]
  topUsers: RelayUsageUser[]
}

/** `GET /admin/v1/audit?limit=` */
export interface RelayAuditEntry {
  at: number
  actorKind: string
  actorId: string
  action: string
  target: string
  detail: unknown
}

/** 控制面信息（探测结果内嵌） */
export interface RelayControlInfo {
  publicUrl?: string | null
  caPem?: string | null
}

/** `relay_probe` */
export interface RelayProbe {
  installed: boolean
  role: RelayRole | null
  version: string | null
  control: RelayControlInfo | null
  adminOk: boolean
  error: string | null
}

/** 部署进度事件 `relay:progress` */
export interface RelayProgressEvent {
  job: string
  stage: string
  ok: boolean
  message: string
}

/** 部署报告 */
export interface RelayInstallReport {
  ok: boolean
  role: string
  version: string | null
  publicUrl: string | null
  nodeId: string | null
  steps: RelayProgressEvent[]
  warnings: string[]
  error: string | null
}

/** 控制面部署选项 */
export interface RelayControlInstallOptions {
  binaryPath?: string | null
  publicNames: string[]
  publicUrl?: string | null
}

/** 节点部署选项 */
export interface RelayNodeInstallOptions {
  /** SIP003 插件名（v2ray-plugin）；null = 裸 shadowsocks */
  plugin?: string | null
  /** 客户端口径的插件参数 */
  pluginOpts?: string | null
  /** 本地插件二进制路径（留空用内置 resources/relay/v2ray-plugin-*） */
  pluginBinaryPath?: string | null
  controlServerId?: string | null
  name?: string | null
  address?: string | null
  region?: string
  weight?: number
  portMin?: number
  portMax?: number
  enableBbr?: boolean
  binaryPath?: string | null
}

/** 升级选项 */
export interface RelayUpgradeOptions {
  binaryPath?: string | null
}

/** 新建用户请求 */
export interface RelayCreateUserRequest {
  username: string
  password: string
  quotaBytes: number
  expiresAt: number
  maxDevices: number
  role: string
}

/** 更新用户请求（只提交需要修改的字段） */
export interface RelayUpdateUserRequest {
  status?: string
  quotaBytes?: number
  expiresAt?: number
  maxDevices?: number
  password?: string
}

/** 内置 Linux 二进制状态（部署向导展示） */
export interface RelayBundleStatus {
  ready: boolean
  dir?: string
  checked: string[]
}
