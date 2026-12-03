# servercraft-app-relay

ServerCraft 应用市场的 **bundle 应用**：把 ServerCraft 内置的 Relay（出口网络）控制台
`src/views/Relay/RelayNetwork.vue` 搬成一个可以通过宿主 Plugin SDK 调能力的独立前端项目。

- 形态：`entry.type = "bundle"`，宿主在 **opaque sandbox iframe** 里先注入
  `servercraft-plugin-sdk.js`，再执行本应用的 `dist/app.js`
- 能力：全部通过 `window.ServerCraftPlugin.createClient()` 走白名单 RPC（`sc.relay.*`）
- 产物：**单文件 `dist/app.js`**（IIFE，已内联 CSS；宿主只需要加载这一个文件）

## 目录结构

```
servercraft-app-relay/
├── app.json                    # 应用清单（市场读取，schema servercraft.app/2）
├── index.html                  # 仅本地 `pnpm dev` 用；不引 SDK（宿主会注入）
├── vite.config.ts              # @ / vue-router / tauri 模块 alias → src/shims
├── tsconfig.json
├── src/
│   ├── main.ts                  # 创建 app + pinia + vue-i18n + Element Plus；同步宿主语言/主题
│   ├── App.vue                  # 直接渲染 RelayNetwork
│   ├── RelayNetwork.vue         # ← 从 ServerCraft 原样搬过来（仅路径变化，无逻辑改动）
│   ├── api/
│   │   ├── sdk.ts               # 宿主 SDK 单例（无宿主时退化为占位客户端）
│   │   └── relay.ts             # invoke('relay_*') → sc.relay.*（函数签名不变）
│   ├── stores/
│   │   ├── index.ts             # useRelayStore / useServerStore
│   │   ├── relay.ts             # 从 ServerCraft 原样拷贝
│   │   └── server.ts            # 新写的 server store shim（数据来自 sc.servers()）
│   ├── types/{relay,sdk}.ts
│   ├── utils/vocabulary.ts      # 原样拷贝
│   ├── components/base/         # 原样拷贝 6 个设计系统基础组件
│   ├── locales/                 # 只提取 Common / Nav / Relay 三个顶层节点 + 最小 i18n 配置
│   ├── shims/
│   │   ├── router.ts            # useRouter() 空实现（沙箱无路由）
│   │   ├── event.ts             # export type UnlistenFn = () => void
│   │   └── plugin-dialog.ts     # open() → sc.pickFile()
│   └── styles.css               # 从 ServerCraft 全局样式摘出的相关片段（变量/reset/EP 覆盖）
└── .github/workflows/pages.yml  # GitHub Pages 发布流程
```

## 构建

要求 Node 18+（推荐 20/22）。`package.json` 里用 `packageManager: pnpm@10.10.0`
固定了 pnpm 版本；启用 corepack 后会自动切到该版本。

> 若本机是 Node 24（其它项目的全局 node），`vite build` 可能因为加载 rollup
> 原生模块报 `ERR_DLOPEN_FAILED`。切到 Node 22 即可：

```bash
export PATH=~/.nvm/versions/node/v22.23.2/bin:$PATH
corepack enable        # 按 packageManager 自动使用 pnpm 10.10.0（本机已缓存）

pnpm install
pnpm build             # = vite build
# 可选：类型检查
pnpm typecheck         # = vue-tsc --noEmit
```

> 国内/本机 npmjs 很慢时可加镜像：`pnpm install --registry=https://registry.npmmirror.com`
> （lockfile 不含镜像地址，CI 仍走官方 registry）。

产物：

```
dist/app.js           # IIFE 单文件，CSS 已内联（约 1.53 MB，gzip 后 ~429 KB）
```

