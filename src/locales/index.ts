/**
 * 最小 vue-i18n 配置
 *
 * 语言包从 ServerCraft 的 zhCN.json / en.json 中只提取 `relay` / `common` / `nav`
 * 三个顶层节点（见同目录 JSON），页面与基础组件用到的 key 都在其中。
 *
 * 例外：基础组件 ErrorState 内部还调用了 `status.failed` 与 `action.retry`
 * （这两个 key 在 ServerCraft 里位于另外两个顶层节点，体量很小），
 * 这里作为 UI 兜底文案合并进来，避免出现裸 key。
 */
import { createI18n } from 'vue-i18n'
import zhCN from './zhCN.json'
import en from './en.json'

type Locale = 'zhCN' | 'en'

/** 基础组件的兜底文案（不属于 relay/common/nav，但页面会间接用到） */
const uiFallback = {
  zhCN: {
    status: { failed: '失败' },
    action: { retry: '重试' }
  },
  en: {
    status: { failed: 'Failed' },
    action: { retry: 'Retry' }
  }
}

/** 浏览器语言 → 默认语言（宿主的 ready.locale 会覆盖它） */
function detectLocale(): Locale {
  if (typeof navigator === 'undefined') return 'zhCN'
  const language = (navigator.language || '').toLowerCase()
  return language.startsWith('zh') ? 'zhCN' : 'en'
}

export const i18n = createI18n({
  legacy: false,
  locale: detectLocale(),
  fallbackLocale: 'en',
  messages: {
    zhCN: { ...zhCN, ...uiFallback.zhCN },
    en: { ...en, ...uiFallback.en }
  }
})

/** 切换语言（同时同步 <html lang>） */
export function setLocale(locale: Locale): void {
  i18n.global.locale.value = locale
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('lang', locale === 'en' ? 'en' : 'zh-CN')
  }
}

/** 当前语言 */
export function getLocale(): Locale {
  return i18n.global.locale.value as Locale
}
