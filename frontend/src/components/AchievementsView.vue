<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_REWARDS, ACHIEVEMENTS, type AchievementCategory, type AchievementInfo } from '../achievements/achievements'
import { api, ApiError } from '../api/client'
import type { AchievementData } from '../api/types'
import AchievementName from './AchievementName.vue'
import AchievementReward from './AchievementReward.vue'
import ConsolePanel from './ConsolePanel.vue'

const emit = defineEmits<{ close: [] }>()

const data = shallowRef<AchievementData | null>(null)
const category = ref<AchievementCategory>('tutorial')
const error = ref<string | null>(null)

const isDone = (a: AchievementInfo) => data.value !== null && a.id in data.value.unlocked
const isSecret = (a: AchievementInfo) => a.hidden && !isDone(a)
const doneIn = (id: AchievementCategory) => ACHIEVEMENTS.filter((a) => a.category === id && isDone(a)).length
const totalIn = (id: AchievementCategory) => ACHIEVEMENTS.filter((a) => a.category === id).length
const rows = computed(() => ACHIEVEMENTS.filter((a) => a.category === category.value))
const doneCount = computed(() => ACHIEVEMENTS.filter(isDone).length)

function status(a: AchievementInfo): string {
  if (!data.value) return ''
  if (isDone(a)) {
    const at = new Date(data.value.unlocked[a.id]!)
    return `${at.getFullYear()}. ${at.getMonth() + 1}. ${at.getDate()}.`
  }
  if (a.pending) return '준비 중'
  if (a.energies) return `${data.value.energies} / ${a.energies}`
  if (a.crystals) return `${data.value.collected} / ${a.crystals}`
  return ''
}

async function load() {
  error.value = null
  try {
    data.value = await api.achievements()
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '서버에 연결할 수 없습니다.'
  }
}
onMounted(load)
</script>

<template>
  <ConsolePanel title="업적" @close="emit('close')">
    <template #balance>
      <b>{{ data ? doneCount : '-' }}</b>
      <span class="total">/ {{ ACHIEVEMENTS.length }}</span>
    </template>

    <nav role="tablist" aria-label="업적 종류">
      <button
        v-for="c in ACHIEVEMENT_CATEGORIES"
        :key="c.id"
        role="tab"
        :aria-selected="category === c.id"
        :class="{ on: category === c.id }"
        @click="category = c.id"
      >
        {{ c.name }}
        <span v-if="data" class="count">{{ doneIn(c.id) }}/{{ totalIn(c.id) }}</span>
      </button>
    </nav>

    <ul role="tabpanel">
      <li v-for="a in rows" :key="a.id" :class="{ done: isDone(a) }">
        <span class="mark" role="img" :aria-label="isDone(a) ? '달성' : '미달성'" />
        <div>
          <h3><AchievementName :name="isSecret(a) ? '???' : a.name" /></h3>
          <p>{{ isSecret(a) ? '숨겨진 업적' : a.description }}</p>
        </div>
        <div class="side">
          <AchievementReward :reward="ACHIEVEMENT_REWARDS[a.category]" />
          <span v-if="status(a)">{{ status(a) }}</span>
        </div>
      </li>
    </ul>

    <p v-if="error" class="error" role="alert">{{ error }} <button @click="load">다시 시도</button></p>
  </ConsolePanel>
</template>

<style scoped>
button {
  border: none;
  background: none;
  color: inherit;
}
.total {
  color: var(--float-muted);
  font-size: 14px;
}
nav {
  display: flex;
  gap: 4px;
  margin: 8px 0 8px;
  border-bottom: 1px solid rgba(62, 240, 255, 0.22);
}
nav button {
  margin-bottom: -1px;
  padding: 10px 18px;
  border-bottom: 2px solid transparent;
  color: var(--float-muted);
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
}
nav button.on {
  border-color: var(--neon);
  color: #fff;
}
.count {
  margin-left: 4px;
  color: var(--float-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
ul {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  touch-action: pan-y;
  overscroll-behavior: contain;
  list-style: none;
  scrollbar-width: none; /* 스크롤은 되지만 막대는 보이지 않게 */
}
ul::-webkit-scrollbar {
  display: none;
}
li {
  display: grid;
  grid-template-columns: 12px minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  padding: 13px 8px;
  border-bottom: 1px solid rgba(140, 130, 190, 0.16);
}
h3 {
  margin: 0;
  color: var(--float-muted);
  font-size: 15px;
}
li p {
  margin: 3px 0 0;
  color: var(--float-muted);
  font-size: 12.5px;
  line-height: 1.5;
  word-break: keep-all;
}
.done h3 {
  color: #fff;
}
/* 달성하면 빈 고리가 빛나는 점으로 채워진다 */
.mark {
  width: 10px;
  height: 10px;
  border: 1.5px solid var(--muted);
  border-radius: 50%;
}
.done .mark {
  border-color: #ffd84f;
  background: #ffd84f;
  box-shadow: 0 0 10px #ffd84f;
}
.side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  color: var(--float-muted);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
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
.error button {
  text-decoration: underline;
}
@media (max-width: 520px) {
  nav button {
    padding: 10px 9px;
  }
  li {
    gap: 12px;
    padding: 12px 2px;
  }
}
</style>
