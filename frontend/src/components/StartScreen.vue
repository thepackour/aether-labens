<script setup lang="ts">
import { ref } from 'vue'

const emit = defineEmits<{ start: [name: string] }>()
defineProps<{ busy: boolean; error: string | null }>()

const name = ref('')

function submit() {
  const trimmed = name.value.trim()
  if (trimmed) emit('start', trimmed)
}
</script>

<template>
  <div class="start">
    <div class="panel">
      <h1>Aether Labens</h1>
      <p class="tagline">미끄러지는 에테르</p>
      <p class="desc">
        방향을 고르면 무언가에 부딪힐 때까지 멈추지 않고 미끄러집니다.<br />
        모두가 같은 차원을 떠돌고 있어요.
      </p>
      <form @submit.prevent="submit">
        <input v-model="name" maxlength="16" placeholder="닉네임" autofocus :disabled="busy" />
        <button type="submit" :disabled="busy || !name.trim()">{{ busy ? '접속 중…' : '차원에 들어가기' }}</button>
      </form>
      <p v-if="error" class="error">{{ error }}</p>
      <ul class="help">
        <li><b>방향키 / WASD / 스와이프</b> 미끄러지기</li>
        <li><b>색상 블록 클릭</b> 선택한 뒤 방향을 누르면 블록이 미끄러져요 (하루 횟수 제한)</li>
        <li><b>금 간 블록</b> 숫자만큼 부딪히면 부서져요</li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.start {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background:
    radial-gradient(circle at 30% 20%, rgba(122, 92, 255, 0.18), transparent 45%),
    radial-gradient(circle at 70% 80%, rgba(62, 240, 255, 0.12), transparent 40%),
    var(--bg);
  padding: 16px;
}
.panel {
  width: min(420px, 100%);
  padding: 32px 28px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--panel);
  box-shadow: 0 0 40px rgba(62, 240, 255, 0.12);
  text-align: center;
}
h1 {
  margin: 0;
  font-size: 34px;
  letter-spacing: 0.06em;
  color: #fff;
  text-shadow: 0 0 12px var(--neon), 0 0 32px rgba(62, 240, 255, 0.5);
}
.tagline {
  margin: 4px 0 16px;
  color: var(--accent);
  font-size: 13px;
  letter-spacing: 0.3em;
}
.desc {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.6;
}
form {
  display: flex;
  gap: 8px;
  margin-top: 20px;
}
input {
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.4);
  color: var(--text);
  font: inherit;
  outline: none;
}
input:focus {
  border-color: var(--neon);
}
button {
  padding: 10px 14px;
  border: none;
  border-radius: 8px;
  background: var(--neon);
  color: #07020f;
  font-weight: 700;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.error {
  color: #ff6b9a;
  font-size: 13px;
}
.help {
  margin: 20px 0 0;
  padding: 0;
  list-style: none;
  text-align: left;
  font-size: 12.5px;
  color: var(--muted);
  line-height: 1.8;
}
.help b {
  color: var(--text);
  font-weight: 600;
}
</style>
