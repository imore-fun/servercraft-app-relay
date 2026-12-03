import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

const resolvePath = (path: string): string => new URL(path, import.meta.url).pathname

/**
 * 把构建产物里的 CSS 内联进 JS。
 *
 * bundle 应用在沙箱里只会被加载一个 `app.js`（宿主不会去拉 `style.css`），
 * 所以这里在 generateBundle 阶段把 CSS asset 删除，并把「把 CSS 写进
 * <style> 标签」的启动代码插到 IIFE 最前面，保证 dist/app.js 单文件可用。
 */
function inlineCssPlugin(): Plugin {
  return {
    name: 'servercraft-inline-css',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const cssAssets = Object.values(bundle).filter(
        (item): item is Extract<(typeof bundle)[string], { type: 'asset' }> =>
          item.type === 'asset' && item.fileName.endsWith('.css')
      )
      if (cssAssets.length === 0) return

      const css = cssAssets
        .map((asset) =>
          typeof asset.source === 'string'
            ? asset.source
            : new TextDecoder().decode(asset.source)
        )
        .join('\n')

      for (const asset of cssAssets) delete bundle[asset.fileName]

      const entry = Object.values(bundle).find(
        (item) => item.type === 'chunk' && item.isEntry
      )
      if (!entry || entry.type !== 'chunk' || !css.trim()) return

      const escaped = JSON.stringify(css).replace(/<\/style/gi, '<\\/style')
      const injector =
        '(function(){try{var s=document.createElement("style");' +
        's.setAttribute("data-servercraft-app","relay");' +
        `s.textContent=${escaped};` +
        'document.head.appendChild(s)}catch(e){console.error("inject css failed",e)}})();\n'

      entry.code = injector + entry.code
    }
  }
}

export default defineConfig({
  plugins: [vue(), inlineCssPlugin()],

  // lib/IIFE 模式下 Vite 不会替换依赖里的 `process.env.NODE_ENV`（留给消费方决定），
  // 但沙箱 iframe 里没有 Node 的 process，必须在这里静态替换成 "production"。
  define: {
    'process.env.NODE_ENV': JSON.stringify('production')
  },

  resolve: {
    alias: [
      // 宿主依赖 → 本地 shim（页面源码零改动）
      { find: 'vue-router', replacement: resolvePath('./src/shims/router.ts') },
      { find: '@tauri-apps/plugin-dialog', replacement: resolvePath('./src/shims/plugin-dialog.ts') },
      { find: '@tauri-apps/api/event', replacement: resolvePath('./src/shims/event.ts') },
      { find: '@', replacement: resolvePath('./src') }
    ]
  },

  build: {
    // IIFE 单文件产物：dist/app.js
    lib: {
      entry: resolvePath('./src/main.ts'),
      name: 'ServerCraftRelayApp',
      formats: ['iife'],
      fileName: () => 'app.js'
    },
    cssCodeSplit: false,
    emptyOutDir: true,
    minify: 'esbuild',
    target: 'es2020',
    reportCompressedSize: true
  },

  server: {
    port: 5198,
    strictPort: false
  }
})
