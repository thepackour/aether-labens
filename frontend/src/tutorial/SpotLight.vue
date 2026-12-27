<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import GuideText from './GuideText.vue'

/**
 * data-guide 가 targets 인 요소만 남기고 화면을 어둡게 덮는다. 구멍 밖은 눌리지 않는다.
 * confirm 이면 구멍 안도 막고, 아무 데나 누르면 넘어간다.
 */
const props = defineProps<{ targets: string[]; text: string; confirm?: boolean }>()
const emit = defineEmits<{ confirm: [] }>()

interface Box {
  x: number
  y: number
  w: number
  h: number
}

const PAD = 6
const root = ref<HTMLElement | null>(null)
const label = ref<HTMLElement | null>(null)
const boxes = ref<Box[]>([])
const clip = ref('none')
const labelAt = ref({ x: 0, y: 0 })
let frame = 0
let last = ''

const find = (id: string) => root.value?.parentElement?.querySelector<HTMLElement>(`[data-guide="${id}"]`)

function measure() {
  frame = requestAnimationFrame(measure)
  if (!root.value || !label.value) return
  const [width, height] = [root.value.clientWidth, root.value.clientHeight]
  const next = props.targets.flatMap((id) => {
    const r = find(id)?.getBoundingClientRect()
    return r ? [{ x: r.x - PAD, y: r.y - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 }] : []
  })
  const [lw, lh] = [label.value.offsetWidth, label.value.offsetHeight]
  const key = JSON.stringify([next, width, height, lw, lh])
  if (key === last) return
  last = key
  boxes.value = next
  const holes = next.map((b) => `M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}z`).join('')
  clip.value = `path(evenodd, "M0 0H${width}V${height}H0z${holes}")`
  if (!next.length) return
  const left = Math.min(...next.map((b) => b.x))
  const right = Math.max(...next.map((b) => b.x + b.w))
  const top = Math.min(...next.map((b) => b.y))
  const bottom = Math.max(...next.map((b) => b.y + b.h))
  const clamp = (v: number, max: number) => Math.max(12, Math.min(v, max - 12))
  // 아래에 자리가 없으면 위에 둔다
  const below = bottom + 14 + lh <= height - 12
  labelAt.value = {
    x: clamp((left + right) / 2 - lw / 2, width - lw),
    y: clamp(below ? bottom + 14 : top - 14 - lh, height - lh),
  }
}

onMounted(measure)
onBeforeUnmount(() => cancelAnimationFrame(frame))
// 작은 화면에서는 안내할 상품이 스크롤 밖에 있을 수 있다
watch(
  () => props.targets.join(),
  () => void nextTick(() => find(props.targets[0])?.scrollIntoView({ block: 'nearest' })),
  { immediate: true, flush: 'post' },
)
</script>

<template>
  <div ref="root" class="spot">
    <div class="dim" :style="{ clipPath: clip }" />
    <button v-if="confirm" class="catch" aria-label="계속" @click="emit('confirm')" />
    <div
      v-for="(b, i) in boxes"
      :key="i"
      class="ring"
      :style="{ transform: `translate(${b.x}px, ${b.y}px)`, width: `${b.w}px`, height: `${b.h}px` }"
    />
    <div ref="label" class="label" role="status" :style="{ transform: `translate(${labelAt.x}px, ${labelAt.y}px)` }">
      <GuideText :text="text" />
      <small v-if="confirm">화면을 눌러 계속</small>
    </div>
  </div>
</template>

<style scoped>
.spot {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.dim {
  position: absolute;
  inset: 0;
  background: rgba(3, 1, 8, 0.72);
  pointer-events: auto;
}
.catch {
  position: absolute;
  inset: 0;
  border: none;
  background: none;
  pointer-events: auto;
  outline: none;
}
.ring {
  position: absolute;
  top: 0;
  left: 0;
  border: 1.5px solid #e9a8ff;
  animation: glow 1.6s ease-in-out infinite;
}
@keyframes glow {
  0%,
  100% {
    border-color: #c9a2ff;
    box-shadow: 0 0 8px rgba(190, 140, 255, 0.5);
  }
  50% {
    border-color: #ff9fe6;
    box-shadow: 0 0 22px rgba(255, 130, 225, 0.95);
  }
}
.label {
  position: absolute;
  top: 0;
  left: 0;
  max-width: min(340px, calc(100% - 24px));
  text-align: center;
}
small {
  display: block;
  margin-top: 6px;
  color: var(--float-muted);
  font-size: 12px;
  text-shadow: var(--float-shadow);
}
@media (prefers-reduced-motion: reduce) {
  .ring {
    animation: none;
  }
}
</style>