> 宿主加载 bundle 时**只会**执行 `app.json` 里的 `entry.url` 指向的那一个 JS 文件，
> 不会去拉 `style.css`。所以本项目用 `vite.config.ts` 里的 `inlineCssPlugin`
> 在构建阶段把所有 CSS 塞进 `dist/app.js`，保证单文件即可用。
> 构建结束后 `dist/` 里应当**只有 `app.js`**（没有独立 CSS/字体/图片）。

## 本地开发

```bash
pnpm dev
```

`index.html` 只用于浏览器调试：本地没有宿主注入 `window.ServerCraftPlugin`，
`src/api/sdk.ts` 会启用「占位客户端」（所有宿主调用都 reject），页面会渲染出
错误/空状态，用于调整样式与布局；真正的数据交互需要在 ServerCraft 宿主里跑。

想在真实宿主里调试：把 `dist/app.js` 发到任意 HTTPS 静态地址，
在 ServerCraft「应用管理 → 安装应用」粘贴一份指向它的 `app.json`。

## 发布到 GitHub Pages

1. 推到 GitHub 仓库（默认分支 `main`）。
2. 仓库 Settings → Pages → Build and deployment → Source 选 **GitHub Actions**。
3. `.github/workflows/pages.yml` 会自动：`pnpm install` → `pnpm build` → 把
   `app.json` 一起拷进 `dist/` → 发布到 Pages。
4. 发布后的地址形如：

   ```
   https://<owner>.github.io/servercraft-app-relay/app.js
   https://<owner>.github.io/servercraft-app-relay/app.json
   ```

5. **把仓库根 `app.json` 里的 `entry.url` 改成你自己的 Pages 地址**，例如：

   ```json
   "entry": { "type": "bundle", "url": "https://cdn.jsdelivr.net/gh/imore-fun/servercraft-app-relay@main/dist/app.js", "format": "classic" }
   ```

6. 在应用市场索引仓库的 `marketplace.json` 里登记：

   ```json
   { "apps": [{ "repo": "imore-fun/servercraft-app-relay" }] }
   ```

   然后在 ServerCraft → 应用市场 → 添加来源（索引仓库 raw 地址）→ 刷新 → 安装。

> 注意：`entry.url` 必须是**绝对 https 地址**；宿主会校验并在加载前注入 SDK。

## bundle 需要加载哪些文件

| 文件 | 是否必须 | 说明 |
|---|---|---|
| `dist/app.js` | ✅ | 唯一入口，IIFE + 内联 CSS，`format: "classic"` |
| `dist/app.json` | 仅市场安装 | 工作流会把清单拷进 `dist/`，方便走静态源安装；市场索引模式只需要仓库根的 `app.json` |

## 本地验证记录

- `pnpm build`：exit 0，`dist/app.js` 1,533,665 字节（gzip 429.02 kB），`dist/` 只有 `app.js`
- `pnpm typecheck`（vue-tsc --noEmit）：exit 0，无类型错误
- **宿主 srcdoc 形态冒烟**（本地 HTTP 起一个页面，iframe 用
  `sandbox="allow-scripts allow-forms allow-popups allow-downloads"` 加载，文档里只有
  `<div id="bundle-error">`、没有 `#app`，先加载 mock SDK 再加载 `app.js`）：
  - `appFound=true`（`main.ts` 在缺少 `#app` 时自建挂载点）、`children=1`、整页文本渲染
  - `injectedStyle=true`（CSS 已注入）、`darkTheme=dark`、宿主错误框为空、`errors=[]`
- **真实 SDK + 模拟宿主 bridge 端到端冒烟**（用 ServerCraft 仓库里的
  `public/plugins/servercraft-plugin-sdk.js`，父窗口按 `docs/PLUGIN-SDK.md` 的
  postMessage 协议模拟宿主；iframe 用宿主同样的 sandbox 属性）：
  - 调用链：`hello → relay.status → servers.list → servers.current → relay.probe →
    relay.overview/users.list/nodes.list/usage/audit → events.subscribe(relay.progress)
    → relay.controlInstall（长任务）→ 进度事件 → events.unsubscribe`
  - 部署向导日志控制台正确渲染 3 条进度：`环境预检 / 上传二进制 / 健康校验`
  - `appFound=true`、`injectedStyle=true`、`darkTheme=dark`、`errors=[]`、宿主错误框为空
