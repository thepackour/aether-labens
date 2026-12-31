<script setup lang="ts">
import { computed, onMounted, shallowRef, ref } from 'vue'
import { api, ApiError } from '../api/client'
import type { RankEntry, RankingData } from '../api/types'
import { atomOf } from '../game/atom'
import { colorOf, Palette } from '../game/palette'
import ConsolePanel from './ConsolePanel.vue'

const emit = defineEmits<{ close: [] }>()

const data = shallowRef<RankingData | null>(null)
const error = ref<string | null>(null)

/** 목록 밖에 있는 내 줄. 목록 아래에 따로 보여 준다. */
const below = computed(() => {
  const d = data.value
  return d?.me && !d.top.some((e) => e.mine) ? d.me : null
})
const rows = computed<RankEntry[]>(() => [...(data.value?.top ?? []), ...(below.value ? [below.value] : [])])
const color = (e: RankEntry) => `#${colorOf(Palette.players, e.colorIndex).toString(16).padStart(6, '0')}`

async function load() {
  error.value = null
  try {
    data.value = await api.ranking()
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '서버에 연결할 수 없습니다.'
  }
}
onMounted(load)
</script>

<template>
  <ConsolePanel title="순위" @close="emit('close')">
    <template #balance>
      <span class="muted">내 순위</span>
      <b>{{ data?.me?.rank ?? '-' }}</b>
      <span v-if="data" class="muted">/ {{ data.total }}</span>
    </template>

    <p class="rule">원소 높은 순, 같으면 지금까지 모은 결정 많은 순</p>

    <ol>
      <li v-for="(e, i) in rows" :key="i" :class="{ mine: e.mine, apart: e === below }" :aria-current="e.mine || undefined">
        <span class="rank" :class="{ high: e.rank <= 3 }">{{ e.rank }}</span>
        <b class="symbol" :style="{ color: color(e) }" :title="atomOf(e.element).name">{{ atomOf(e.element).symbol }}</b>
        <span class="name">{{ e.name }}</span>
        <span class="earned">
          <span class="diamond" role="img" aria-label="지금까지 모은 에테르 결정" />{{ e.earned.toLocaleString('ko-KR') }}
        </span>
      </li>
    </ol>

    <p v-if="data && !data.me" class="rule">에테르 결정을 모으면 순위에 오릅니다.</p>
    <p v-if="error" class="error" role="alert">{{ error }} <button @click="load">다시 시도</button></p>
  </ConsolePanel>
</template>

<style scoped>
.muted {
  color: var(--float-muted);
  font-size: 14px;
}
.rule {
  margin: 8px 0;
  color: var(--float-muted);
  font-size: 12.5px;
  word-break: keep-all;
}
ol {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0;
  border-top: 1px solid rgba(62, 240, 255, 0.22);
  overflow-y: auto;
  touch-action: pan-y;
  overscroll-behavior: contain;
  list-style: none;
  scrollbar-width: none; /* 스크롤은 되지만 막대는 보이지 않게 */
}
ol::-webkit-scrollbar {
  display: none;
}
li {
  display: grid;
  grid-template-columns: 40px 32px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 11px 8px;
  border-bottom: 1px solid rgba(140, 130, 190, 0.16);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.rank {
  color: var(--float-muted);
  text-align: right;
}
.high {
  color: #ffd84f;
  font-weight: 700;
}
.symbol {
  font-size: 16px;
  text-align: center;
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.earned {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.diamond {
  width: 7px;
  height: 7px;
  background: #c7a6ff;
  transform: rotate(45deg);
  box-shadow: 0 0 6px #c7a6ff;
}
/* 내 줄은 스크롤해도 창 위나 아래 끝에 붙어 늘 보인다 */
.mine {
  position: sticky;
  top: 0;
  bottom: 0;
  z-index: 1; /* 지나가는 줄의 마름모가 비치지 않게 */
  background: #14253f;
  box-shadow: inset 2px 0 var(--neon);
  color: #fff;
  font-weight: 700;
}
.apart {
  border-top: 1px solid rgba(62, 240, 255, 0.22);
}
button {
  border: none;
  background: none;
  color: inherit;
  text-decoration: underline;
}
button:focus-visible {
  outline: 2px solid var(--neon);
  outline-offset: -2px;
}
.error {
  margin: 12px 0 0;
  color: #ff6b9a;
  font-size: 12.5px;
}
@media (max-width: 520px) {
  li {
    grid-template-columns: 30px 28px minmax(0, 1fr) auto;
    gap: 10px;
    padding: 11px 4px;
  }
}
</style>
