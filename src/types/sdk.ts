/**
 * ServerCraft 宿主 Plugin SDK 的类型定义（bundle 应用侧）
 *
 * 宿主会在加载 bundle 前注入 `public/plugins/servercraft-plugin-sdk.js`，
 * 它把 `window.ServerCraftPlugin` 挂到全局；这里只声明本应用实际用到的部分。
 *
 * 契约见 ServerCraft `docs/PLUGIN-SDK.md`（SDK 1.1，protocol 1）。
 */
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
  RelayUpdateUserRequest,
  RelayUpgradeOptions,
  RelayUsage,
  RelayUser
} from './relay'

/** 取消订阅函数（与 @tauri-apps/api/event 的 UnlistenFn 同形） */
export type UnlistenFn = () => void

/** `servers.list` / `servers.current` 返回的脱敏服务器对象 */
export interface HostServerInfo {
  id: string
  name: string
  host: string
  port?: number
  group?: string
  status?: string
  agentAvailable?: boolean
}

/** 宿主 `ready` 事件 / `host.info` 返回的宿主信息 */
export interface HostReadyInfo {
  protocolVersion?: number
  sdkVersion?: string
  hostVersion?: string | null
  capabilities?: string[]
  appId?: string
  appVersion?: string | null
  permissions?: string[]
  /** 宿主当前窗口风格（0.1.x 为 mac/win）；若未来返回 dark/light 则应用会跟随 */
  theme?: string
  /** 宿主当前语言：zhCN / en */
  locale?: string
  currentServerId?: string | null
}

/** `host.pickFile` 返回值（取消为 `{ path: null }`） */
export interface PickFileResult {
  path: string | string[] | null
}

/** 宿主 SDK 客户端（只声明本应用用到的能力） */
export interface ServerCraftPluginClient {
  /** 与宿主握手完成（收到 ready / hello 响应）后 resolve */
  ready: Promise<HostReadyInfo>
  request(
    method: string,
    params?: Record<string, unknown>,
    opts?: { timeoutMs?: number }
  ): Promise<unknown>
  hostInfo(): Promise<HostReadyInfo>
  capabilities(): Promise<string[]>
  servers(): Promise<HostServerInfo[]>
  currentServer(): Promise<HostServerInfo | null>
  pickFile(params?: { title?: string; multiple?: boolean }): Promise<PickFileResult | null>
  copyText(text: string): Promise<{ copied: boolean }>
  on(topic: string, handler: (data: unknown) => void): UnlistenFn
  /** Relay（出口网络）能力：部署类方法内部不限时，进度走 `relay.progress` 事件 */
  relay: {
    status(): Promise<RelayBundleStatus>
    probe(params: { serverId: string }): Promise<RelayProbe>
    health(params: { serverId: string }): Promise<RelayAdminHealth>
    overview(params: { serverId: string }): Promise<RelayOverview>
    usersList(params: { serverId: string; q?: string | null }): Promise<RelayUser[]>
    userCreate(params: { serverId: string; request: RelayCreateUserRequest }): Promise<RelayUser>
    userUpdate(params: {
      serverId: string
      id: string
      patch: RelayUpdateUserRequest
    }): Promise<RelayUser>
    userDelete(params: { serverId: string; id: string }): Promise<void>
    devicesList(params: { serverId: string; userId?: string | null }): Promise<RelayDevice[]>
    deviceRevoke(params: { serverId: string; deviceId: string }): Promise<void>
    nodesList(params: { serverId: string }): Promise<RelayNode[]>
    nodeDelete(params: { serverId: string; nodeId: string }): Promise<void>
    nodeRotateToken(params: { serverId: string; nodeId: string }): Promise<string>
    usage(params: { serverId: string; days?: number }): Promise<RelayUsage>
    audit(params: { serverId: string; limit?: number }): Promise<RelayAuditEntry[]>
    profile(params: { serverId: string }): Promise<string>
    controlInstall(params: {
      serverId: string
      options: RelayControlInstallOptions
    }): Promise<RelayInstallReport>
    nodeInstall(params: {
      serverId: string
      options: RelayNodeInstallOptions
    }): Promise<RelayInstallReport>
    upgrade(params: {
      serverId: string
      role: string
      options: RelayUpgradeOptions
    }): Promise<RelayInstallReport>
    uninstall(params: {
      serverId: string
      role: string
      purgeData?: boolean
    }): Promise<string>
  }
}

/** 宿主注入的全局 SDK 工厂 */
export interface ServerCraftPluginGlobal {
  protocolVersion?: number
  sdkVersion?: string
  createClient(options?: {
    timeoutMs?: number
    onReady?: (info: HostReadyInfo) => void
  }): ServerCraftPluginClient
}

declare global {
  interface Window {
    ServerCraftPlugin?: ServerCraftPluginGlobal
  }
}
