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
    include: ['tests/**/*.spec.ts'],
    /* tests/real 是「跨端契约测试」：需要真实 FastAPI 后端，由 vitest.real.config.ts 单独跑 */
    exclude: ['**/node_modules/**', 'tests/real/**'],
    testTimeout: 20000,
    hookTimeout: 30000,
    // CI 里额外输出 JUnit XML（由 .github/scripts/junit_summary.py 汇总进 Step Summary）
    reporters: process.env.CI
      ? ['verbose', ['junit', { outputFile: 'reports/vitest-l1.xml', includeConsoleOutput: false }]]
      : ['default'],
  },
})
