/**
 * `@tauri-apps/api/event` shim
 *
 * bundle 应用里没有 Tauri IPC，页面只需要 `UnlistenFn` 这个类型。
 * 运行时事件统一走宿主 SDK（见 `src/api/relay.ts` 的 listenRelayProgress）。
 */
export type UnlistenFn = () => void
