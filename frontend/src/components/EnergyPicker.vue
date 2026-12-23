<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { heldEnergies, itemInfo, keepSelection, stepEnergy, type EnergyId } from '../shop/items'
import EnergyWave from './EnergyWave.vue'

/** 가진 에너지를 하나씩만 보여 준다. 위아래 화살표로 바꾸고, 파동을 누르면 쓴다. */
const props = defineProps<{ energy: Record<string, number>; aiming: boolean; disabled: boolean }>()
const emit = defineEmits<{ use: [id: EnergyId] }>()

const held = computed(() => heldEnergies(props.energy))
const selected = ref<EnergyId | null>(null)
watch(held, (h) => (selected.value = keepSelection(h, selected.value)), { immediate: true })

const info = computed(() => (selected.value ? itemInfo(selected.value) : null))

function step(by: 1 | -1) {
  selected.value = stepEnergy(held.value, selected.value, by)
}

function onKey(e: KeyboardEvent) {
  if (props.disabled || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return
  if (e.code === 'KeyQ') step(-1)
  else if (e.code === 'KeyE') step(1)
  else if (e.code === 'KeyF' && !e.repeat && selected.value) emit('use', selected.value)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div v-if="info" class="picker" role="group" aria-label="에너지">
    <button v-if="held.length > 1" class="arrow" aria-label="이전 에너지" title="이전 에너지 (Q)" @click="step(-1)">
      <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true"><path d="M2 8l7-6 7 6" /></svg>
    </button>
    <button class="use" :title="`${info.description} (F)`" @click="emit('use', selected!)">
      <EnergyWave :waves="info.waves!" :color="info.color" :width="132" :height="38" animated />
      <span class="label" aria-live="polite">
        <span class="name" :style="{ color: info.color }">{{ info.name }}</span>
        <b>{{ energy[info.id] }}</b>
      </span>
      <span class="hint">{{ aiming ? '취소' : '사용' }}</span>
    </button>
    <button v-if="held.length > 1" class="arrow" aria-label="다음 에너지" title="다음 에너지 (E)" @click="step(1)">
      <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true"><path d="M2 2l7 6 7-6" /></svg>
    </button>
  </div>
</template>

<style scoped>
.picker {
  position: absolute;
  right: 12px;
  bottom: max(12px, env(safe-area-inset-bottom));
  width: 148px;
  display: grid;
  justify-items: center;
  font-size: 12px;
  font-weight: 600;
  text-shadow: var(--float-shadow);
}
button {
  border: none;
  background: none;
  color: var(--text);
  font-weight: inherit;
  text-shadow: inherit;
}
.arrow {
  width: 100%;
  padding: 11px 0; /* 손가락으로 누를 자리 */
  line-height: 0;
}
.arrow path {
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.arrow svg {
  overflow: visible;
  filter: drop-shadow(0 0 2px var(--bg)) drop-shadow(0 0 3px var(--bg));
  transition: transform 0.15s;
}
.arrow:first-child:active svg {
  transform: translateY(-3px);
}
.arrow:last-child:active svg {
  transform: translateY(3px);
}
.use {
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: 0 8px;
}
.label {
  display: flex;
  gap: 6px;
}
.name {
  transition: color 0.65s;
}
.hint {
  color: var(--float-muted);
}
button:focus-visible {
  outline: 1px solid var(--neon);
  outline-offset: -2px;
}
.use:hover .hint {
  color: #fff;
  text-decoration: underline;
  text-underline-offset: 4px;
}
</style>
