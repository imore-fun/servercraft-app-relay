/**
 * `vue-router` shim
 *
 * RelayNetwork.vue 里只用到 `useRouter().push('/servers')`（"去服务器列表"空状态按钮）。
 * bundle 应用运行在沙箱 iframe 里、没有宿主路由，因此这里给一个空实现：
 * 点击后会静默无动作，但页面逻辑（`void router.push(...)`）完全兼容。
 */
export interface RelayRouterShim {
  push(to: string): Promise<void>
  replace(to: string): Promise<void>
  back(): void
  forward(): void
  go(delta: number): void
}

const router: RelayRouterShim = {
  async push() {
    // 沙箱内没有路由：忽略
  },
  async replace() {
    // 沙箱内没有路由：忽略
  },
  back() {
    // 沙箱内没有路由：忽略
  },
  forward() {
    // 沙箱内没有路由：忽略
  },
  go() {
    // 沙箱内没有路由：忽略
  }
}

export function useRouter(): RelayRouterShim {
  return router
}

export function useRoute(): Record<string, never> {
  return {}
}
