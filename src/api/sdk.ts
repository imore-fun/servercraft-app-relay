/**
 * 宿主 Plugin SDK 单例
 *
 * bundle 应用由宿主加载：宿主先注入 servercraft-plugin-sdk.js，再执行本 bundle，
 * 所以这里可以直接从 `window.ServerCraftPlugin` 创建客户端。
 *
 * 本地 `vite dev` 没有宿主注入，这里退化成一个"全部报错"的占位客户端，
 * 让页面能正常渲染并展示错误态（而不是在模块加载阶段直接白屏）。
 */
import type { ServerCraftPluginClient } from '../types/sdk'

/** 本地开发（无宿主）时的占位客户端：所有宿主调用都 reject */
function createUnavailableClient(reason: string): ServerCraftPluginClient {
  const fail = (method: string): Promise<never> =>
    Promise.reject(new Error(`${reason}：${method} 不可用（请在 ServerCraft 宿主中打开）`))

  const relay = new Proxy({} as ServerCraftPluginClient['relay'], {
    get(_target, property) {
      return () => fail(`relay.${String(property)}`)
    }
  })

  return {
    ready: Promise.resolve({ appId: 'dev', theme: 'dark', locale: 'zhCN', permissions: [] }),
    request: (method) => fail(method),
    hostInfo: () => fail('host.info'),
    capabilities: () => Promise.resolve([]),
    servers: () => fail('servers.list'),
    currentServer: () => fail('servers.current'),
    pickFile: () => fail('host.pickFile'),
    copyText: () => fail('host.copyText'),
    on: () => () => {},
    relay
  }
}

const factory = typeof window !== 'undefined' ? window.ServerCraftPlugin : undefined

const sc: ServerCraftPluginClient =
  factory && typeof factory.createClient === 'function'
    ? factory.createClient({ timeoutMs: 30000 })
    : createUnavailableClient('未检测到 window.ServerCraftPlugin')

if (!factory) {
  console.warn(
    '[servercraft-app-relay] 未检测到宿主 SDK（window.ServerCraftPlugin），已启用离线占位客户端。' +
      '该 bundle 需要通过 ServerCraft 宿主加载，或由宿主先注入 servercraft-plugin-sdk.js。'
  )
}

export default sc
