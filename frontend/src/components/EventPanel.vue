<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { MyPlayer } from '../api/types'
import { kindName, kindRule, resultOf, rewardText, wayTo, wayToTarget, type ZoneEvent } from '../game/zoneEvent'

/** 구역 이벤트 안내: 남은 시간, 규칙, 구역이나 목표로 가는 방향, 베팅, 순위와 보상. */
const props = defineProps<{ event: ZoneEvent; me: MyPlayer }>()
const emit = defineEmits<{ bet: [moves: number, crystals: number] }>()

const RANKS = 3

const now = ref(performance.now())
let clock: number | undefined
onMounted(() => (clock = window.setInterval(() => (now.value = performance.now()), 250)))
onBeforeUnmount(() => window.clearInterval(clock))

const seconds = computed(() => Math.max(0, Math.ceil((props.event.endsAt - now.value) / 1000)))
const status = computed(() => {
  switch (props.event.phase) {
    case 'gathering': return `${seconds.value}초 후 시작`
    case 'betting': return `베팅 마감까지 ${seconds.value}초`
    case 'running': return `${seconds.value}초 남음`
    case 'ended': return '종료'
    default: return '취소'
  }
})
const mine = computed(() => props.event.players.find((p) => p.id === props.me.id))
/** 모으는 동안과 구역 밖에서는 구역으로, 진행 중에는 목표 칸으로 가는 방향 */
const way = computed(() => {
  const { event, me } = props
  if (event.phase !== 'gathering' && !mine.value) return null
  const zone = wayTo(event, me)
  if (zone) return { ...zone, to: '구역' }
  const target = event.phase === 'running' && !mine.value?.done ? wayToTarget(event, me) : null
  return target && { ...target, to: event.kind === 'coop' ? '발판' : '목표' }
})
const ranking = computed(() =>
  props.event.kind === 'coop'
    ? [] // 모두 같은 보상을 받아 순위가 없다
    : props.event.players
        .map((p, i) => ({ ...p, rank: i + 1 }))
        .filter((p, i) => i < RANKS || p.id === props.me.id),
)
const reward = computed(() => mine.value && rewardText(props.event.kind, mine.value))

/** 서버가 알려 주기 전에도 누른 만큼 바로 보이게 따로 든다 */
const stake = ref({ moves: mine.value?.stake ?? 0, crystals: mine.value?.crystalStake ?? 0 })
const stakeRows = computed(() => [
  { key: 'moves' as const, name: '블록 이동', unit: '회', step: 1, max: Math.min(props.event.maxStake, props.me.colorMovesLeft) },
  { key: 'crystals' as const, name: '에테르 결정', unit: '개', step: props.event.crystalUnit, max: Math.min(props.event.maxCrystalStake, props.me.crystals) },
])
function changeStake(key: 'moves' | 'crystals', by: number) {
  stake.value[key] += by
  emit('bet', stake.value.moves, stake.value.crystals)
}
</script>

<template>
  <div class="event">
    <div class="title">
      <b>{{ kindName(event.kind) }}</b>
      <span>{{ status }}</span>
    </div>

    <template v-if="event.phase === 'gathering'">
      <div class="line">{{ kindRule(event.kind) }}</div>
      <div class="line">
        <span>모인 사람 {{ event.gathered }}명<template v-if="event.minPlayers > 1"> ({{ event.minPlayers }}명부터)</template></span>
        <span v-if="!way" class="in">구역 안</span>
      </div>
    </template>
    <div v-else-if="event.phase === 'cancelled'" class="line">
      {{ event.players.length ? '베팅한 사람이 모자라다.' : '모인 사람이 없다.' }}
    </div>
    <div v-else-if="event.phase !== 'ended' && !mine" class="line">모인 사람끼리 진행 중</div>
    <template v-else-if="event.phase === 'betting'">
      <div v-for="row in stakeRows" :key="row.key" class="line stake">
        <span>{{ row.name }}</span>
        <button :aria-label="`${row.name} 줄이기`" :disabled="stake[row.key] <= 0" @click="changeStake(row.key, -row.step)">−</button>
        <b>{{ stake[row.key] }}{{ row.unit }}</b>
        <button :aria-label="`${row.name} 늘리기`" :disabled="stake[row.key] + row.step > row.max" @click="changeStake(row.key, row.step)">+</button>
      </div>
    </template>

    <div v-if="way" class="line way">
      <svg width="14" height="14" viewBox="-7 -7 14 14" :style="{ transform: `rotate(${way.angle}deg)` }" aria-hidden="true">
        <path d="M-5 0H5M1 -4L5 0L1 4" />
      </svg>
      {{ way.to }}까지 {{ way.distance }}칸
    </div>
    <div v-if="event.kind === 'coop' && (event.phase === 'running' || event.phase === 'ended')" class="line">
      성공 {{ event.round }} / {{ event.rounds }}
    </div>
    <ol v-if="event.phase !== 'cancelled' && ranking.length">
      <li v-for="p in ranking" :key="p.id" :class="{ mine: p.id === me.id }">
        <span>{{ p.rank }}</span>
        <span class="name">{{ p.name }}</span>
        <b>{{ resultOf(event.kind, p) }}</b>
      </li>
    </ol>
    <div v-if="reward" class="line reward">{{ reward }}</div>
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
.in,
.reward {
  color: #ff9a4a;
}
.stake {
  align-items: center;
  color: var(--text);
}
/* 글자는 작아도 누르기 쉽게 자리를 넓게 잡는다 */
.stake b {
  min-width: 2.6em;
  text-align: center;
}
.stake button {
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  background: none;
  color: #ff9a4a;
  font: inherit;
  font-size: 18px;
  text-shadow: inherit;
  cursor: pointer;
  pointer-events: auto;
}
.stake button:disabled {
  opacity: 0.35;
  cursor: default;
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: grid;
  grid-template-columns: 1.5em minmax(0, 10em) auto;
  column-gap: 6px;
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
