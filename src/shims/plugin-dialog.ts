/**
 * `@tauri-apps/plugin-dialog` shim
 *
 * 页面用 `open({ multiple:false, directory:false, title })` 选本地二进制文件，
 * 并判断 `typeof selected === 'string'` 才写回表单。
 * 这里转发到宿主 SDK 的 `sc.pickFile({ title })`（需要清单声明 `fs:pick` 权限），
 * 返回字符串路径或 null，保持与 Tauri `open()` 的返回形态兼容。
 */
import sc from '@/api/sdk'

export interface OpenDialogOptions {
  title?: string
  multiple?: boolean
  directory?: boolean
  defaultPath?: string
  filters?: Array<{ name: string; extensions: string[] }>
}

/** 选文件；返回路径字符串（multiple 时返回字符串数组），取消返回 null */
export async function open(
  options?: OpenDialogOptions
): Promise<string | string[] | null> {
  const result = await sc.pickFile({
    title: options?.title,
    multiple: options?.multiple === true
  })
  const path = result?.path ?? null
  if (Array.isArray(path)) return path.length > 0 ? path : null
  return typeof path === 'string' && path.length > 0 ? path : null
}

/** 选目录：宿主 pickFile 目前只支持选文件，这里退化为选文件（近似实现） */
export async function openDirectory(options?: OpenDialogOptions): Promise<string | null> {
  const selected = await open({ ...options, directory: true, multiple: false })
  return Array.isArray(selected) ? (selected[0] ?? null) : selected
}

/** 保存对话框：宿主 SDK 未提供，返回 null（页面未使用） */
export async function save(options?: OpenDialogOptions): Promise<string | null> {
  void options
  return null
}

/** 消息弹窗：宿主 SDK 未提供，页面未使用，保留空实现以便类型对齐 */
export async function message(content: string, options?: { title?: string }): Promise<void> {
  void content
  void options
}
