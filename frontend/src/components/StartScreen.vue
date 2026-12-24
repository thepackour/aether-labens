<script setup lang="ts">
import { onMounted, ref } from 'vue'
import ConsoleFrame from './ConsoleFrame.vue'
import GoogleButton from './GoogleButton.vue'
import SpectatorView from './SpectatorView.vue'

const emit = defineEmits<{ start: [name: string]; google: [credential: string]; cancelGoogle: [] }>()
defineProps<{ busy: boolean; error: string | null; googleClientId: string; namingGoogleAccount: boolean }>()

const name = ref('')
const panel = ref<InstanceType<typeof ConsoleFrame> | null>(null)
/** 배경이 창의 자리를 알아야 해서 창을 먼저 띄운다 */
const panelElement = ref<HTMLElement | null>(null)
onMounted(() => (panelElement.value = panel.value!.$el as HTMLElement))

function submit() {
  const trimmed = name.value.trim()
  if (trimmed) emit('start', trimmed)
}
</script>

<template>
  <div class="start">
    <SpectatorView v-if="panelElement" :panel="panelElement" />
    <div class="shade" />
    <ConsoleFrame ref="panel" class="panel">
      <h1>Aether Labens</h1>
      <p v-if="namingGoogleAccount" class="naming">처음 오셨네요! 닉네임을 정하면 바로 시작해요.</p>
      <form @submit.prevent="submit">
        <input v-model="name" maxlength="16" placeholder="닉네임" aria-label="닉네임" autofocus :disabled="busy" />
        <button type="submit" class="go" :disabled="busy || !name.trim()">{{ busy ? '접속 중…' : '시작' }}</button>
      </form>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button v-if="namingGoogleAccount" class="link" :disabled="busy" @click="emit('cancelGoogle')">
        구글 계정 없이 시작하기
      </button>
      <div v-else-if="googleClientId" class="google">
        <p>저장한 진행도가 있다면</p>
        <GoogleButton :client-id="googleClientId" @credential="(c) => emit('google', c)" />
      </div>
      <ul class="help">
        <li><b>방향키 / WASD / 스와이프</b> 미끄러지기</li>
        <li><b>색상 블록 클릭</b> 선택한 뒤 방향을 누르면 블록이 미끄러져요 (하루 횟수 제한)</li>
        <li><b>금 간 블록</b> 숫자만큼 부딪히면 부서져요</li>
      </ul>
    </ConsoleFrame>
  </div>
</template>

<style scoped>
.start {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  padding: max(16px, env(safe-area-inset-top)) clamp(16px, 7vw, 120px) max(16px, env(safe-area-inset-bottom));
  background: var(--bg);
}
/* 창이 있는 쪽만 어둡게 해서 다른 플레이어가 노는 모습은 또렷하게 남긴다 */
.shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(4, 1, 12, 0.72), rgba(4, 1, 12, 0.1) 65%);
  pointer-events: none;
}
.panel {
  width: min(400px, 100%);
  max-height: 100%;
  overflow-y: auto;
  touch-action: pan-y;
}
h1 {
  margin: 4px 0 20px;
  font-size: 30px;
  letter-spacing: 0.04em;
  color: #fff;
}
form {
  display: flex;
  gap: 8px;
}
input {
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border: none;
  border-bottom: 2px solid rgba(62, 240, 255, 0.35);
  border-radius: 0;
  background: rgba(120, 110, 200, 0.12);
  color: var(--text);
  font: inherit;
  outline: none;
}
input::placeholder {
  color: var(--muted);
}
input:focus {
  border-color: var(--neon);
}
button {
  border: none;
  background: none;
  color: inherit;
}
.go {
  min-width: 92px;
  min-height: 44px;
  padding: 0 18px;
  background: color-mix(in srgb, var(--neon) 24%, transparent);
  color: #fff;
  font-weight: 700;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
  transition: background 0.15s;
}
.go:hover:not(:disabled) {
  background: color-mix(in srgb, var(--neon) 42%, transparent);
}
.go:disabled {
  background: rgba(140, 130, 190, 0.1);
  color: var(--muted);
  cursor: default;
}
button:focus-visible {
  outline: 2px solid var(--neon);
  outline-offset: -2px;
}
.naming {
  margin: 0 0 12px;
  color: var(--neon);
  font-size: 14px;
}
.google {
  margin-top: 18px;
}
.google p {
  margin: 0 0 8px;
  color: var(--float-muted);
  font-size: 13px;
  text-align: center;
}
.link {
  align-self: flex-start;
  margin-top: 12px;
  padding: 4px 0;
  color: var(--float-muted);
  font-size: 13px;
  text-decoration: underline;
}
.error {
  margin: 12px 0 0;
  color: #ff6b9a;
  font-size: 13px;
}
.help {
  margin: 20px 0 4px;
  padding: 14px 0 0;
  border-top: 1px solid rgba(62, 240, 255, 0.22);
  list-style: none;
  font-size: 12.5px;
  color: var(--float-muted);
  line-height: 1.7;
  word-break: keep-all;
}
.help b {
  color: #fff;
  font-weight: 600;
}
/* 세로로 긴 화면에서는 창을 아래에 두고 위쪽에 배경을 보여 준다 */
@media (max-width: 760px) and (orientation: portrait) {
  .start {
    align-items: flex-end;
    justify-content: center;
  }
  .shade {
    background: linear-gradient(0deg, rgba(4, 1, 12, 0.72), rgba(4, 1, 12, 0.1) 65%);
  }
}
</style>