- headless Chrome + mock 宿主 SDK 冒烟（`file://` 加载 `dist/app.js`）：
  - 概览渲染：标题/服务器选择/状态条/4 个 StatCard/4 个信息卡
  - Tab 切换：节点表 1 行、用户表 2 行、用量/审计数据渲染
  - 部署控制面向导打开、步骤条（配置/部署进度）、`选择文件` 经 shim 回填 `/tmp/fake-binary`
  - 新建用户对话框打开（8 个输入）
  - 全程 `console error = 0`，`uncaught exception = 0`
- 无宿主 SDK 时（本地 plain 浏览器）：页面正常渲染「还没有服务器」空状态，无白屏/未捕获异常

## 与 ServerCraft 内置页面的差异 / 近似实现

页面源码（`RelayNetwork.vue`、`stores/relay.ts`、`types/relay.ts`、`vocabulary.ts`、
6 个基础组件）**未改动逻辑**，只通过 vite alias / shim 适配。近似点如下：

1. **serverStore 是重写的 shim**：宿主 SDK 只暴露脱敏的服务器列表
   （`id/name/host/port/group/status/agentAvailable`，通过 `sc.servers()` + `sc.currentServer()`）。
   页面里用到的 `servers` / `currentServer` / `init()` 都已实现；
   `select()` 只改本地状态（宿主没有"设为当前服务器"的 API）。
   页面里对服务器的依赖也只有 `id/name/host` 三个字段。
2. **路由是空实现**：沙箱内没有宿主路由，`useRouter().push('/servers')` 静默无动作
   （只影响"没有服务器"空状态里的「去服务器」按钮）。
3. **清单权限多了 `servers:read`**：ServerCraft 文档/示例的清单没写它，但宿主
   `servers.list` / `servers.current` 需要该权限，否则页面拿不到服务器列表。
   `relay:read` + `relay:deploy` 覆盖 `sc.relay.*`，`fs:pick` 覆盖选文件，
   `clipboard:write` 覆盖复制。
4. **主题/语言跟随宿主**：从 `sc.ready`（或 `host.info`）的 `locale` / `theme` 同步；
   ServerCraft 0.1.x 的 `theme` 实际返回窗口风格（mac/win），所以非 dark/light 时默认深色。
5. **剪贴板桥接**：opaque sandbox 里浏览器 Clipboard API 常被拦，`main.ts` 在可用时把
   `navigator.clipboard.writeText` 转发到宿主 `sc.copyText`；失败回退原生实现。
6. **事件载荷兼容**：宿主把 Rust 的 `{job, stage, ok, message}` 原样透传
   （SDK 文档写的是 `{job, step, status, message}`），`api/relay.ts` 两种都归一化。
7. **i18n 只带三个节点**：`relay` / `common` / `nav`；基础组件 `ErrorState` 还用到
   `status.failed` / `action.retry`，在 `src/locales/index.ts` 里以两行兜底文案合并。
8. **全局样式是摘录版**：只带设计令牌（`--sc-*`）、reset、滚动条、Element Plus 覆盖，
   没有整包拷贝 ServerCraft 的 tailwind / 业务工具类。
9. **`isTauriRuntime()` 恒为 true**：bundle 一定跑在宿主里，页面用它启用桌面相关按钮。
10. `el-table` 等在深色下的部分 Element Plus 细节沿用 ServerCraft 的覆盖范围，
    未额外加 Element Plus 官方 dark css-vars（与宿主内页面观感保持一致）。

## 目录之外

- 不修改 ServerCraft 仓库：所有源码均为拷贝/改写，无回写。
- 不复制 `node_modules`：`node_modules/`、`dist/` 已加入 `.gitignore`。
