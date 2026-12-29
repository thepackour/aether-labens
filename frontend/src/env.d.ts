/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}

interface ImportMetaEnv {
  /** API 서버 주소. 비우면 같은 도메인의 /api 를 쓴다. */
  readonly VITE_API_BASE?: string
}

interface Window {
  /** index.html 에서 미리 보낸 GET /api/spectate */
  earlySpectate?: Promise<Response>
}
