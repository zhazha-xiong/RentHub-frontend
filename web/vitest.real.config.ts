/**
 * 跨端契约测试专用配置（tests/real/**）。
 *
 * 与 L1（vitest.config.ts，跑在 mock 上）分开：
 *   - L1 的 include 已 exclude 掉 tests/real/**，不会因为没起后端而误跑；
 *   - 本配置只在「有真实后端」时使用（CI 的 fullstack-contract.yml 会先起后端）。
 *
 * 运行：REAL_API_BASE=http://127.0.0.1:8000 npm run test:real
 */
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/real/**/*.spec.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
    // 跨端用例共享「真实后端」上的顺序状态（先登录、再收藏、再下单…），必须串行
    fileParallelism: false,
    reporters: process.env.CI
      ? ['verbose', ['junit', { outputFile: 'reports/vitest-real.xml', includeConsoleOutput: false }]]
      : ['default'],
  },
})
