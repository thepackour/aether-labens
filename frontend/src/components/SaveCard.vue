<script setup lang="ts">
import { computed, ref } from 'vue'
import { api, ApiError } from '../api/client'
import type { MyPlayer } from '../api/types'
import GoogleButton from './GoogleButton.vue'

/** offer: 헬륨이 되어 먼저 권함 · save: 직접 누름 · leave: 저장하지 않고 나가려 함 */
export type SaveReason = 'offer' | 'save' | 'leave'

const props = defineProps<{ reason: SaveReason; clientId: string }>()
const emit = defineEmits<{ linked: []; switched: [me: MyPlayer]; close: []; leave: [] }>()

const busy = ref(false)
const error = ref<string | null>(null)
/** 이 구글 계정에 다른 진행도가 이미 있을 때, 그걸 불러올지 물어보는 동안 들고 있는다. */
const conflict = ref<string | null>(null)

const title = computed(() => {
  if (conflict.value) return '이미 저장된 진행도가 있어요'
  return { offer: '헬륨이 됐어요!', save: '진행도 저장하기', leave: '저장하지 않고 나갈까요?' }[props.reason]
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
      <p v-else>구글로 로그인하면 점수와 원소가 저장되고, 다른 기기에서도 이어 할 수 있어요.</p>
      <GoogleButton v-if="clientId" :client-id="clientId" @credential="link" />
      <div class="row">
        <button v-if="reason === 'leave'" class="danger" :disabled="busy" @click="emit('leave')">그냥 나가기</button>
        <button :disabled="busy" @click="emit('close')">{{ reason === 'leave' ? '계속 플레이' : '나중에' }}</button>
      </div>
    </template>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </section>
</template>

<style scoped>
/* 게임을 가리지 않게 오른쪽 위에 띄운다. 떠 있는 동안에도 계속 움직일 수 있다. */
.card {
  position: absolute;
  top: calc(max(12px, env(safe-area-inset-top)) + 48px);
  right: 12px;
  width: min(300px, calc(100% - 24px));
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: rgba(18, 8, 40, 0.94);
  box-shadow: 0 0 32px rgba(62, 240, 255, 0.14);
  text-align: center;
}
h2 {
  margin: 0 0 6px;
  font-size: 16px;
  color: #fff;
}
p {
  margin: 0 0 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text);
  word-break: keep-all;
}
.row {
  display: flex;
  justify-content: center;
  gap: 8px;
  margin-top: 8px;
}
button {
  padding: 7px 14px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: transparent;
  color: var(--text);
  font-size: 13px;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.primary {
  border-color: transparent;
  background: var(--neon);
  color: #07020f;
  font-weight: 700;
}
.danger {
  border-color: rgba(255, 107, 154, 0.5);
  color: #ff6b9a;
}
.error {
  margin: 12px 0 0;
  color: #ff6b9a;
}
@media (max-width: 480px) {
  .card {
    top: auto;
    bottom: max(12px, env(safe-area-inset-bottom));
  }
}
</style>
