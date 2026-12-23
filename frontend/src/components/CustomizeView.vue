<script setup lang="ts">
import { computed, ref } from 'vue'
import { api, ApiError } from '../api/client'
import type { MyPlayer } from '../api/types'
import { ELECTRON_COLOR, NEUTRON_COLOR } from '../game/AtomView'
import { LOOK_COLORS, LOOK_EFFECTS, LOOK_TRAILS, lookCost, sameLook, type LookSlot } from '../game/look'
import { colorOf, Palette } from '../game/palette'
import AtomPreview from './AtomPreview.vue'
import ConsolePanel from './ConsolePanel.vue'

/** 가시광선 에너지를 재화처럼 써서 캐릭터를 꾸민다. 고르는 동안은 미리보기만 바뀌고, 적용할 때 쓴다. */
const props = defineProps<{ me: MyPlayer }>()
const emit = defineEmits<{ close: []; shop: []; applied: [me: MyPlayer] }>()

const baseColor = colorOf(Palette.players, props.me.colorIndex)

/** 꾸밀 곳. 색을 고르는 곳은 기본색을, 종류를 고르는 곳은 이름 목록을 가진다(첫 번째가 기본). */
const SLOTS: { id: LookSlot; name: string; color?: number; kinds?: string[] }[] = [
  { id: 'proton', name: '양성자', color: baseColor },
  { id: 'neutron', name: '중성자', color: NEUTRON_COLOR },
  { id: 'electron', name: '전자', color: ELECTRON_COLOR },
  { id: 'orbit', name: '궤도', color: ELECTRON_COLOR },
  { id: 'effect', name: '이펙트', kinds: ['없음', ...LOOK_EFFECTS] },
  { id: 'trail', name: '이동', kinds: ['기본', ...LOOK_TRAILS] },
]

const slot = ref(SLOTS[0]!)
const draft = ref({ ...props.me.look })
const busy = ref(false)
const error = ref<string | null>(null)

const owned = computed(() => props.me.energy.visible ?? 0)
const cost = computed(() => lookCost(props.me.look, draft.value))
const changed = computed(() => !sameLook(props.me.look, draft.value))
const needsElectron = computed(() => ['electron', 'orbit'].includes(slot.value.id) && props.me.electrons === 0)
const swatches = computed(() => [{ name: '기본', value: slot.value.color ?? 0 }, ...LOOK_COLORS])

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`

function pick(index: number) {
  draft.value = { ...draft.value, [slot.value.id]: index }
  error.value = null
}

async function apply() {
  if (busy.value) return
  busy.value = true
  error.value = null
  try {
    emit('applied', await api.restyle(draft.value))
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '서버에 연결할 수 없습니다.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ConsolePanel title="꾸미기" @close="emit('close')">
    <template #balance>
      <span class="visible">가시광선</span>
      <b>{{ owned }}</b>
    </template>

    <div class="body">
      <AtomPreview class="stage" :color="baseColor" :element="me.element" :electrons="me.electrons" :look="draft" :moving="slot.id === 'trail'" />

      <div class="controls">
        <nav role="tablist" aria-label="꾸밀 곳">
          <button
            v-for="s in SLOTS"
            :key="s.id"
            role="tab"
            :aria-selected="slot.id === s.id"
            :class="{ on: slot.id === s.id }"
            @click="slot = s"
          >
            {{ s.name }}
          </button>
        </nav>

        <div class="choices" role="tabpanel">
          <div v-if="slot.kinds" class="effects" role="radiogroup" :aria-label="slot.name">
            <button
              v-for="(name, i) in slot.kinds"
              :key="name"
              role="radio"
              :aria-checked="draft[slot.id] === i"
              @click="pick(i)"
            >
              {{ name }}
            </button>
          </div>
          <div v-else class="swatches" role="radiogroup" aria-label="색">
            <button
              v-for="(c, i) in swatches"
              :key="c.name"
              role="radio"
              :aria-checked="draft[slot.id] === i"
              :aria-label="c.name"
              :title="c.name"
              :style="{ '--c': css(c.value) }"
              @click="pick(i)"
            >
              <span v-if="i === 0">기본</span>
            </button>
          </div>
          <p v-if="needsElectron">전자를 사면 보인다.</p>
        </div>

        <footer>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <p v-else-if="cost > owned">
            가시광선이 {{ cost - owned }}개 모자라다.
            <button class="link" @click="emit('shop')">상점으로</button>
          </p>
          <p v-else>바꾸는 곳마다 1개를 쓴다. 기본으로 되돌리는 것은 공짜다.</p>
          <button class="apply" :disabled="!changed || cost > owned || busy" @click="apply">
            적용<template v-if="cost"> · 가시광선 {{ cost }}</template>
          </button>
        </footer>
      </div>
    </div>
  </ConsolePanel>
</template>

<style scoped>
button {
  border: none;
  background: none;
  color: inherit;
  font-weight: 700;
}
button:focus-visible {
  outline: 2px solid var(--neon);
  outline-offset: 2px;
}
.visible {
  color: #7dff9b;
  font-size: 13px;
  font-weight: 700;
}
.body {
  flex: 1;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 24px;
  min-height: 0;
  margin-top: 16px;
}
.stage {
  place-self: center;
}
.controls {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
nav {
  display: flex;
  flex-shrink: 0;
  border-bottom: 1px solid rgba(62, 240, 255, 0.22);
}
nav button {
  margin-bottom: -1px;
  padding: 10px 14px;
  border-bottom: 2px solid transparent;
  color: var(--float-muted);
  font-size: 14px;
  white-space: nowrap;
}
nav button.on {
  border-color: var(--neon);
  color: #fff;
}
.choices {
  flex: 1;
  min-height: 0;
  padding: 20px 6px;
  overflow-y: auto;
  touch-action: pan-y;
}
.swatches {
  display: grid;
  grid-template-columns: repeat(auto-fill, 48px);
  gap: 12px;
}
.swatches button {
  width: 48px;
  height: 48px;
  padding: 0;
  border-radius: 50%;
  background:
    radial-gradient(circle at 34% 30%, rgba(255, 255, 255, 0.6), transparent 32%),
    var(--c);
  color: #0a0419;
  font-size: 12px;
}
.swatches [aria-checked='true'] {
  box-shadow:
    0 0 0 3px #0a0419,
    0 0 0 5px #fff;
}
.effects {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 10px;
}
.effects button,
.apply {
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
  font-size: 14px;
}
.effects button {
  min-height: 48px;
  background: rgba(120, 110, 200, 0.16);
}
.effects [aria-checked='true'] {
  background: rgba(125, 255, 155, 0.3);
  color: #fff;
}
p {
  margin: 0;
  color: var(--float-muted);
  font-size: 12.5px;
  line-height: 1.55;
  word-break: keep-all;
}
.choices p {
  margin-top: 16px;
}
.error {
  color: #ff6b9a;
}
footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}
.link {
  padding: 6px;
  color: #c7a6ff;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.apply {
  min-height: 44px;
  margin-left: auto;
  padding: 0 24px;
  background: rgba(125, 255, 155, 0.28);
  color: #fff;
}
.apply:hover:not(:disabled) {
  background: rgba(125, 255, 155, 0.42);
}
.apply:disabled {
  background: rgba(140, 130, 190, 0.1);
  color: var(--muted);
  cursor: default;
}
@media (max-width: 760px) {
  .body {
    grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
    gap: 4px;
    margin-top: 0;
  }
  nav button {
    flex: 1;
    padding: 10px 0;
    font-size: 13px;
  }
}
</style>
