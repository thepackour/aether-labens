<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api, ApiError, tokenStore } from './api/client'
import type { MyPlayer } from './api/types'
import GameView from './components/GameView.vue'
import StartScreen from './components/StartScreen.vue'

const token = ref<string | null>(null)
const checking = ref(true)
const busy = ref(false)
const error = ref<string | null>(null)
/** 구글 버튼을 그릴 client ID. 서버에 설정이 없으면 비어 있고, 게스트로만 플레이한다. */
const googleClientId = ref('')
/** 처음 온 구글 계정이라 닉네임을 정하는 동안 들고 있는 구글 토큰. */
const newGoogleAccount = ref<string | null>(null)

onMounted(async () => {
  void api
    .authConfig()
    .then((c) => (googleClientId.value = c.googleClientId))
    .catch(() => {}) // 게스트로는 계속 플레이할 수 있다
  const saved = tokenStore.get()
  if (saved) {
    try {
      await api.me()
      token.value = saved
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) tokenStore.clear()
    }
  }
  checking.value = false
})

function enter(me: MyPlayer) {
  tokenStore.set(me.token!)
  token.value = me.token!
  newGoogleAccount.value = null
}

async function run(action: () => Promise<void>) {
  busy.value = true
  error.value = null
  try {
    await action()
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '서버에 연결할 수 없습니다.'
  } finally {
    busy.value = false
  }
}

function start(name: string) {
  void run(async () => {
    const credential = newGoogleAccount.value
    try {
      enter(await (credential ? api.googleLogin(credential, name) : api.createPlayer(name)))
    } catch (e) {
      // 닉네임을 정하는 사이 구글 토큰이 만료됐으면 구글 버튼부터 다시 시작한다
      if (e instanceof ApiError && e.code === 'INVALID_GOOGLE_TOKEN') newGoogleAccount.value = null
      throw e
    }
  })
}

function googleLogin(credential: string) {
  if (busy.value) return
  void run(async () => {
    try {
      enter(await api.googleLogin(credential))
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'GOOGLE_ACCOUNT_NOT_FOUND') throw e
      newGoogleAccount.value = credential
    }
  })
}

function sessionLost() {
  tokenStore.clear()
  token.value = null
  error.value = '접속 정보가 사라졌어요. 다시 들어와 주세요.'
}

function leave() {
  void api.logout().catch(() => {}) // 실패해도 이 기기에서는 나간다
  tokenStore.clear()
  token.value = null
  error.value = null
}
</script>

<template>
  <GameView
    v-if="token"
    :key="token"
    :token="token"
    :google-client-id="googleClientId"
    @session-lost="sessionLost"
    @leave="leave"
    @switched="enter"
  />
  <StartScreen
    v-else-if="!checking"
    :busy="busy"
    :error="error"
    :google-client-id="googleClientId"
    :naming-google-account="newGoogleAccount !== null"
    @start="start"
    @google="googleLogin"
    @cancel-google="newGoogleAccount = null"
  />
</template>
