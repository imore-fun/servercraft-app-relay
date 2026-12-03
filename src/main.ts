/**
 * 应用入口
 *
 * bundle 由 ServerCraft 宿主加载（宿主先注入 SDK，再执行 dist/app.js），
 * 这里负责创建 Vue app + pinia + vue-i18n + Element Plus，
 * 并在与宿主握手后同步语言 / 主题。
 */
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'

import App from './App.vue'
import sc from './api/sdk'
import { i18n, setLocale } from './locales'
import './styles.css'

const app = createApp(App)

app.use(createPinia())
app.use(i18n)
app.use(ElementPlus)

/**
 * 挂载点。
 *
 * 本地 `index.html` 里有 `<div id="app">`；但宿主加载 bundle 时用的是 srcdoc
 * （只有 `<div id="bundle-error">`，没有 #app），所以这里在缺失时自建一个，
 * 保证 bundle 在任何宿主文档里都能挂载。
 */
function ensureMountPoint(): HTMLElement {
  const existing = document.getElementById('app')
  if (existing) return existing
  const created = document.createElement('div')
  created.id = 'app'
  document.body.appendChild(created)
  return created
}

app.mount(ensureMountPoint())

// 宿主用它做「bundle 是否真的启动」的看门狗（见 pluginBundle.ts）
;(window as unknown as { __SC_APP_BOOTED?: boolean }).__SC_APP_BOOTED = true

/** 应用主题（bundle 有自己的 document，无法读取宿主 DOM，只能靠 ready 信息） */
function applyTheme(theme: unknown): void {
  const next =
    theme === 'light' || theme === 'dark' ? theme : 'dark' // ServerCraft 深色优先
  document.documentElement.setAttribute('data-theme', next)
}

/**
 * 把页面的 navigator.clipboard 转发给宿主 SDK。
 *
 * opaque sandbox iframe 里浏览器 Clipboard API / execCommand 经常被权限策略拦掉，
 * 而宿主提供了 `sc.copyText`（清单需声明 clipboard:write）。这里在可用时接管，
 * 失败则回退浏览器原生实现；页面源码不需要改。
 */
function installClipboardBridge(): void {
  try {
    const clipboard = navigator.clipboard
    if (!clipboard || typeof clipboard.writeText !== 'function') return
    const original = clipboard.writeText.bind(clipboard)
    clipboard.writeText = (text: string) =>
      sc
        .copyText(text)
        .then(() => undefined)
        .catch(() => original(text))
  } catch (error) {
    console.warn('[servercraft-app-relay] 剪贴板桥接不可用，回退浏览器实现:', error)
  }
}

applyTheme(undefined)

sc.ready
  .then((info) => {
    if (info?.locale === 'zhCN' || info?.locale === 'en') setLocale(info.locale)
    applyTheme(info?.theme)
    installClipboardBridge()
  })
  .catch((error) => {
    // 宿主未就绪时仍保持默认深色 + 浏览器语言
    console.warn('[servercraft-app-relay] 等待宿主就绪失败:', error)
    installClipboardBridge()
  })
