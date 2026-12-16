<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { api, ApiError, tokenStore } from './api/client'
import GameView from './components/GameView.vue'
import StartScreen from './components/StartScreen.vue'

const token = ref<string | null>(null)
const checking = ref(true)
const busy = ref(false)
const error = ref<string | null>(null)

onMounted(async () => {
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

async function start(name: string) {
  busy.value = true
  error.value = null
  try {
    const me = await api.createPlayer(name)
    tokenStore.set(me.token!)
    token.value = me.token!
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '서버에 연결할 수 없습니다.'
  } finally {
    busy.value = false
  }
}

function sessionLost() {
  tokenStore.clear()
  token.value = null
  error.value = '접속 정보가 사라졌어요. 다시 들어와 주세요.'
}

function leave() {
  tokenStore.clear()
  token.value = null
}
</script>

<template>
  <GameView v-if="token" :key="token" :token="token" @session-lost="sessionLost" @leave="leave" />
  <StartScreen v-else-if="!checking" :busy="busy" :error="error" @start="start" />
</template>
