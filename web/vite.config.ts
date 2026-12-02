import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
// @ts-expect-error 假后端是纯 JS（Node 内置 http），没有类型声明
import { startMockServer } from './mock/server.mjs'

const MOCK_PORT = Number(process.env.MOCK_PORT || 8787)
const MOCK_TARGET = `http://127.0.0.1:${MOCK_PORT}`

/**
 * 联调开关：
 *   npm run dev                               → 用假后端（默认）
 *   API_TARGET=http://101.201.209.214 npm run dev   → 代理到真后端
 *   MOCK=0 API_TARGET=... npm run dev          → 只连真后端，不启动假后端
 *
 * 为什么必须走 Vite 代理而不是在前端写绝对地址：
 * 真后端没有 CORS 中间件（见 docs/backend-gaps.md #12），浏览器直连会被跨域拦截；
 * 代理是服务端到服务端的请求，绕开 CORS，且前端代码里的 `/api/v1` 不用改。
 */
const API_TARGET = process.env.API_TARGET || MOCK_TARGET
const ENABLE_MOCK = process.env.MOCK !== '0'

const proxy = {
  '/api': { target: API_TARGET, changeOrigin: true },
  /* 真后端的材料/图片：GET /files/{key}（需鉴权，浏览器带 Authorization 由前端 fetch 触发） */
  '/files': { target: API_TARGET, changeOrigin: true },
  /* 假后端的图片：只在用 mock 时有意义 */
  '/mock-files': { target: MOCK_TARGET, changeOrigin: false },
}

/**
 * dev / preview 时自动拉起假后端，做到「一条命令就能跑」：
 * 前端始终只认 /api/v1，由 Vite 代理到假后端 —— 换成真后端只要改 API_TARGET，
 * 页面代码零改动。
 *
 * 端口已被占用时（例如 Playwright 已单独起了一个 mock、或本地已有服务）
 * 静默跳过，不阻断 dev/preview —— 否则 E2E 会因为 EADDRINUSE 起不来。
 */
function mockBackend() {
  const ensure = async () => {
    try {
      await startMockServer({ port: MOCK_PORT, quiet: true })
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'EADDRINUSE') {
        console.warn(`[mock] 端口 ${MOCK_PORT} 已被占用，复用已有假后端`)
        return
      }
      throw err
    }
  }
  return {
    name: 'renthub-mock-backend',
    async configureServer() {
      if (!ENABLE_MOCK) {
        console.log(`[mock] 已关闭（MOCK=0），/api 代理到 ${API_TARGET}`)
        return
      }
      await ensure()
    },
    async configurePreviewServer() {
      if (!ENABLE_MOCK) return
      await ensure()
    },
  }
}

export default defineConfig({
  plugins: [vue(), mockBackend()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy,
  },
  preview: {
    port: 4173,
    proxy,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          vue: ['vue', 'vue-router', 'pinia'],
          antd: ['ant-design-vue'],
        },
      },
    },
  },
})
