<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

/** 맵이 넓어졌다는 시스템 메시지. 잠시 뒤 스스로 사라진다. */
defineProps<{ widthChunks: number; heightChunks: number }>()
const emit = defineEmits<{ close: [] }>()

let timer: number | undefined
onMounted(() => (timer = window.setTimeout(() => emit('close'), 7000)))
onBeforeUnmount(() => window.clearTimeout(timer))
</script>

<template>
  <section class="notice" role="status">
    <h2>맵 확장</h2>
    <p>암흑 에너지가 모두 모여 새 구역이 열렸습니다. {{ widthChunks }} × {{ heightChunks }}</p>
  </section>
</template>

<style scoped>
.notice {
  position: absolute;
  top: calc(max(12px, env(safe-area-inset-top)) + 56px);
  right: 12px;
  width: min(300px, calc(100% - 24px));
  text-align: right;
  text-shadow: var(--float-shadow);
  pointer-events: none;
}
h2 {
  margin: 0 0 6px;
  font-size: 15px;
  color: #a78bff;
}
p {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.6;
  word-break: keep-all;
  text-wrap: balance;
}
</style>
