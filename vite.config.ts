// Vite + Vitest 共用配置。
// 从 vitest/config 导入 defineConfig，使 test 字段获得完整类型支持。
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // 使用相对路径，产物可直接部署到任意子目录或本地文件环境
  base: './',
  server: {
    // 监听所有网卡，方便局域网内手机等设备访问
    host: true
  },
  build: {
    target: 'es2020',
    // Three.js 的 WebGLRenderer 约占 600 kB（gzip 后约 150 kB），单独提高告警阈值
    chunkSizeWarningLimit: 1200
  },
  test: {
    // 纯逻辑测试运行在 Node 环境，不依赖浏览器
    environment: 'node',
    include: ['tests/**/*.test.ts']
  }
})
