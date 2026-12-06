<script setup lang="ts">
/**
 * 出口网络（Relay）运营控制台
 *
 * 页面围绕“控制面服务器”展开：
 * - 概览：控制面 / 节点 / 用户 / 今日流量
 * - 节点：控制面节点列表 + 添加节点向导
 * - 用户：用户 CRUD、启用/禁用、重置密码、设备吊销
 * - 用量与审计：流量统计 + 审计日志
 *
 * 部署动作通过 `relay:progress` 事件展示进度；管理数据全部经 SSH 隧道访问
 * 控制面 `127.0.0.1:8790`（admin token 由后端加密保存，前端不接触）。
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { UnlistenFn } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import { CopyDocument, Download, Plus, QuestionFilled, RefreshRight, Upload } from '@element-plus/icons-vue'
import * as relayApi from '@/api/relay'
import sc from '@/api/sdk'
import { useRelayStore, useServerStore } from '@/stores'
import type {
  RelayCreateUserRequest,
  RelayDevice,
  RelayInstallReport,
  RelayNode,
  RelayProgressEvent,
  RelayUpdateUserRequest,
  RelayUser
} from '@/types/relay'
import { formatBytes, formatDateTime } from '@/utils/vocabulary'
import PageHeader from '@/components/base/PageHeader.vue'
import StatCard from '@/components/base/StatCard.vue'
import StatusPill from '@/components/base/StatusPill.vue'
import EmptyState from '@/components/base/EmptyState.vue'
import ErrorState from '@/components/base/ErrorState.vue'
import LoadingState from '@/components/base/LoadingState.vue'

type TabName = 'overview' | 'nodes' | 'users' | 'usage'
type StatTone = 'success' | 'warning' | 'danger' | 'info' | 'muted'

const GB = 1024 * 1024 * 1024

const { t, locale } = useI18n()
const router = useRouter()
const serverStore = useServerStore()
const relay = useRelayStore()

const tauriMissing = !relayApi.isTauriRuntime()
const errorMessage = relayApi.errorMessage
const updatingApp = ref(false)
const APP_UPDATE_MANIFEST =
  'https://cdn.jsdelivr.net/gh/imore-fun/servercraft-app-relay@main/app.json'

const activeTab = ref<TabName>('overview')
const controlServerId = ref('')
const servers = computed(() => serverStore.servers)
const probe = computed(() => relay.probe)
const bundle = computed(() => relay.bundle)
const loading = computed(() => relay.loading)
const adminError = computed(() => relay.adminError)
const overview = computed(() => relay.overview)
const nodes = computed(() => relay.nodes)
const users = computed(() => relay.users)
const audit = computed(() => relay.audit)
const usage = computed(() => relay.usage)

const publicUrl = computed(() => probe.value?.control?.publicUrl ?? '')

// ==================== 状态展示 ====================

const controlTone = computed<StatTone>(() => {
  if (!probe.value?.installed) return 'muted'
  if (probe.value.role === 'node') return 'warning'
  return probe.value.adminOk ? 'success' : 'danger'
})

const controlLabel = computed(() => {
  if (!probe.value) return t('relay.status.unknown')
  if (!probe.value.installed) return t('relay.status.notInstalled')
  if (probe.value.role === 'node') return t('relay.status.node')
  return probe.value.adminOk ? t('relay.status.online') : t('relay.status.unreachable')
})

const controlPillStatus = computed(() => {
  if (controlTone.value === 'success') return 'healthy'
  if (controlTone.value === 'danger') return 'failed'
  if (controlTone.value === 'warning') return 'degraded'
  return 'unknown'
})

const isNodeOnline = (node: RelayNode): boolean => node.online || node.status === 'online'

const formatTs = (seconds: number): string =>
  seconds > 0 ? formatDateTime(seconds * 1000, locale.value) : '-'

const quotaText = (bytes: number): string =>
  bytes > 0 ? formatBytes(bytes) : t('relay.users.unlimited')

const expiryText = (seconds: number): string =>
  seconds > 0 ? formatTs(seconds) : t('relay.users.neverExpires')

const detailText = (detail: unknown): string => {
  if (detail === null || detail === undefined || detail === '') return '-'
  if (typeof detail === 'string') return detail
  try {
    return JSON.stringify(detail)
  } catch {
    return String(detail)
  }
}

const STAGE_KEYS: Record<string, string> = {
  environment: 'relay.stage.environment',
  upload: 'relay.stage.upload',
  config: 'relay.stage.config',
  systemd: 'relay.stage.systemd',
  health: 'relay.stage.health',
  error: 'relay.stage.error'
}

const stageLabel = (stage: string): string => {
  const key = STAGE_KEYS[stage]
  return key ? t(key) : stage
}

const copyToClipboard = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 某些 WebView 不支持 Clipboard API，退回 execCommand
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const ok = document.execCommand('copy')
      textarea.remove()
      return ok
    } catch {
      return false
    }
  }
}

const downloadText = (filename: string, content: string) => {
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

// ==================== 加载 ====================

const refreshAll = async () => {
  if (!controlServerId.value) return
  await relay.refresh(controlServerId.value)
}

watch(controlServerId, (id, previous) => {
  if (id && id !== previous) void relay.refresh(id)
})

onMounted(async () => {
  if (tauriMissing) return
  void relay.loadBundle()
  try {
    await serverStore.init()
  } catch (error) {
    ElMessage.error(errorMessage(error))
  }
  const initial = serverStore.currentServer?.id ?? servers.value[0]?.id ?? ''
  if (initial) controlServerId.value = initial
})

const goServers = () => {
  void router.push('/servers')
}

// ==================== 用户 ====================

const userQuery = ref('')
const userDialogVisible = ref(false)
const editingUser = ref<RelayUser | null>(null)
const userSaving = ref(false)
const userForm = reactive({
  username: '',
  password: '',
  quotaGb: 0,
  maxDevices: 3,
  expiresAtMs: '',
  role: 'user'
})

const isEditingUser = computed(() => editingUser.value !== null)

const openUserDialog = (user?: RelayUser) => {
  editingUser.value = user ?? null
  userForm.username = user?.username ?? ''
  userForm.password = ''
  userForm.quotaGb = user ? Math.round((user.quotaBytes / GB) * 100) / 100 : 0
  userForm.maxDevices = user?.maxDevices ?? 3
  userForm.expiresAtMs = user && user.expiresAt > 0 ? String(user.expiresAt * 1000) : ''
  userForm.role = user?.role ?? 'user'
  userDialogVisible.value = true
}

const saveUser = async () => {
  const username = userForm.username.trim()
  if (!isEditingUser.value && !/^[A-Za-z0-9_.-]{3,32}$/.test(username)) {
    ElMessage.warning(t('relay.users.usernameInvalid'))
    return
  }
  if (!isEditingUser.value && userForm.password.length < 8) {
    ElMessage.warning(t('relay.users.passwordRequired'))
    return
  }
  if (isEditingUser.value && userForm.password && userForm.password.length < 8) {
    ElMessage.warning(t('relay.users.passwordRequired'))
    return
  }
  if (userForm.maxDevices < 1 || userForm.maxDevices > 100) {
    ElMessage.warning(t('relay.users.maxDevicesInvalid'))
    return
  }
  const quotaGb = Number(userForm.quotaGb) || 0
  const maxDevices = Number(userForm.maxDevices) || 3
  const quotaBytes = Math.round(quotaGb * GB)
  const expiresAt = userForm.expiresAtMs
    ? Math.floor(Number(userForm.expiresAtMs) / 1000)
    : 0
  userSaving.value = true
  try {
    if (editingUser.value) {
      const patch: RelayUpdateUserRequest = {
        quotaBytes,
        expiresAt,
        maxDevices
      }
      if (userForm.password) patch.password = userForm.password
      await relay.updateUser(editingUser.value.id, patch)
      ElMessage.success(t('relay.users.updated'))
    } else {
      const request: RelayCreateUserRequest = {
        username,
        password: userForm.password,
        quotaBytes,
        expiresAt,
        maxDevices,
        role: userForm.role
      }
      await relay.createUser(request)
      ElMessage.success(t('relay.users.created'))
    }
    userDialogVisible.value = false
  } catch (error) {
    ElMessage.error(errorMessage(error))
  } finally {
    userSaving.value = false
  }
}

const searchUsers = async () => {
  try {
    await relay.loadUsers(userQuery.value)
  } catch (error) {
    ElMessage.error(errorMessage(error))
  }
}

const toggleUserStatus = async (user: RelayUser) => {
  const enabling = user.status !== 'active'
  try {
    await ElMessageBox.confirm(
      enabling
        ? t('relay.users.enableMessage', { username: user.username })
        : t('relay.users.disableMessage'),
      enabling ? t('relay.users.enableTitle') : t('relay.users.disableTitle'),
      {
        type: 'warning',
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel')
      }
    )
    await relay.updateUser(user.id, { status: enabling ? 'active' : 'disabled' })
    ElMessage.success(t('relay.users.statusChanged'))
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    ElMessage.error(errorMessage(error))
  }
}

const resetUserPassword = async (user: RelayUser) => {
  try {
    const result = await ElMessageBox.prompt(
      t('relay.users.resetPrompt'),
      t('relay.users.resetTitle'),
      {
        inputType: 'password',
        inputPattern: /.{8,}/,
        inputErrorMessage: t('relay.users.passwordRequired'),
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel')
      }
    )
    await relay.updateUser(user.id, { password: String(result.value ?? '') })
    ElMessage.success(t('relay.users.resetDone'))
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    ElMessage.error(errorMessage(error))
  }
}

const deleteUserAccount = async (user: RelayUser) => {
  try {
    await ElMessageBox.confirm(
      t('relay.users.deleteMessage', { username: user.username }),
      t('relay.users.deleteTitle'),
      {
        type: 'warning',
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.cancel')
      }
    )
    await relay.deleteUser(user.id)
    ElMessage.success(t('relay.users.deleted'))
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    ElMessage.error(errorMessage(error))
  }
}

// ==================== 设备 ====================

const deviceDialogVisible = ref(false)
const deviceUser = ref<RelayUser | null>(null)
const devices = computed(() => relay.devices)
const devicesLoading = computed(() => relay.devicesLoading)

const openDevices = async (user: RelayUser) => {
  deviceUser.value = user
  deviceDialogVisible.value = true
  try {
    await relay.loadDevices(user.id)
  } catch (error) {
    ElMessage.error(errorMessage(error))
  }
}

const revokeDevice = async (device: RelayDevice) => {
  try {
    await ElMessageBox.confirm(
      t('relay.users.revokeMessage'),
      t('relay.users.revokeTitle'),
      {
        type: 'warning',
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel')
      }
    )
    await relay.revokeDevice(device.id)
    ElMessage.success(t('relay.users.revoked'))
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    ElMessage.error(errorMessage(error))
  }
}

// ==================== 节点 ====================

const removeNode = async (node: RelayNode) => {
  try {
    await ElMessageBox.confirm(
      t('relay.nodes.deleteMessage', { name: node.name }),
      t('relay.nodes.deleteTitle'),
      {
        type: 'warning',
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.cancel')
      }
    )
    await relay.deleteNode(node.id)
    ElMessage.success(t('relay.nodes.deleted'))
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    ElMessage.error(errorMessage(error))
  }
}

const tokenDialogVisible = ref(false)
const tokenValue = ref('')
const tokenTitle = ref('')

const rotateNode = async (node: RelayNode) => {
  try {
    await ElMessageBox.confirm(
      t('relay.nodes.rotateMessage'),
      t('relay.nodes.rotateTitle'),
      {
        type: 'warning',
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel')
      }
    )
    const token = await relay.rotateNodeToken(node.id)
    tokenTitle.value = t('relay.nodes.tokenTitle')
    tokenValue.value = token
    tokenDialogVisible.value = true
    ElMessage.success(t('relay.nodes.rotated'))
    await relay.loadAdmin()
  } catch (error) {
    if (error === 'cancel' || error === 'close') return
    ElMessage.error(errorMessage(error))
  }
}

const copyToken = async () => {
  if (await copyToClipboard(tokenValue.value)) {
    ElMessage.success(t('relay.actions.copied'))
  } else {
    ElMessage.error(t('relay.actions.copyFailed'))
  }
}

// ==================== 用量 / 审计 ====================

const usageDays = ref(7)
const usageDayLabel = (days: number): string => t('relay.usage.daysOption', { days })

const changeUsageDays = async () => {
  try {
    await relay.loadUsage(usageDays.value)
  } catch (error) {
    ElMessage.error(errorMessage(error))
  }
}

const refreshAudit = async () => {
  try {
    await relay.loadAudit(100)
  } catch (error) {
    ElMessage.error(errorMessage(error))
  }
}

// ==================== 导出客户端配置 ====================

const profileVisible = ref(false)
const profileLoading = ref(false)
const profileError = ref('')
const profileContent = ref('')

const openProfile = async () => {
  profileVisible.value = true
  profileLoading.value = true
  profileError.value = ''
  profileContent.value = ''
  try {
    profileContent.value = await relayApi.exportClientProfile(controlServerId.value)
  } catch (error) {
    profileError.value = errorMessage(error)
  } finally {
    profileLoading.value = false
  }
}

const copyProfile = async () => {
  if (await copyToClipboard(profileContent.value)) {
    ElMessage.success(t('relay.actions.copied'))
  } else {
    ElMessage.error(t('relay.actions.copyFailed'))
  }
}

const downloadProfile = () => {
  downloadText('build-profile.json', profileContent.value)
}

// ==================== 部署控制面向导 ====================

const controlVisible = ref(false)
const controlStep = ref(0)
const controlInstalling = ref(false)
const controlForm = reactive({
  serverId: '',
  publicNames: '',
  publicUrl: '',
  binaryPath: ''
})
const controlReport = ref<RelayInstallReport | null>(null)
const controlLog = ref<RelayProgressEvent[]>([])
const controlError = ref('')
let controlUnlisten: UnlistenFn | null = null

const controlDisplayLog = computed<RelayProgressEvent[]>(() =>
  controlLog.value.length > 0 ? controlLog.value : controlReport.value?.steps ?? []
)

const controlPublicNames = computed<string[]>(() =>
  controlForm.publicNames
    .split(/[,，\s]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
)

const onControlServerChange = () => {
  const server = servers.value.find((item) => item.id === controlForm.serverId)
  if (server) controlForm.publicNames = server.host
}

const openControlWizard = () => {
  void relay.loadBundle()
  controlStep.value = 0
  controlReport.value = null
  controlLog.value = []
  controlError.value = ''
  controlForm.serverId = controlServerId.value || servers.value[0]?.id || ''
  const server = servers.value.find((item) => item.id === controlForm.serverId)
  controlForm.publicNames = server?.host ?? ''
  controlForm.binaryPath = ''
  controlForm.publicUrl = ''
  controlVisible.value = true
}

const chooseControlBinary = async () => {
  try {
    const selected = await open({
      multiple: false,
      directory: false,
      title: t('relay.wizard.control.binaryPick')
    })
    if (typeof selected === 'string') controlForm.binaryPath = selected
  } catch (error) {
    ElMessage.warning(errorMessage(error))
  }
}

const startControlInstall = async () => {
  if (!controlForm.serverId) {
    ElMessage.warning(t('relay.wizard.fieldRequired'))
    return
  }
  if (controlPublicNames.value.length === 0) {
    ElMessage.warning(t('relay.wizard.fieldRequired'))
    return
  }
  controlStep.value = 1
  controlInstalling.value = true
  controlError.value = ''
  controlReport.value = null
  controlLog.value = []
  try {
    controlUnlisten = await relayApi
      .listenRelayProgress((event) => {
        if (event.job === 'control') controlLog.value.push(event)
      })
      .catch(() => null)
  } catch {
    controlUnlisten = null
  }
  try {
    const report = await relayApi.installControl(controlForm.serverId, {
      publicNames: controlPublicNames.value,
      publicUrl: controlForm.publicUrl.trim() || null,
      binaryPath: controlForm.binaryPath.trim() || null
    })
    controlReport.value = report
    if (report.ok) {
      if (controlServerId.value === controlForm.serverId) {
        await relay.refresh(controlForm.serverId)
      } else {
        controlServerId.value = controlForm.serverId
      }
    }
  } catch (error) {
    controlError.value = errorMessage(error)
  } finally {
    controlInstalling.value = false
    controlUnlisten?.()
    controlUnlisten = null
  }
}

// ==================== 添加节点向导 ====================

const nodeVisible = ref(false)
const nodeStep = ref(0)
const nodeInstalling = ref(false)
const nodeForm = reactive({
  serverId: '',
  controlServerId: '',
  name: '',
  address: '',
  region: '',
  weight: 1,
  portMin: 20000,
  portMax: 30000,
  enableBbr: false,
  binaryPath: '',
  pluginEnabled: false,
  plugin: 'relay-ws-plugin',
  pluginOpts: '',
  pluginBinaryPath: ''
})
const nodeReport = ref<RelayInstallReport | null>(null)
const nodeLog = ref<RelayProgressEvent[]>([])
const nodeError = ref('')
let nodeUnlisten: UnlistenFn | null = null

const nodeDisplayLog = computed<RelayProgressEvent[]>(() =>
  nodeLog.value.length > 0 ? nodeLog.value : nodeReport.value?.steps ?? []
)

const nodeServerCandidates = computed(() => servers.value)
const nodeServer = computed(
  () => servers.value.find((item) => item.id === nodeForm.serverId) ?? null
)

const defaultPluginOpts = (host: string) =>
  `host=${host.trim() || 'relay.example.com'};path=/ws;insecure`

const prefillNodeServer = () => {
  const server = nodeServer.value
  if (!server) return
  nodeForm.name = server.name
  nodeForm.address = server.host
  if (!nodeForm.pluginOpts.trim() || nodeForm.pluginOpts.includes('relay.local')) {
    nodeForm.pluginOpts = defaultPluginOpts(server.host)
  }
}

const onPluginToggle = (enabled: boolean) => {
  if (!enabled) return
  if (!nodeForm.pluginOpts.trim()) {
    nodeForm.pluginOpts = defaultPluginOpts(nodeForm.address || nodeServer.value?.host || '')
  }
}

const openNodeWizard = () => {
  void relay.loadBundle()
  nodeStep.value = 0
  nodeReport.value = null
  nodeLog.value = []
  nodeError.value = ''
  nodeForm.controlServerId = controlServerId.value || servers.value[0]?.id || ''
  const candidate =
    servers.value.find((item) => item.id !== nodeForm.controlServerId) ?? servers.value[0] ?? null
  nodeForm.serverId = candidate?.id ?? ''
  nodeForm.region = ''
  nodeForm.weight = 1
  nodeForm.portMin = 20000
  nodeForm.portMax = 30000
  nodeForm.enableBbr = false
  nodeForm.binaryPath = ''
  nodeForm.pluginEnabled = false
  nodeForm.plugin = 'relay-ws-plugin'
  nodeForm.pluginBinaryPath = ''
  nodeForm.pluginOpts = ''
  prefillNodeServer()
  nodeVisible.value = true
}

const chooseNodeBinary = async () => {
  try {
    const selected = await open({
      multiple: false,
      directory: false,
      title: t('relay.wizard.node.binaryPick')
    })
    if (typeof selected === 'string') nodeForm.binaryPath = selected
  } catch (error) {
    ElMessage.warning(errorMessage(error))
  }
}

const chooseNodePluginBinary = async () => {
  try {
    const selected = await open({
      multiple: false,
      directory: false,
      title: t('relay.wizard.node.pluginBinaryPick')
    })
    if (typeof selected === 'string') nodeForm.pluginBinaryPath = selected
  } catch (error) {
    ElMessage.warning(errorMessage(error))
  }
}

const startNodeInstall = async () => {
  if (!nodeForm.serverId || !nodeForm.controlServerId) {
    ElMessage.warning(t('relay.wizard.fieldRequired'))
    return
  }
  if (!nodeForm.name.trim() || !nodeForm.address.trim()) {
    ElMessage.warning(t('relay.wizard.fieldRequired'))
    return
  }
  if (
    !nodeForm.portMin ||
    !nodeForm.portMax ||
    nodeForm.portMin < 1024 ||
    nodeForm.portMax <= nodeForm.portMin
  ) {
    ElMessage.warning(t('relay.wizard.portRangeInvalid'))
    return
  }
  if (
    nodeForm.pluginEnabled &&
    nodeForm.plugin === 'v2ray-plugin' &&
    !nodeForm.pluginBinaryPath.trim()
  ) {
    ElMessage.warning(t('relay.wizard.node.pluginBinaryRequired'))
    return
  }
  nodeStep.value = 1
  nodeInstalling.value = true
  nodeError.value = ''
  nodeReport.value = null
  nodeLog.value = []
  try {
    nodeUnlisten = await relayApi
      .listenRelayProgress((event) => {
        if (event.job === 'node') nodeLog.value.push(event)
      })
      .catch(() => null)
  } catch {
    nodeUnlisten = null
  }
  try {
    const report = await relayApi.installNode(nodeForm.serverId, {
      controlServerId: nodeForm.controlServerId,
      name: nodeForm.name.trim(),
      address: nodeForm.address.trim(),
      region: nodeForm.region.trim(),
      weight: nodeForm.weight || 1,
      portMin: nodeForm.portMin,
      portMax: nodeForm.portMax,
      enableBbr: nodeForm.enableBbr,
      binaryPath: nodeForm.binaryPath.trim() || null,
      plugin: nodeForm.pluginEnabled ? nodeForm.plugin : null,
      pluginOpts: nodeForm.pluginEnabled ? nodeForm.pluginOpts.trim() || null : null,
      pluginBinaryPath: nodeForm.pluginEnabled ? nodeForm.pluginBinaryPath.trim() || null : null
    })
    nodeReport.value = report
    if (report.ok) {
      if (controlServerId.value === nodeForm.controlServerId) {
        await relay.refresh(nodeForm.controlServerId)
      } else {
        controlServerId.value = nodeForm.controlServerId
      }
    }
  } catch (error) {
    nodeError.value = errorMessage(error)
  } finally {
    nodeInstalling.value = false
    nodeUnlisten?.()
    nodeUnlisten = null
  }
}

const checkAndUpdateApp = async () => {
  if (updatingApp.value) return
  updatingApp.value = true
  try {
    const url = `${APP_UPDATE_MANIFEST}?t=${Date.now()}`
    const result = (await sc.request(
      'apps.update',
      { manifestUrl: url },
      { timeoutMs: 30_000 }
    )) as { updated?: boolean; currentVersion?: string; latestVersion?: string }
    if (result?.updated) {
      ElMessage.success(t('relay.update.updated', { version: result.latestVersion ?? '' }))
    } else {
      ElMessage.info(
        t('relay.update.latest', { version: result?.currentVersion ?? '' })
      )
    }
  } catch (error) {
    ElMessage.warning(t('relay.update.failed', { error: errorMessage(error) }))
  } finally {
    updatingApp.value = false
  }
}

onBeforeUnmount(() => {
  controlUnlisten?.()
  nodeUnlisten?.()
})
</script>

<template>
  <div class="relay-page">
    <PageHeader :title="t('relay.title')" :description="t('relay.description')">
      <template #actions>
        <el-button
          :icon="RefreshRight"
          :loading="updatingApp"
          @click="checkAndUpdateApp"
        >
          {{ t('relay.update.button') }}
        </el-button>
        <el-select
          v-model="controlServerId"
          class="server-select"
          filterable
          :placeholder="t('relay.server.select')"
          :disabled="!servers.length"
        >
          <el-option
            v-for="server in servers"
            :key="server.id"
            :label="`${server.name} · ${server.host}`"
            :value="server.id"
          />
        </el-select>
        <el-button
          :icon="RefreshRight"
          :loading="loading"
          :disabled="!controlServerId"
          @click="refreshAll"
        >
          {{ t('common.refresh') }}
        </el-button>
        <el-button
          :icon="Download"
          :disabled="!relay.adminReady"
          @click="openProfile"
        >
          {{ t('relay.actions.exportProfile') }}
        </el-button>
        <el-button
          :icon="Plus"
          :disabled="!servers.length || !relay.hasControl"
          @click="openNodeWizard"
        >
          {{ t('relay.actions.addNode') }}
        </el-button>
        <el-button
          type="primary"
          :icon="Upload"
          :disabled="!servers.length"
          @click="openControlWizard"
        >
          {{ t('relay.actions.deployControl') }}
        </el-button>
      </template>
    </PageHeader>

    <EmptyState
      v-if="tauriMissing"
      :title="t('relay.desktopOnly.title')"
      :description="t('relay.desktopOnly.description')"
      icon="alert"
    />
    <EmptyState
      v-else-if="!servers.length"
      :title="t('relay.empty.noServer')"
      :description="t('relay.empty.noServerHint')"
      :action-label="t('relay.empty.goServers')"
      icon="server"
      @action="goServers"
    />
    <LoadingState v-else-if="!probe && loading" :text="t('relay.loading')" />
    <ErrorState
      v-else-if="!probe && adminError"
      :title="t('relay.errors.probe')"
      :message="adminError"
      :hint="t('relay.errors.probeHint')"
      @retry="refreshAll"
    />
    <template v-else>
      <div class="status-strip">
        <StatusPill :status="controlPillStatus" :label="controlLabel" />
        <span v-if="probe?.version" class="status-meta">
          {{ t('relay.overview.version') }}: {{ probe.version }}
        </span>
        <span v-if="publicUrl" class="status-meta mono">{{ publicUrl }}</span>
        <span v-if="probe?.error" class="status-error">{{ probe.error }}</span>
        <span v-if="adminError" class="status-error">{{ adminError }}</span>
      </div>

      <el-alert
        v-if="probe && !probe.installed"
        :title="t('relay.overview.notDeployed')"
        :description="t('relay.overview.notDeployedHint')"
        type="info"
        :closable="false"
        show-icon
      />
      <el-alert
        v-else-if="probe?.role === 'node'"
        :title="t('relay.overview.nodeOnlyTitle')"
        :description="t('relay.overview.nodeOnlyHint')"
        type="warning"
        :closable="false"
        show-icon
      />

      <el-tabs v-model="activeTab" class="relay-tabs">
        <!-- 概览 -->
        <el-tab-pane :label="t('relay.tabs.overview')" name="overview">
          <div class="stat-grid">
            <StatCard
              :label="t('relay.overview.controlStatus')"
              :value="controlLabel"
              :tone="controlTone"
              :hint="probe?.version ? `v${probe.version}` : t('relay.overview.controlHint')"
            />
            <StatCard
              :label="t('relay.overview.nodesOnline')"
              :value="`${relay.onlineNodes}/${nodes.length}`"
              tone="info"
              :hint="t('relay.overview.nodesHint')"
            />
            <StatCard
              :label="t('relay.overview.users')"
              :value="overview?.users ?? users.length"
              tone="success"
              :hint="t('relay.overview.devices', { count: overview?.devices ?? 0 })"
            />
            <StatCard
              :label="t('relay.overview.todayTraffic')"
              :value="formatBytes(overview?.todayBytes ?? 0)"
              tone="warning"
              :hint="t('relay.overview.todayHint')"
            />
          </div>

          <div v-if="!probe?.installed" class="panel">
            <EmptyState
              :title="t('relay.overview.notDeployed')"
              :description="t('relay.overview.notDeployedHint')"
              :action-label="t('relay.actions.deployControl')"
              icon="alert"
              @action="openControlWizard"
            />
          </div>
          <div v-else class="info-grid">
            <div class="info-card">
              <div class="info-label">{{ t('relay.overview.publicUrl') }}</div>
              <div class="info-value mono">{{ publicUrl || '-' }}</div>
            </div>
            <div class="info-card">
              <div class="info-label">{{ t('relay.overview.version') }}</div>
              <div class="info-value">{{ probe?.version || '-' }}</div>
            </div>
            <div class="info-card">
              <div class="info-label">{{ t('relay.overview.adminApi') }}</div>
              <div class="info-value">
                {{ relay.adminReady ? t('relay.status.available') : t('relay.status.unreachable') }}
              </div>
            </div>
            <div class="info-card">
              <div class="info-label">{{ t('relay.overview.devices') }}</div>
              <div class="info-value">{{ overview?.devices ?? 0 }}</div>
            </div>
          </div>

          <div v-if="adminError && probe?.installed && probe?.role !== 'node'" class="panel">
            <ErrorState
              :title="t('relay.overview.adminError')"
              :message="adminError"
              :hint="t('relay.overview.adminErrorHint')"
              @retry="refreshAll"
            />
          </div>
        </el-tab-pane>

        <!-- 节点 -->
        <el-tab-pane :label="t('relay.tabs.nodes')" name="nodes">
          <el-alert
            v-if="!relay.hasControl"
            :title="t('relay.overview.notDeployed')"
            :description="t('relay.overview.notDeployedHint')"
            type="info"
            :closable="false"
            show-icon
          />
          <div class="tab-toolbar">
            <span class="tab-hint">{{ t('relay.nodes.hint') }}</span>
            <el-button
              size="small"
              :icon="Plus"
              :disabled="!servers.length || !relay.hasControl"
              @click="openNodeWizard"
            >
              {{ t('relay.actions.addNode') }}
            </el-button>
          </div>
          <EmptyState
            v-if="!nodes.length"
            :title="t('relay.nodes.empty')"
            :description="t('relay.nodes.emptyHint')"
            :action-label="relay.hasControl ? t('relay.actions.addNode') : ''"
            icon="server"
            @action="openNodeWizard"
          />
          <el-table v-else :data="nodes" size="small">
            <el-table-column prop="name" :label="t('relay.nodes.columns.name')" min-width="130" />
            <el-table-column prop="address" :label="t('relay.nodes.columns.address')" min-width="140" />
            <el-table-column :label="t('relay.nodes.columns.ports')" width="120">
              <template #default="{ row }">{{ row.portMin }}-{{ row.portMax }}</template>
            </el-table-column>
            <el-table-column prop="region" :label="t('relay.nodes.columns.region')" width="100">
              <template #default="{ row }">{{ row.region || '-' }}</template>
            </el-table-column>
            <el-table-column :label="t('relay.nodes.columns.status')" width="100">
              <template #default="{ row }">
                <StatusPill
                  :status="isNodeOnline(row) ? 'healthy' : 'failed'"
                  :label="isNodeOnline(row) ? t('relay.status.online') : t('relay.status.offline')"
                />
              </template>
            </el-table-column>
            <el-table-column prop="portUsed" :label="t('relay.nodes.columns.portUsed')" width="100" />
            <el-table-column prop="version" :label="t('relay.nodes.columns.version')" width="100">
              <template #default="{ row }">{{ row.version || '-' }}</template>
            </el-table-column>
            <el-table-column :label="t('relay.nodes.columns.lastSeen')" width="160">
              <template #default="{ row }">{{ formatTs(row.lastSeenAt) }}</template>
            </el-table-column>
            <el-table-column :label="t('relay.nodes.columns.actions')" width="160" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="rotateNode(row)">
                  {{ t('relay.actions.rotateToken') }}
                </el-button>
                <el-button link type="danger" size="small" @click="removeNode(row)">
                  {{ t('common.delete') }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <!-- 用户 -->
        <el-tab-pane :label="t('relay.tabs.users')" name="users">
          <div class="tab-toolbar">
            <div class="search-row">
              <el-input
                v-model="userQuery"
                class="search-input"
                clearable
                :disabled="!relay.adminReady"
                :placeholder="t('relay.users.searchPlaceholder')"
                @keyup.enter="searchUsers"
                @clear="searchUsers"
              />
              <el-button size="small" :disabled="!relay.adminReady" @click="searchUsers">
                {{ t('common.search') }}
              </el-button>
            </div>
            <el-button
              type="primary"
              size="small"
              :icon="Plus"
              :disabled="!relay.adminReady"
              @click="openUserDialog()"
            >
              {{ t('relay.users.new') }}
            </el-button>
          </div>
          <EmptyState
            v-if="!users.length"
            :title="t('relay.users.empty')"
            :description="t('relay.users.emptyHint')"
            :action-label="relay.adminReady ? t('relay.users.new') : ''"
            icon="server"
            @action="openUserDialog()"
          />
          <el-table v-else :data="users" size="small">
            <el-table-column prop="username" :label="t('relay.users.columns.username')" min-width="130" />
            <el-table-column :label="t('relay.users.columns.role')" width="90">
              <template #default="{ row }">
                {{
                  row.role === 'admin'
                    ? t('relay.users.form.roleAdmin')
                    : t('relay.users.form.roleUser')
                }}
              </template>
            </el-table-column>
            <el-table-column :label="t('relay.users.columns.status')" width="100">
              <template #default="{ row }">
                <StatusPill
                  :status="row.status === 'active' ? 'healthy' : 'failed'"
                  :label="
                    row.status === 'active'
                      ? t('relay.users.form.active')
                      : t('relay.users.form.disabled')
                  "
                />
              </template>
            </el-table-column>
            <el-table-column :label="t('relay.users.columns.quota')" width="110">
              <template #default="{ row }">{{ quotaText(row.quotaBytes) }}</template>
            </el-table-column>
            <el-table-column :label="t('relay.users.columns.used')" width="110">
              <template #default="{ row }">{{ formatBytes(row.usedBytes) }}</template>
            </el-table-column>
            <el-table-column prop="deviceCount" :label="t('relay.users.columns.devices')" width="90" />
            <el-table-column :label="t('relay.users.columns.expiresAt')" width="160">
              <template #default="{ row }">{{ expiryText(row.expiresAt) }}</template>
            </el-table-column>
            <el-table-column :label="t('relay.users.columns.actions')" width="330" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" size="small" @click="openUserDialog(row)">
                  {{ t('common.edit') }}
                </el-button>
                <el-button link type="primary" size="small" @click="openDevices(row)">
                  {{ t('relay.actions.devices') }}
                </el-button>
                <el-button link type="primary" size="small" @click="toggleUserStatus(row)">
                  {{
                    row.status === 'active'
                      ? t('relay.actions.disable')
                      : t('relay.actions.enable')
                  }}
                </el-button>
                <el-button link type="warning" size="small" @click="resetUserPassword(row)">
                  {{ t('relay.actions.resetPassword') }}
                </el-button>
                <el-button link type="danger" size="small" @click="deleteUserAccount(row)">
                  {{ t('common.delete') }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <!-- 用量与审计 -->
        <el-tab-pane :label="t('relay.tabs.usage')" name="usage">
          <div class="tab-toolbar">
            <span class="section-title">{{ t('relay.usage.title') }}</span>
            <el-select v-model="usageDays" size="small" class="days-select" @change="changeUsageDays">
              <el-option :label="usageDayLabel(7)" :value="7" />
              <el-option :label="usageDayLabel(14)" :value="14" />
              <el-option :label="usageDayLabel(30)" :value="30" />
            </el-select>
          </div>
          <el-table
            :data="usage?.days ?? []"
            size="small"
            :empty-text="t('common.emptyData')"
          >
            <el-table-column prop="day" :label="t('relay.usage.columns.day')" min-width="140" />
            <el-table-column :label="t('relay.usage.columns.bytes')" width="140">
              <template #default="{ row }">{{ formatBytes(row.bytes) }}</template>
            </el-table-column>
          </el-table>

          <div class="tab-toolbar">
            <span class="section-title">{{ t('relay.usage.topUsers') }}</span>
          </div>
          <el-table
            :data="usage?.topUsers ?? []"
            size="small"
            :empty-text="t('common.emptyData')"
          >
            <el-table-column prop="username" :label="t('relay.usage.columns.username')" min-width="140" />
            <el-table-column prop="userId" :label="t('relay.usage.columns.userId')" min-width="160" />
            <el-table-column :label="t('relay.usage.columns.bytes')" width="140">
              <template #default="{ row }">{{ formatBytes(row.bytes) }}</template>
            </el-table-column>
          </el-table>

          <div class="tab-toolbar">
            <span class="section-title">{{ t('relay.audit.title') }}</span>
            <el-button size="small" :icon="RefreshRight" @click="refreshAudit">
              {{ t('common.refresh') }}
            </el-button>
          </div>
          <el-table
            :data="audit"
            size="small"
            :empty-text="t('relay.audit.empty')"
          >
            <el-table-column :label="t('relay.audit.columns.at')" width="170">
              <template #default="{ row }">{{ formatTs(row.at) }}</template>
            </el-table-column>
            <el-table-column :label="t('relay.audit.columns.actor')" min-width="140">
              <template #default="{ row }">{{ row.actorId || row.actorKind || '-' }}</template>
            </el-table-column>
            <el-table-column prop="action" :label="t('relay.audit.columns.action')" min-width="140" />
            <el-table-column prop="target" :label="t('relay.audit.columns.target')" min-width="140" />
            <el-table-column :label="t('relay.audit.columns.detail')" min-width="200">
              <template #default="{ row }">{{ detailText(row.detail) }}</template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </template>

    <!-- 新建 / 编辑用户 -->
    <el-dialog
      v-model="userDialogVisible"
      :title="isEditingUser ? t('relay.users.form.editTitle') : t('relay.users.form.createTitle')"
      width="520px"
      :close-on-click-modal="false"
    >
      <el-form label-position="top">
        <el-form-item :label="t('relay.users.form.username')">
          <el-input v-model="userForm.username" :disabled="isEditingUser" />
        </el-form-item>
        <el-form-item :label="t('relay.users.form.password')">
          <el-input
            v-model="userForm.password"
            type="password"
            show-password
            :placeholder="t('relay.users.form.passwordHint')"
          />
        </el-form-item>
        <el-form-item :label="t('relay.users.form.quota')">
          <el-input-number v-model="userForm.quotaGb" class="w-full" :min="0" :precision="2" />
        </el-form-item>
        <el-form-item :label="t('relay.users.form.maxDevices')">
          <el-input-number v-model="userForm.maxDevices" :min="1" :max="100" />
        </el-form-item>
        <el-form-item :label="t('relay.users.form.expiresAt')">
          <el-date-picker
            v-model="userForm.expiresAtMs"
            type="datetime"
            value-format="x"
            class="w-full"
            :placeholder="t('relay.users.neverExpires')"
          />
        </el-form-item>
        <el-form-item v-if="!isEditingUser" :label="t('relay.users.form.role')">
          <el-select v-model="userForm.role">
            <el-option :label="t('relay.users.form.roleUser')" value="user" />
            <el-option :label="t('relay.users.form.roleAdmin')" value="admin" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="userDialogVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="userSaving" @click="saveUser">
          {{ t('common.save') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 设备 -->
    <el-dialog
      v-model="deviceDialogVisible"
      :title="t('relay.users.devicesTitle', { username: deviceUser?.username ?? '-' })"
      width="620px"
    >
      <el-table
        v-loading="devicesLoading"
        :data="devices"
        size="small"
        :empty-text="t('relay.users.devicesEmpty')"
      >
        <el-table-column prop="name" :label="t('relay.users.deviceColumns.name')" min-width="140" />
        <el-table-column prop="platform" :label="t('relay.users.deviceColumns.platform')" width="110">
          <template #default="{ row }">{{ row.platform || '-' }}</template>
        </el-table-column>
        <el-table-column :label="t('relay.users.deviceColumns.lastSeen')" min-width="160">
          <template #default="{ row }">{{ formatTs(row.lastSeenAt) }}</template>
        </el-table-column>
        <el-table-column :label="t('relay.users.deviceColumns.actions')" width="100">
          <template #default="{ row }">
            <el-button link type="danger" size="small" @click="revokeDevice(row)">
              {{ t('relay.actions.revoke') }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="deviceDialogVisible = false">{{ t('common.close') }}</el-button>
      </template>
    </el-dialog>

    <!-- 节点 token（只显示一次） -->
    <el-dialog v-model="tokenDialogVisible" :title="tokenTitle" width="560px">
      <p class="dialog-hint">{{ t('relay.nodes.tokenHint') }}</p>
      <pre class="token-box">{{ tokenValue }}</pre>
      <template #footer>
        <el-button :icon="CopyDocument" @click="copyToken">{{ t('relay.actions.copy') }}</el-button>
        <el-button type="primary" @click="tokenDialogVisible = false">
          {{ t('common.close') }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 导出客户端构建数据 -->
    <el-dialog v-model="profileVisible" :title="t('relay.profile.title')" width="720px">
      <div class="profile-body">
        <p class="dialog-hint">{{ t('relay.profile.hint') }}</p>
        <LoadingState v-if="profileLoading" :text="t('common.loading')" />
        <ErrorState
          v-else-if="profileError"
          :message="profileError"
          @retry="openProfile"
        />
        <pre v-else class="profile-content">{{ profileContent || '-' }}</pre>
      </div>
      <template #footer>
        <el-button :icon="CopyDocument" :disabled="!profileContent" @click="copyProfile">
          {{ t('relay.actions.copy') }}
        </el-button>
        <el-button
          type="primary"
          :icon="Download"
          :disabled="!profileContent"
          @click="downloadProfile"
        >
          {{ t('relay.actions.download') }}
        </el-button>
        <el-button @click="profileVisible = false">{{ t('common.close') }}</el-button>
      </template>
    </el-dialog>

    <!-- 部署控制面向导 -->
    <el-dialog
      v-model="controlVisible"
      :title="t('relay.wizard.controlTitle')"
      width="680px"
      :close-on-click-modal="false"
      :close-on-press-escape="!controlInstalling"
      :show-close="!controlInstalling"
    >
      <div class="wizard-body">
        <el-steps :active="controlStep" finish-status="success" align-center class="wizard-steps">
          <el-step :title="t('relay.wizard.steps.config')" />
          <el-step :title="t('relay.wizard.steps.progress')" />
        </el-steps>

        <template v-if="controlStep === 0">
          <p class="dialog-hint">{{ t('relay.wizard.control.intro') }}</p>
          <el-form label-position="top">
            <el-form-item :label="t('relay.wizard.control.server')">
              <el-select
                v-model="controlForm.serverId"
                class="w-full"
                filterable
                @change="onControlServerChange"
              >
                <el-option
                  v-for="server in servers"
                  :key="server.id"
                  :label="`${server.name} · ${server.host}`"
                  :value="server.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('relay.wizard.control.publicNames')">
              <el-input
                v-model="controlForm.publicNames"
                :placeholder="t('relay.wizard.control.publicNamesPlaceholder')"
              />
              <p class="field-hint">{{ t('relay.wizard.control.publicNamesHint') }}</p>
            </el-form-item>
            <el-alert
              v-if="bundle && !bundle.ready"
              type="warning"
              :closable="false"
              show-icon
              :title="t('relay.wizard.resourcesMissing')"
            />
            <p v-else-if="bundle?.dir" class="field-hint">
              {{ t('relay.wizard.resourcesReady', { dir: bundle.dir }) }}
            </p>
            <el-form-item :label="t('relay.wizard.control.publicUrl')">
              <el-input
                v-model="controlForm.publicUrl"
                :placeholder="t('relay.wizard.control.publicUrlPlaceholder')"
              />
              <p class="field-hint">{{ t('relay.wizard.control.publicUrlHint') }}</p>
            </el-form-item>
            <el-form-item :label="t('relay.wizard.control.binary')">
              <div class="path-row">
                <el-input
                  v-model="controlForm.binaryPath"
                  :placeholder="t('relay.wizard.control.binaryPlaceholder')"
                />
                <el-button @click="chooseControlBinary">
                  {{ t('relay.actions.chooseFile') }}
                </el-button>
              </div>
              <p class="field-hint">{{ t('relay.wizard.control.binaryHint') }}</p>
            </el-form-item>
          </el-form>
          <el-alert
            :title="t('relay.wizard.control.portHint')"
            type="info"
            :closable="false"
            show-icon
          />
        </template>

        <template v-else>
          <div class="progress-head">
            <span v-if="controlInstalling" class="progress-running">
              {{ t('relay.wizard.running') }}
            </span>
            <StatusPill
              v-if="controlReport"
              :status="controlReport.ok ? 'healthy' : 'failed'"
              :label="controlReport.ok ? t('relay.wizard.success') : t('relay.wizard.failed')"
            />
          </div>
          <div class="log-console">
            <div v-if="!controlDisplayLog.length" class="log-empty">
              {{ t('relay.wizard.progressEmpty') }}
            </div>
            <div
              v-for="(entry, index) in controlDisplayLog"
              :key="index"
              class="log-line"
              :class="entry.ok ? 'log-ok' : 'log-fail'"
            >
              <span class="log-stage">{{ stageLabel(entry.stage) }}</span>
              <span class="log-message">{{ entry.message }}</span>
            </div>
          </div>
          <el-alert
            v-if="controlReport && !controlReport.ok && controlReport.error"
            :title="t('relay.wizard.failed')"
            :description="controlReport.error ?? ''"
            type="error"
            :closable="false"
            show-icon
          />
          <el-alert
            v-if="controlReport?.ok"
            :title="t('relay.wizard.success')"
            :description="t('relay.wizard.controlDone')"
            type="success"
            :closable="false"
            show-icon
          />
          <el-alert
            v-for="(warning, index) in controlReport?.warnings ?? []"
            :key="`warning-${index}`"
            :title="warning"
            type="warning"
            :closable="false"
          />
          <el-alert
            v-if="controlError"
            :title="t('relay.wizard.failed')"
            :description="controlError"
            type="error"
            :closable="false"
            show-icon
          />
        </template>
      </div>
      <template #footer>
        <template v-if="controlStep === 0">
          <el-button @click="controlVisible = false">{{ t('common.cancel') }}</el-button>
          <el-button type="primary" @click="startControlInstall">
            {{ t('relay.wizard.start') }}
          </el-button>
        </template>
        <template v-else>
          <el-button :disabled="controlInstalling" @click="controlVisible = false">
            {{ t('common.close') }}
          </el-button>
        </template>
      </template>
    </el-dialog>

    <!-- 添加节点向导 -->
    <el-dialog
      v-model="nodeVisible"
      :title="t('relay.wizard.nodeTitle')"
      width="720px"
      :close-on-click-modal="false"
      :close-on-press-escape="!nodeInstalling"
      :show-close="!nodeInstalling"
    >
      <div class="wizard-body">
        <el-steps :active="nodeStep" finish-status="success" align-center class="wizard-steps">
          <el-step :title="t('relay.wizard.steps.config')" />
          <el-step :title="t('relay.wizard.steps.progress')" />
        </el-steps>

        <template v-if="nodeStep === 0">
          <p class="dialog-hint">{{ t('relay.wizard.node.intro') }}</p>
          <el-form label-position="top">
            <el-form-item :label="t('relay.wizard.node.controlServer')">
              <el-select v-model="nodeForm.controlServerId" class="w-full" filterable>
                <el-option
                  v-for="server in nodeServerCandidates"
                  :key="server.id"
                  :label="`${server.name} · ${server.host}`"
                  :value="server.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="t('relay.wizard.node.nodeServer')">
              <el-select
                v-model="nodeForm.serverId"
                class="w-full"
                filterable
                @change="prefillNodeServer"
              >
                <el-option
                  v-for="server in nodeServerCandidates"
                  :key="server.id"
                  :label="`${server.name} · ${server.host}`"
                  :value="server.id"
                />
              </el-select>
            </el-form-item>
            <div class="form-grid">
              <el-form-item :label="t('relay.wizard.node.name')">
                <el-input
                  v-model="nodeForm.name"
                  :placeholder="t('relay.wizard.node.namePlaceholder')"
                />
              </el-form-item>
              <el-form-item :label="t('relay.wizard.node.address')">
                <el-input v-model="nodeForm.address" />
              </el-form-item>
            </div>
            <p class="field-hint">{{ t('relay.wizard.node.addressHint') }}</p>
            <div class="form-grid">
              <el-form-item :label="t('relay.wizard.node.region')">
                <el-input v-model="nodeForm.region" />
              </el-form-item>
              <el-form-item :label="t('relay.wizard.node.weight')">
                <el-input-number v-model="nodeForm.weight" :min="1" :max="100" />
              </el-form-item>
            </div>
            <div class="form-grid">
              <el-form-item :label="t('relay.wizard.node.portMin')">
                <el-input-number v-model="nodeForm.portMin" :min="1024" :max="65535" />
              </el-form-item>
              <el-form-item :label="t('relay.wizard.node.portMax')">
                <el-input-number v-model="nodeForm.portMax" :min="1025" :max="65535" />
              </el-form-item>
            </div>
            <p class="field-hint">{{ t('relay.wizard.node.portsHint') }}</p>
            <div class="switch-row">
              <el-switch v-model="nodeForm.enableBbr" />
              <div class="switch-text">
                <span class="switch-label">{{ t('relay.wizard.node.bbr') }}</span>
                <span class="field-hint">{{ t('relay.wizard.node.bbrHint') }}</span>
              </div>
            </div>
            <div class="switch-row">
              <el-switch v-model="nodeForm.pluginEnabled" @change="onPluginToggle" />
              <div class="switch-text">
                <span class="switch-label">
                  {{ t('relay.wizard.node.plugin') }}
                  <el-tooltip :content="t('relay.wizard.node.pluginHelp')" placement="top">
                    <el-icon class="help-icon"><QuestionFilled /></el-icon>
                  </el-tooltip>
                </span>
                <span class="field-hint">{{ t('relay.wizard.node.pluginHint') }}</span>
              </div>
            </div>
            <template v-if="nodeForm.pluginEnabled">
              <el-form-item>
                <template #label>
                  <span class="label-with-help">
                    {{ t('relay.wizard.node.pluginType') }}
                    <el-tooltip :content="t('relay.wizard.node.pluginTypeHelp')" placement="top">
                      <el-icon class="help-icon"><QuestionFilled /></el-icon>
                    </el-tooltip>
                  </span>
                </template>
                <el-select v-model="nodeForm.plugin" class="w-full">
                  <el-option
                    :label="t('relay.wizard.node.pluginTypeRelay')"
                    value="relay-ws-plugin"
                  />
                  <el-option
                    :label="t('relay.wizard.node.pluginTypeV2ray')"
                    value="v2ray-plugin"
                  />
                </el-select>
                <p class="field-hint">{{ t('relay.wizard.node.pluginTypeHint') }}</p>
              </el-form-item>
              <el-form-item>
                <template #label>
                  <span class="label-with-help">
                    {{ t('relay.wizard.node.pluginOpts') }}
                    <el-tooltip :content="t('relay.wizard.node.pluginOptsHelp')" placement="top">
                      <el-icon class="help-icon"><QuestionFilled /></el-icon>
                    </el-tooltip>
                  </span>
                </template>
                <el-input
                  v-model="nodeForm.pluginOpts"
                  placeholder="host=relay.example.com;path=/ws;insecure"
                />
                <p class="field-hint">{{ t('relay.wizard.node.pluginOptsHint') }}</p>
              </el-form-item>
              <el-alert
                v-if="nodeForm.pluginOpts.includes('insecure')"
                :title="t('relay.wizard.node.pluginInsecureWarning')"
                type="warning"
                :closable="false"
                show-icon
                class="plugin-warning"
              />
              <el-form-item>
                <template #label>
                  <span class="label-with-help">
                    {{ t('relay.wizard.node.pluginBinary') }}
                    <el-tooltip :content="t('relay.wizard.node.pluginBinaryHelp')" placement="top">
                      <el-icon class="help-icon"><QuestionFilled /></el-icon>
                    </el-tooltip>
                  </span>
                </template>
                <div class="path-row">
                  <el-input
                    v-model="nodeForm.pluginBinaryPath"
                    :placeholder="
                      nodeForm.plugin === 'relay-ws-plugin'
                        ? t('relay.wizard.node.pluginBinaryAutoPlaceholder')
                        : t('relay.wizard.node.pluginBinaryPlaceholder')
                    "
                  />
                  <el-button @click="chooseNodePluginBinary">
                    {{ t('relay.actions.chooseFile') }}
                  </el-button>
                </div>
                <p class="field-hint">{{ t('relay.wizard.node.pluginBinaryHint') }}</p>
              </el-form-item>
            </template>
            <el-alert
              v-if="bundle && !bundle.ready"
              type="warning"
              :closable="false"
              show-icon
              :title="t('relay.wizard.resourcesMissing')"
            />
            <p v-else-if="bundle?.dir" class="field-hint">
              {{ t('relay.wizard.resourcesReady', { dir: bundle.dir }) }}
            </p>
            <el-form-item :label="t('relay.wizard.node.binary')">
              <div class="path-row">
                <el-input
                  v-model="nodeForm.binaryPath"
                  :placeholder="t('relay.wizard.node.binaryPlaceholder')"
                />
                <el-button @click="chooseNodeBinary">{{ t('relay.actions.chooseFile') }}</el-button>
              </div>
              <p class="field-hint">{{ t('relay.wizard.node.binaryHint') }}</p>
            </el-form-item>
          </el-form>
          <el-alert
            :title="t('relay.wizard.node.portHint')"
            type="info"
            :closable="false"
            show-icon
          />
        </template>

        <template v-else>
          <div class="progress-head">
            <span v-if="nodeInstalling" class="progress-running">
              {{ t('relay.wizard.running') }}
            </span>
            <StatusPill
              v-if="nodeReport"
              :status="nodeReport.ok ? 'healthy' : 'failed'"
              :label="nodeReport.ok ? t('relay.wizard.success') : t('relay.wizard.failed')"
            />
          </div>
          <div class="log-console">
            <div v-if="!nodeDisplayLog.length" class="log-empty">
              {{ t('relay.wizard.progressEmpty') }}
            </div>
            <div
              v-for="(entry, index) in nodeDisplayLog"
              :key="index"
              class="log-line"
              :class="entry.ok ? 'log-ok' : 'log-fail'"
            >
              <span class="log-stage">{{ stageLabel(entry.stage) }}</span>
              <span class="log-message">{{ entry.message }}</span>
            </div>
          </div>
          <el-alert
            v-if="nodeReport && !nodeReport.ok && nodeReport.error"
            :title="t('relay.wizard.failed')"
            :description="nodeReport.error ?? ''"
            type="error"
            :closable="false"
            show-icon
          />
          <el-alert
            v-if="nodeReport?.ok"
            :title="t('relay.wizard.success')"
            :description="t('relay.wizard.nodeDone')"
            type="success"
            :closable="false"
            show-icon
          />
          <el-alert
            v-for="(warning, index) in nodeReport?.warnings ?? []"
            :key="`node-warning-${index}`"
            :title="warning"
            type="warning"
            :closable="false"
          />
          <el-alert
            v-if="nodeError"
            :title="t('relay.wizard.failed')"
            :description="nodeError"
            type="error"
            :closable="false"
            show-icon
          />
        </template>
      </div>
      <template #footer>
        <template v-if="nodeStep === 0">
          <el-button @click="nodeVisible = false">{{ t('common.cancel') }}</el-button>
          <el-button type="primary" @click="startNodeInstall">
            {{ t('relay.wizard.start') }}
          </el-button>
        </template>
        <template v-else>
          <el-button :disabled="nodeInstalling" @click="nodeVisible = false">
            {{ t('common.close') }}
          </el-button>
        </template>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.relay-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.server-select {
  width: 220px;
}

.status-strip {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border: 1px solid var(--sc-border);
  border-radius: 10px;
  background: var(--sc-bg-secondary);
  font-size: 12px;
}

.status-meta {
  color: var(--sc-text-secondary);
}

.status-error {
  color: var(--sc-error);
  word-break: break-all;
}

.mono {
  font-family: var(--sc-font-mono);
}

.relay-tabs {
  min-width: 0;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}

@media (max-width: 1100px) {
  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.panel {
  border: 1px solid var(--sc-border);
  border-radius: 10px;
  background: var(--sc-bg-secondary);
}

.info-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 1100px) {
  .info-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.info-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid var(--sc-border);
  border-radius: 10px;
  background: var(--sc-bg-secondary);
  min-width: 0;
}

.info-label {
  font-size: 12px;
  color: var(--sc-text-muted);
}

.info-value {
  font-size: 14px;
  font-weight: 600;
  color: var(--sc-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tab-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.tab-hint {
  font-size: 12px;
  color: var(--sc-text-secondary);
}

.section-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--sc-text-primary);
  margin: 10px 0;
}

.search-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.search-input {
  width: 220px;
}

.days-select {
  width: 130px;
}

.dialog-hint {
  margin: 0 0 10px;
  font-size: 12px;
  color: var(--sc-text-secondary);
  line-height: 1.6;
}

.w-full {
  width: 100%;
}

.wizard-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.wizard-steps {
  margin-bottom: 4px;
}

.label-with-help {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.help-icon {
  cursor: help;
  color: var(--el-text-color-secondary);
  outline: none;
}
.plugin-warning {
  margin-bottom: 12px;
}
.field-hint {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--sc-text-muted);
  line-height: 1.5;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}

.path-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.switch-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.switch-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.switch-label {
  font-size: 13px;
  color: var(--sc-text-primary);
}

.progress-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.progress-running {
  font-size: 12px;
  color: var(--sc-text-secondary);
}

.log-console {
  max-height: 280px;
  overflow: auto;
  padding: 10px;
  border: 1px solid var(--sc-border);
  border-radius: 8px;
  background: var(--sc-bg-primary);
  font-family: var(--sc-font-mono);
  font-size: 12px;
}

.log-empty {
  color: var(--sc-text-muted);
}

.log-line {
  display: flex;
  gap: 8px;
  padding: 2px 0;
  line-height: 1.5;
}

.log-ok .log-stage {
  color: var(--sc-success);
}

.log-fail .log-stage {
  color: var(--sc-error);
}

.log-stage {
  flex: none;
  min-width: 72px;
  font-weight: 600;
}

.log-message {
  color: var(--sc-text-secondary);
  word-break: break-all;
  white-space: pre-wrap;
}

.log-fail .log-message {
  color: var(--sc-error);
}

.profile-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.profile-content,
.token-box {
  margin: 0;
  max-height: 380px;
  overflow: auto;
  padding: 10px;
  border: 1px solid var(--sc-border);
  border-radius: 8px;
  background: var(--sc-bg-primary);
  font-family: var(--sc-font-mono);
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}

.token-box {
  max-height: 160px;
}
</style>
