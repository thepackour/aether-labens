import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * PixiJS 는 WebGL 코드를 실행 중에 두 번에 걸쳐 나눠 받는다. 어느 화면이든 쓰는 코드라
 * index.html 에 적어 두어 처음부터 함께 받게 한다. 시작 창이 먼저라 순위는 낮춘다.
 */
function preloadRenderer(): Plugin {
  return {
    name: 'preload-renderer',
    transformIndexHtml: {
      order: 'post',
      handler(_, { bundle }) {
        const chunks = Object.values(bundle ?? {}).filter((f) => f.type === 'chunk')
        const needed = new Set<string>()
        const add = (file: string) => {
          if (needed.has(file)) return
          needed.add(file)
          chunks.find((c) => c.fileName === file)?.imports.forEach(add)
        }
        for (const c of chunks) if (/^(WebGLRenderer|browserAll)$/.test(c.name)) add(c.fileName)
        for (const c of chunks) if (c.isEntry) needed.delete(c.fileName)
        return [...needed].map((file) => ({ tag: 'link', attrs: { rel: 'modulepreload', fetchpriority: 'low', crossorigin: true, href: `/${file}` }, injectTo: 'head' as const }))
      },
    },
  }
}

// 개발 중에는 /api 를 로컬 백엔드(8080)로 넘긴다.
export default defineConfig({
  plugins: [vue(), preloadRenderer()],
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
