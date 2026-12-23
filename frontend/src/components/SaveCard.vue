<script setup lang="ts">
import { computed, ref } from 'vue'
import { api, ApiError } from '../api/client'
import type { MyPlayer } from '../api/types'
import GoogleButton from './GoogleButton.vue'

/** offer: 헬륨이 되어 먼저 권함 · shop: 상점을 처음 씀 · save: 직접 누름 · leave: 저장하지 않고 나가려 함 */
export type SaveReason = 'offer' | 'shop' | 'save' | 'leave'

const props = defineProps<{ reason: SaveReason; clientId: string; atomSymbol: string }>()
const emit = defineEmits<{ linked: []; switched: [me: MyPlayer]; close: []; leave: [] }>()

const busy = ref(false)
const error = ref<string | null>(null)
/** 이 구글 계정에 다른 진행도가 이미 있을 때, 그걸 불러올지 물어보는 동안 들고 있는다. */
const conflict = ref<string | null>(null)

const title = computed(() => {
  if (conflict.value) return '이미 저장된 진행도가 있어요'
  return { offer: `${props.atomSymbol} 달성`, shop: '진행도 저장하기', save: '진행도 저장하기', leave: '저장하지 않고 나갈까요?' }[props.reason]
})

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

function link(credential: string) {
  if (busy.value) return
  void run(async () => {
    try {
      await api.googleLink(credential)
      emit('linked')
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'GOOGLE_ACCOUNT_IN_USE') throw e
      conflict.value = credential
    }
  })
}

function loadSaved() {
  void run(async () => {
    try {
      emit('switched', await api.googleLogin(conflict.value!))
    } catch (e) {
      conflict.value = null // 토큰이 만료됐을 수 있으니 구글 버튼부터 다시 시작한다
      throw e
    }
  })
}
</script>

<template>
  <section class="card" role="dialog" :aria-label="title">
    <h2>{{ title }}</h2>
    <template v-if="conflict">
      <p>그 진행도를 불러오면 지금 게스트로 모은 점수는 사라져요.</p>
      <div class="row">
        <button class="primary" :disabled="busy" @click="loadSaved">불러오기</button>
        <button :disabled="busy" @click="conflict = null">취소</button>
      </div>
    </template>
    <template v-else>
      <p v-if="reason === 'leave'">게스트 진행도는 나가면 다시 불러올 수 없어요.</p>
      <p v-else>진행도를 저장하려면 구글로 로그인하세요.</p>
      <GoogleButton v-if="clientId" small :client-id="clientId" @credential="link" />
      <div class="row">
        <button v-if="reason === 'leave'" class="danger" :disabled="busy" @click="emit('leave')">그냥 나가기</button>
        <button :disabled="busy" @click="emit('close')">{{ reason === 'leave' ? '계속 플레이' : '나중에' }}</button>
      </div>
    </template>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
/* 게임을 가리지 않게 오른쪽 위에 시스템 메시지처럼 글자만 띄운다. 떠 있는 동안에도 계속 움직일 수 있다. */
.card {
  position: absolute;
  top: calc(max(12px, env(safe-area-inset-top)) + 56px);
  right: 12px;
  width: min(300px, calc(100% - 24px));
  --muted: var(--float-muted);
  text-align: right;
  text-shadow: var(--float-shadow);
  /* 바탕이 없으니 글자 사이로 보이는 블록을 그대로 누를 수 있게 한다 */
  pointer-events: none;
}
h2 {
  margin: 0 0 6px;
  font-size: 15px;
  color: #fff;
}
p {
  margin: 0 0 12px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--text);
  word-break: keep-all;
  text-wrap: balance;
}
.card :deep(.google),
button {
  pointer-events: auto;
}
.card :deep(.google) {
  justify-content: flex-end;
}
.card :deep(.google > div) {
  text-shadow: none; /* 구글 버튼은 구글이 그린 모양 그대로 둔다 */
}
.row {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin: 4px -12px 0 0; /* 버튼의 누르는 자리만큼 밀어 글자 끝을 맞춘다 */
}
button {
  padding: 10px 12px;
  border: none;
  background: none;
  color: var(--text);
  font-size: 12px;
  font-weight: 700;
  text-shadow: inherit;
}
button:hover:not(:disabled),
button:focus-visible {
  outline: none;
  text-decoration: underline;
  text-underline-offset: 4px;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.primary {
  color: var(--neon);
}
.danger,
.error {
  color: #ff6b9a;
}
.error {
  margin: 12px 0 0;
}
@media (max-width: 480px) {
  /* 아래쪽 알림·에너지 표시와 겹치지 않게 그 위에 둔다 */
  .card {
    top: auto;
    bottom: calc(max(12px, env(safe-area-inset-bottom)) + 150px);
  }
}
</style>
