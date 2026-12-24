<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import ConsoleFrame from './ConsoleFrame.vue'

/** 게임을 덮는 계기판 모양 창. 상점과 꾸미기가 함께 쓴다. */
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()

const root = ref<HTMLElement | null>(null)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
}
onMounted(() => {
  window.addEventListener('keydown', onKey)
  root.value?.focus()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <section ref="root" class="overlay" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1">
    <ConsoleFrame class="console">
      <header>
        <h2>{{ title }}</h2>
        <div class="balance"><slot name="balance" /></div>
        <button class="close" :aria-label="`${title} 닫기`" @click="emit('close')">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14" /></svg>
        </button>
      </header>
      <slot />
    </ConsoleFrame>
  </section>
</template>

<style scoped>
.overlay {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr); /* 내용이 길어도 창이 화면을 넘지 않게 */
  place-items: center;
  padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom));
  background: rgba(4, 1, 12, 0.72);
  outline: none;
}
.console {
  width: min(1040px, 100%);
  height: min(650px, 100%); /* 종류를 바꿔도 창 크기가 그대로이게 */
}
header {
  display: flex;
  align-items: center;
  gap: 16px;
}
h2 {
  margin: 0;
  font-size: 20px;
  color: #fff;
}
.balance {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  margin-left: auto;
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}
button {
  border: none;
  background: none;
  color: inherit;
}
.close {
  margin-right: -12px;
  padding: 12px;
  line-height: 0;
}
.close path {
  stroke: var(--text);
  stroke-width: 1.8;
  stroke-linecap: round;
}
button:focus-visible {
  outline: 2px solid var(--neon);
  outline-offset: -2px;
}
</style>
