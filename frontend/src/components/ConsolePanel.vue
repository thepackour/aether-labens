<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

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
    <div class="console">
      <header>
        <h2>{{ title }}</h2>
        <div class="balance"><slot name="balance" /></div>
        <button class="close" :aria-label="`${title} 닫기`" @click="emit('close')">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14" /></svg>
        </button>
      </header>
      <slot />
    </div>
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
  --cut: 18px;
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(1040px, 100%);
  height: min(650px, 100%); /* 종류를 바꿔도 창 크기가 그대로이게 */
  padding: 20px 24px 16px;
  /* 모서리를 비스듬히 자른 계기판. 테두리도 같은 모양으로 잘리게 바탕을 두 겹으로 깐다 */
  clip-path: polygon(var(--cut) 0, 100% 0, 100% calc(100% - var(--cut)), calc(100% - var(--cut)) 100%, 0 100%, 0 var(--cut));
  background: linear-gradient(160deg, rgba(62, 240, 255, 0.55), rgba(177, 140, 255, 0.3) 40%, rgba(62, 240, 255, 0.35));
}
.console::before {
  content: '';
  position: absolute;
  inset: 1px;
  z-index: -1;
  clip-path: polygon(var(--cut) 0, 100% 0, 100% calc(100% - var(--cut)), calc(100% - var(--cut)) 100%, 0 100%, 0 var(--cut));
  background:
    linear-gradient(rgba(122, 140, 255, 0.055) 1px, transparent 1px) 0 0 / 100% 32px,
    linear-gradient(90deg, rgba(122, 140, 255, 0.055) 1px, transparent 1px) 0 0 / 32px 100%,
    radial-gradient(ellipse at 80% -10%, #1d1048, transparent 60%),
    #0a0419;
}
.console {
  isolation: isolate;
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
@media (max-width: 520px) {
  .console {
    padding: 14px 14px 10px;
  }
}
</style>
