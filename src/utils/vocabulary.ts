/**
 * 设计系统词表与格式化工具
 *
 * 目标：全产品统一的"状态词、风险词、单位格式"，避免每个页面各写一套。
 * 所有展示格式化走 `Intl`，保证多语言（zhCN/en）下的数字/时间/相对时间正确。
 */

/** 语义色（对应 CSS 变量） */
export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'muted'

/** 状态 → 色调（健康/服务/连接/事件通用） */
export const STATUS_TONE: Record<string, Tone> = {
  // 通用健康
  healthy: 'success',
  degraded: 'warning',
  failed: 'danger',
  unknown: 'muted',
  // 连接
  online: 'success',
  offline: 'muted',
  connecting: 'warning',
  error: 'danger',
  // 服务
  running: 'success',
  stopped: 'muted',
  failed_service: 'danger',
  transitioning: 'warning',
  // 事件
  firing: 'danger',
  resolved: 'success',
  acked: 'warning',
  // Agent/通道
  agent: 'success',
  ssh: 'info',
  protected: 'danger',
  normal: 'muted'
}

/** 状态 → 默认显示文案的 i18n key */
export const STATUS_I18N_KEY: Record<string, string> = {
  healthy: 'status.healthy',
  degraded: 'status.degraded',
  failed: 'status.failed',
  unknown: 'status.unknown',
  online: 'status.online',
  offline: 'status.offline',
  connecting: 'status.connecting',
  error: 'status.error',
  running: 'status.running',
  stopped: 'status.stopped',
  transitioning: 'status.transitioning',
  firing: 'status.firing',
  resolved: 'status.resolved',
  acked: 'status.acked'
}

/** 风险等级 → 色调 */
export const RISK_TONE: Record<string, Tone> = {
  read: 'muted',
  write: 'warning',
  destructive: 'danger',
  irreversible: 'danger'
}

/** 风险等级排序（越大越危险），用于保护性逻辑 */
export const RISK_RANK: Record<string, number> = {
  read: 0,
  write: 1,
  destructive: 2,
  irreversible: 3
}

/** 统一获取状态色调 */
export function toneOfStatus(status: string | null | undefined): Tone {
  if (!status) return 'muted'
  return STATUS_TONE[status] ?? 'muted'
}

/** 统一获取风险色调 */
export function toneOfRisk(risk: string | null | undefined): Tone {
  if (!risk) return 'muted'
  return RISK_TONE[risk] ?? 'muted'
}

/** 是否写类风险 */
export function isWriteRisk(risk: string | null | undefined): boolean {
  return (RISK_RANK[risk ?? ''] ?? 0) >= 1
}

// ==================== 单位格式化 ====================

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']

/**
 * 字节 → 人类可读（1024 进制）
 * @param bytes 字节数
 * @param precision 小数位（默认 1）
 */
export function formatBytes(bytes: number | null | undefined, precision = 1): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '-'
  if (bytes <= 0) return '0 B'
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  const fixed = unit === 0 ? Math.round(value).toString() : value.toFixed(precision)
  return `${fixed} ${BYTE_UNITS[unit]}`
}

/** 字节/秒 → 速率 */
export function formatRate(bytesPerSecond: number | null | undefined): string {
  if (bytesPerSecond === null || bytesPerSecond === undefined) return '-'
  return `${formatBytes(bytesPerSecond)}/s`
}

/** 百分比（0-100） */
export function formatPercent(value: number | null | undefined, precision = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '-'
  return `${value.toFixed(precision)}%`
}

/** 秒 → 人类可读时长（天/小时/分） */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '-'
  const total = Math.max(0, Math.floor(seconds))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${total % 60}s`
  return `${total}s`
}

// ==================== 时间格式化 ====================

/** 当前语言对应的 Intl locale */
export function intlLocale(locale: string | null | undefined): string {
  return locale === 'en' ? 'en-US' : 'zh-CN'
}

/**
 * 相对时间（"3 分钟前" / "in 2 hours"）
 * @param tsMs 目标时间（Unix 毫秒）
 * @param locale 当前语言（zhCN/en）
 * @param now 当前时间（便于测试）
 */
export function formatTimeAgo(
  tsMs: number | null | undefined,
  locale: string | null | undefined,
  now: number = Date.now()
): string {
  if (!tsMs || tsMs <= 0) return '-'
  const diffSeconds = Math.round((tsMs - now) / 1000)
  const abs = Math.abs(diffSeconds)
  const formatter = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: 'auto' })
  if (abs < 60) return formatter.format(diffSeconds, 'second')
  if (abs < 3600) return formatter.format(Math.round(diffSeconds / 60), 'minute')
  if (abs < 86400) return formatter.format(Math.round(diffSeconds / 3600), 'hour')
  if (abs < 86400 * 30) return formatter.format(Math.round(diffSeconds / 86400), 'day')
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(tsMs))
}

/** 绝对时间 */
export function formatDateTime(
  tsMs: number | null | undefined,
  locale: string | null | undefined
): string {
  if (!tsMs || tsMs <= 0) return '-'
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(new Date(tsMs))
}

/** 时间（时:分:秒） */
export function formatTime(
  tsMs: number | null | undefined,
  locale: string | null | undefined
): string {
  if (!tsMs || tsMs <= 0) return '-'
  return new Intl.DateTimeFormat(intlLocale(locale), {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(new Date(tsMs))
}
