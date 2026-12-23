/** 구글 로그인 버튼(Google Identity Services). 누르면 서버가 확인할 ID 토큰(credential)을 준다. */

const SCRIPT_URL = 'https://accounts.google.com/gsi/client'

interface GoogleId {
  initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
  }
}

let script: Promise<GoogleId> | null = null
let initializedFor: string | null = null
let onCredential: ((credential: string) => void) | null = null

function loadScript(): Promise<GoogleId> {
  script ??= new Promise<GoogleId>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = SCRIPT_URL
    el.async = true
    el.onload = () => (window.google ? resolve(window.google.accounts.id) : reject(new Error('gsi')))
    el.onerror = () => reject(new Error('gsi'))
    document.head.append(el)
  }).catch((e) => {
    script = null // 다음에 버튼을 띄울 때 다시 받아 본다
    throw e
  })
  return script
}

/** 버튼을 그린다. 콜백은 페이지에 하나뿐이라, 마지막에 그린 버튼이 결과를 받는다. */
export async function renderGoogleButton(
  parent: HTMLElement,
  clientId: string,
  handler: (credential: string) => void,
  small = false,
) {
  const id = await loadScript()
  onCredential = handler
  if (initializedFor !== clientId) {
    id.initialize({ client_id: clientId, callback: (r) => onCredential?.(r.credential) })
    initializedFor = clientId
  }
  id.renderButton(parent, {
    theme: 'filled_black',
    size: small ? 'small' : 'large',
    shape: 'pill',
    text: small ? 'signin' : 'continue_with',
    locale: 'ko',
  })
}

/** 버튼이 사라졌으면 뒤늦게 오는 결과를 무시한다. */
export function releaseGoogleButton(handler: (credential: string) => void) {
  if (onCredential === handler) onCredential = null
}
