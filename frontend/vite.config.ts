import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 개발 중에는 /api 를 로컬 Spring Boot(8080)로 넘긴다.
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_API_TARGET ?? 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'node',
  },
})
