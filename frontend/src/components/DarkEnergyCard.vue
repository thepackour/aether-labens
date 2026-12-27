<script setup lang="ts">
import { computed } from 'vue'
import type { Expansion } from '../api/types'
import { itemInfo } from '../shop/items'

/** 모두가 하나씩 보태 맵을 넓히는 암흑 에너지. 지금 맵과 다음에 열릴 구역, 모인 양을 함께 보여 준다. */
const props = defineProps<{ expansion: Expansion; crystals: number; buying: boolean; bought: boolean }>()
defineEmits<{ buy: []; link: [] }>()

const info = itemInfo('darkenergy')
const CELL = 20

const cells = computed(() => {
  const { widthChunks: w, heightChunks: h, nextWidthChunks, nextHeightChunks } = props.expansion
  return Array.from({ length: nextWidthChunks * nextHeightChunks }, (_, i) => {
    const x = i % nextWidthChunks
    const y = Math.floor(i / nextWidthChunks)
    return { x: x * CELL, y: y * CELL, next: x >= w || y >= h }
  })
})
const viewBox = computed(
  () => `-2 -2 ${props.expansion.nextWidthChunks * CELL + 2} ${props.expansion.nextHeightChunks * CELL + 2}`,
)
const label = computed(() => (props.expansion.joined ? '이번 확장에 보탬' : null))
</script>

<template>
  <article class="dark" data-guide="item-darkenergy" :class="{ bought }" :style="{ '--c': info.color }">
    <svg
      class="map"
      :viewBox="viewBox"
      role="img"
      :aria-label="`지금 맵 ${expansion.widthChunks}×${expansion.heightChunks} 구역, 다음 ${expansion.nextWidthChunks}×${expansion.nextHeightChunks} 구역`"
    >
      <rect
        v-for="c in cells"
        :key="`${c.x},${c.y}`"
        :x="c.x"
        :y="c.y"
        :width="CELL - 2"
        :height="CELL - 2"
        :class="{ next: c.next }"
      />
    </svg>
    <div class="body">
      <h3>{{ info.name }}</h3>
      <p>{{ info.description }}</p>
      <div class="fund">
        <div
          class="gauge"
          role="progressbar"
          aria-label="모인 암흑 에너지"
          aria-valuemin="0"
          :aria-valuenow="expansion.funded"
          :aria-valuemax="expansion.goal"
        >
          <span v-for="n in expansion.goal" :key="n" :class="{ on: n <= expansion.funded }" />
        </div>
        <b>{{ expansion.funded }} / {{ expansion.goal }}</b>
      </div>
      <button v-if="expansion.needsGoogle" class="buy" @click="$emit('link')">구글 계정 연결하고 사기</button>
      <button
        v-else
        class="buy"
        :disabled="label !== null || crystals < expansion.price || buying"
        :aria-label="label ?? `${info.name} 구매, 에테르 결정 ${expansion.price}개`"
        @click="$emit('buy')"
      >
        <span v-if="label">{{ label }}</span>
        <template v-else><span class="diamond" /><b>{{ expansion.price }}</b></template>
      </button>
    </div>
  </article>
</template>

<style scoped>
.dark {
  --cut: 12px;
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  align-items: center;
  gap: 28px;
  padding: 24px;
  clip-path: polygon(0 0, calc(100% - var(--cut)) 0, 100% var(--cut), 100% 100%, var(--cut) 100%, 0 calc(100% - var(--cut)));
  background:
    linear-gradient(var(--c), var(--c)) 0 0 / 28px 2px no-repeat,
    linear-gradient(180deg, color-mix(in srgb, var(--c) 13%, transparent), transparent 55%),
    rgba(120, 110, 200, 0.1);
}
.map {
  width: 100%;
  max-height: 200px;
}
.map rect {
  fill: color-mix(in srgb, var(--c) 30%, transparent);
  stroke: var(--c);
  stroke-width: 0.8;
}
.map .next {
  fill: none;
  stroke-dasharray: 2.5 2;
  animation: pulse 2.4s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.35;
  }
}
h3 {
  margin: 0;
  font-size: 17px;
  color: #fff;
}
p {
  margin: 8px 0 18px;
  color: var(--float-muted);
  font-size: 13px;
  line-height: 1.6;
  word-break: keep-all;
}
.fund {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 18px;
  color: var(--c);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.gauge {
  display: flex;
  flex: 1;
  gap: 4px;
}
.gauge span {
  flex: 1;
  height: 6px;
  background: rgba(255, 255, 255, 0.14);
  transition: background 0.4s, box-shadow 0.4s;
}
.gauge .on {
  background: var(--c);
  box-shadow: 0 0 10px color-mix(in srgb, var(--c) 70%, transparent);
}
.buy {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  width: 100%;
  min-height: 44px;
  border: none;
  background: color-mix(in srgb, var(--c) 22%, transparent);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
}
.buy:hover:not(:disabled) {
  background: color-mix(in srgb, var(--c) 40%, transparent);
}
.buy:disabled {
  background: rgba(140, 130, 190, 0.1);
  color: var(--muted);
  cursor: default;
}
.buy:focus-visible {
  outline: 2px solid var(--neon);
  outline-offset: -2px;
}
.diamond {
  width: 9px;
  height: 9px;
  background: #c7a6ff;
  transform: rotate(45deg);
  box-shadow: 0 0 8px #c7a6ff;
}
.buy:disabled .diamond {
  opacity: 0.45;
  box-shadow: none;
}
.bought {
  animation: bought 0.7s ease-out;
}
@keyframes bought {
  0% {
    filter: brightness(2);
  }
}
@media (max-width: 520px) {
  .dark {
    grid-template-columns: 1fr;
    gap: 18px;
    padding: 18px;
  }
  .map {
    max-height: 150px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .bought,
  .map .next {
    animation: none;
  }
}
</style>
