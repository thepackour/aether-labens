<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import { hexToRgb, mixWave, wavePath, type WaveState } from '../shop/wave'

/** 에너지의 파동 그림. animated 면 흐르고, 에너지가 바뀔 때 파장과 색이 이어서 변한다. */
const props = defineProps<{ waves: number; color: string; width: number; height: number; animated?: boolean }>()

const MORPH_MS = 650
const target = (): WaveState => ({ waves: props.waves, rgb: hexToRgb(props.color) })

const shown = shallowRef<WaveState>(target())
const phase = shallowRef(0)
let from = shown.value
let morphStart = -Infinity
let last = 0
let frame = 0

watch(
  () => [props.waves, props.color],
  () => {
    from = shown.value
    morphStart = performance.now()
    if (!props.animated) shown.value = target()
  },
)

function tick(now: number) {
  const k = Math.min(1, Math.max(0, (now - morphStart) / MORPH_MS))
  if (k < 1 || shown.value.waves !== props.waves) {
    shown.value = k >= 1 ? target() : mixWave(from, target(), k * k * (3 - 2 * k))
  }
  if (!still.matches) phase.value = (phase.value + (now - last) * 0.0028) % (2 * Math.PI)
  last = now
  frame = requestAnimationFrame(tick)
}

const still = window.matchMedia('(prefers-reduced-motion: reduce)')
onMounted(() => {
  if (!props.animated) return
  last = performance.now()
  frame = requestAnimationFrame(tick)
})
onBeforeUnmount(() => cancelAnimationFrame(frame))

const path = computed(() => wavePath(shown.value.waves, phase.value, props.width, props.height))
const stroke = computed(() => `rgb(${shown.value.rgb.map(Math.round).join(' ')})`)
</script>

<template>
  <svg :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" aria-hidden="true">
    <!-- 넓고 옅은 선을 겹쳐 빛 번짐을 흉내 낸다. 매 프레임 바뀌어서 blur 필터보다 가볍다. -->
    <path :d="path" class="edge" stroke-width="6" />
    <path :d="path" :stroke="stroke" stroke-width="7" opacity="0.14" />
    <path :d="path" :stroke="stroke" stroke-width="4" opacity="0.25" />
    <path :d="path" :stroke="stroke" stroke-width="1.8" />
  </svg>
</template>

<style scoped>
svg {
  display: block;
  overflow: visible;
}
path {
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.edge {
  stroke: var(--bg);
  opacity: 0.55;
}
</style>
