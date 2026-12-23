<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { MyPlayer } from '../api/types'
import { kindName, wayTo, type ZoneEvent } from '../game/zoneEvent'

/** 구역 이벤트 안내: 남은 시간, 모인 사람, 구역으로 가는 방향, 순위. */
const props = defineProps<{ event: ZoneEvent; me: MyPlayer }>()

const RANKS = 3

const now = ref(performance.now())
let clock: number | undefined
onMounted(() => (clock = window.setInterval(() => (now.value = performance.now()), 250)))
onBeforeUnmount(() => window.clearInterval(clock))

const seconds = computed(() => Math.max(0, Math.ceil((props.event.endsAt - now.value) / 1000)))
const way = computed(() => wayTo(props.event, props.me))
const myRank = computed(() => props.event.players.findIndex((p) => p.id === props.me.id))
const ranking = computed(() =>
  props.event.players
    .map((p, i) => ({ ...p, rank: i + 1 }))
    .filter((p, i) => i < RANKS || p.id === props.me.id),
)
</script>

<template>
  <div class="event">
    <div class="title">
      <b>{{ kindName(event.kind) }}</b>
      <span v-if="event.phase === 'gathering'">{{ seconds }}초 후 시작</span>
      <span v-else-if="event.phase === 'running'">{{ seconds }}초 남음</span>
      <span v-else-if="event.phase === 'ended'">종료</span>
      <span v-else>취소</span>
    </div>

    <div v-if="event.phase === 'gathering'" class="line">
      <span>모인 사람 {{ event.gathered }}명</span>
      <span v-if="way" class="way">
        <svg width="14" height="14" viewBox="-7 -7 14 14" :style="{ transform: `rotate(${way.angle}deg)` }" aria-hidden="true">
          <path d="M-5 0H5M1 -4L5 0L1 4" />
        </svg>
        구역까지 {{ way.distance }}칸
      </span>
      <span v-else class="in">구역 안</span>
    </div>
    <div v-else-if="event.phase === 'cancelled'" class="line">모인 사람이 없다.</div>
    <template v-else>
      <div v-if="event.phase === 'running' && myRank < 0" class="line">모인 사람끼리 진행 중</div>
      <div v-else-if="event.phase === 'running' && way" class="line">
      <span class="way">
        <svg width="14" height="14" viewBox="-7 -7 14 14" :style="{ transform: `rotate(${way.angle}deg)` }" aria-hidden="true">
          <path d="M-5 0H5M1 -4L5 0L1 4" />
        </svg>
        구역까지 {{ way.distance }}칸
      </span>
      </div>
      <ol>
        <li v-for="p in ranking" :key="p.id" :class="{ mine: p.id === me.id }">
          <span>{{ p.rank }}</span>
          <span class="name">{{ p.name }}</span>
          <b>{{ p.count }}</b>
        </li>
      </ol>
    </template>
  </div>
</template>

<style scoped>
.event {
  position: absolute;
  top: calc(max(12px, env(safe-area-inset-top)) + 48px);
  right: 12px;
  display: grid;
  justify-items: end;
  gap: 4px;
  pointer-events: none;
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  text-shadow: var(--float-shadow);
  font-variant-numeric: tabular-nums;
}
.title,
.line {
  display: flex;
  gap: 8px;
}
.title b {
  color: #ff9a4a;
}
.line {
  color: var(--float-muted);
}
.way {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text);
}
.way path {
  fill: none;
  stroke: #ff9a4a;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.way svg {
  overflow: visible;
  filter: drop-shadow(0 0 2px var(--bg)) drop-shadow(0 0 3px var(--bg));
}
.in {
  color: #ff9a4a;
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: grid;
  grid-template-columns: 1.5em minmax(0, 10em) 2.5em;
  color: var(--float-muted);
}
li b {
  text-align: right;
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mine {
  color: #fff;
}
@media (max-width: 560px) {
  /* 좁은 화면에서는 위쪽 표시가 두 줄이 된다 */
  .event {
    top: calc(max(12px, env(safe-area-inset-top)) + 68px);
  }
}
</style>
