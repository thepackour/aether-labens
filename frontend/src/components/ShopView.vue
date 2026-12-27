<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { api, ApiError, type ShopApi } from '../api/client'
import type { MyPlayer, ShopData, ShopOffer } from '../api/types'
import { CATEGORIES, ITEMS, type CategoryId, type ItemInfo } from '../shop/items'
import ConsolePanel from './ConsolePanel.vue'
import DarkEnergyCard from './DarkEnergyCard.vue'
import EnergyWave from './EnergyWave.vue'
import FusionPanel from './FusionPanel.vue'

/** mapChunks: 상점을 보는 동안 맵이 넓어지면 가격과 모금함을 다시 받는다 */
const props = defineProps<{ start: CategoryId; mapChunks: number; source?: ShopApi }>()
const emit = defineEmits<{ close: []; link: []; bought: [me: MyPlayer]; fused: [me: MyPlayer]; category: [id: CategoryId] }>()

const source = props.source ?? api

const shop = shallowRef<ShopData | null>(null)
const category = ref<CategoryId>(props.start)
watch(category, (id) => emit('category', id))
const buying = ref<string | null>(null)
/** 방금 산 상품. 카드가 한 번 빛난다. */
const justBought = ref<string | null>(null)
const error = ref<string | null>(null)

const cards = computed(() =>
  ITEMS.filter((i) => i.category === category.value).map((info) => ({
    info,
    offer: shop.value?.offers.find((o) => o.id === info.id),
  })),
)
const crystals = computed(() => shop.value?.me.crystals ?? 0)

const isFull = (o: ShopOffer) => o.max !== null && o.owned >= o.max

function ownedLabel(info: ItemInfo, o: ShopOffer): string {
  if (o.max !== null) return `${o.owned} / ${o.max}`
  if (info.id === 'gamma') return `+${o.owned}회`
  return `보유 ${o.owned}`
}

/** 살 수 없는 까닭. 살 수 있으면 null */
function blocked(o: ShopOffer): string | null {
  if (!o.onSale) return '준비 중'
  if (o.max === 0) return '필요 없음'
  if (isFull(o)) return o.id === 'electron' ? '최대 보유' : '다 모음'
  return null
}

async function load() {
  error.value = null
  try {
    shop.value = await source.shop()
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '서버에 연결할 수 없습니다.'
  }
}

async function buy(id: string) {
  if (buying.value) return
  buying.value = id
  error.value = null
  justBought.value = null
  try {
    shop.value = await source.buy(id)
    justBought.value = id
    emit('bought', shop.value.me)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '서버에 연결할 수 없습니다.'
  } finally {
    buying.value = null
  }
}

async function fuse() {
  if (buying.value) return
  buying.value = 'fusion'
  error.value = null
  try {
    emit('fused', (await source.fuse()).me)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '서버에 연결할 수 없습니다.'
  } finally {
    buying.value = null
  }
}

onMounted(load)
watch(() => props.mapChunks, load)
</script>

<template>
  <ConsolePanel title="상점" @close="emit('close')">
    <template #balance>
      <span class="diamond" role="img" aria-label="에테르 결정" />
      <b title="에테르 결정">{{ shop ? crystals : '-' }}</b>
    </template>

    <nav role="tablist" aria-label="상품 종류">
      <button
        v-for="c in CATEGORIES"
        :key="c.id"
        role="tab"
        :data-guide="`tab-${c.id}`"
        :aria-selected="category === c.id"
        :class="{ on: category === c.id }"
        @click="category = c.id"
      >
        {{ c.name }}
      </button>
    </nav>

    <FusionPanel v-if="category === 'particle' && shop" :shop="shop" :busy="buying !== null" @fuse="fuse" />

    <div class="shelf" role="tabpanel">
      <template v-if="category === 'expansion'">
        <DarkEnergyCard
          v-if="shop"
          :expansion="shop.expansion"
          :crystals="crystals"
          :buying="buying !== null"
          :bought="justBought === 'darkenergy'"
          @buy="buy('darkenergy')"
          @link="emit('link')"
        />
      </template>
      <article
        v-for="{ info, offer } in cards"
        v-else
        :key="info.id"
        :data-guide="`item-${info.id}`"
        class="card"
        :class="{ locked: offer && !offer.onSale, bought: justBought === info.id }"
        :style="{ '--c': info.color }"
      >
        <div class="visual">
          <EnergyWave v-if="info.waves" class="wave" preserveAspectRatio="none" :waves="info.waves" :color="info.color" :width="230" :height="64" />
          <!-- 핵자는 게임 안 원자핵처럼 빛나는 공으로 그린다 -->
          <svg v-else-if="info.id !== 'electron'" class="nucleon" width="180" height="70" viewBox="-90 -35 180 70" aria-hidden="true">
            <circle r="30" class="halo" />
            <circle r="17" class="ball" />
            <circle cx="-5" cy="-6" r="5.5" class="shine" />
          </svg>
          <!-- 전자는 파장 대신 게임 안 모습처럼 궤도를 도는 점으로 그린다 -->
          <svg v-else class="orbit" width="180" height="70" viewBox="-90 -35 180 70" aria-hidden="true">
            <g v-for="tilt in [-14, 14]" :key="tilt" :transform="`rotate(${tilt})`">
              <ellipse rx="78" ry="20" />
              <circle :cx="tilt < 0 ? 55 : -55" :cy="tilt < 0 ? -14.2 : 14.2" r="8" class="halo" />
              <circle :cx="tilt < 0 ? 55 : -55" :cy="tilt < 0 ? -14.2 : 14.2" r="3.5" />
            </g>
          </svg>
        </div>
        <div class="title">
          <h3>{{ info.name }}</h3>
          <span v-if="offer?.onSale" class="owned">{{ ownedLabel(info, offer) }}</span>
        </div>
        <p>{{ info.description }}</p>
        <button
          v-if="offer"
          class="buy"
          :disabled="blocked(offer) !== null || crystals < offer.price || buying !== null"
          :aria-label="blocked(offer) ? `${info.name}, ${blocked(offer)}` : `${info.name} 구매, 에테르 결정 ${offer.price}개`"
          @click="buy(info.id)"
        >
          <span v-if="blocked(offer)">{{ blocked(offer) }}</span>
          <template v-else><span class="diamond" /><b>{{ offer.price }}</b></template>
        </button>
      </article>
    </div>

    <p class="status" role="status" :class="{ error }">
      <template v-if="error">{{ error }} <button v-if="!shop" @click="load">다시 시도</button></template>
      <template v-else-if="category === 'energy'">산 에너지는 게임 화면 오른쪽 아래에서 골라 쓴다.</template>
    </p>
  </ConsolePanel>
</template>

<style scoped>
.diamond {
  display: inline-block;
  width: 9px;
  height: 9px;
  background: #c7a6ff;
  transform: rotate(45deg);
  box-shadow: 0 0 8px #c7a6ff;
}
button {
  border: none;
  background: none;
  color: inherit;
}
nav {
  display: flex;
  gap: 4px;
  margin: 8px 0 16px;
  border-bottom: 1px solid rgba(62, 240, 255, 0.22);
}
nav button {
  margin-bottom: -1px;
  padding: 10px 18px;
  border-bottom: 2px solid transparent;
  color: var(--float-muted);
  font-size: 14px;
  font-weight: 700;
}
nav button.on {
  border-color: var(--neon);
  color: #fff;
}
.shelf {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
  min-height: 0;
  overflow-y: auto;
  touch-action: pan-y;
  overscroll-behavior: contain;
  flex: 1;
  align-content: start;
}
.card {
  --cut: 12px;
  display: flex;
  flex-direction: column;
  padding: 0 14px 14px;
  clip-path: polygon(0 0, calc(100% - var(--cut)) 0, 100% var(--cut), 100% 100%, var(--cut) 100%, 0 calc(100% - var(--cut)));
  background:
    linear-gradient(var(--c), var(--c)) 0 0 / 28px 2px no-repeat,
    linear-gradient(180deg, color-mix(in srgb, var(--c) 13%, transparent), transparent 55%),
    rgba(120, 110, 200, 0.1);
}
.visual {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  height: 92px;
  overflow: hidden;
}
.visual > svg {
  width: 100%;
}
.wave :deep(path) {
  vector-effect: non-scaling-stroke;
}
.nucleon .halo {
  fill: var(--c);
  opacity: 0.16;
}
.nucleon .ball {
  fill: var(--c);
}
.nucleon .shine {
  fill: #fff;
  opacity: 0.5;
}
.orbit ellipse {
  fill: none;
  stroke: var(--c);
  stroke-width: 1.2;
  opacity: 0.45;
}
.orbit circle {
  fill: #f2fdff;
}
.orbit .halo {
  fill: var(--c);
  opacity: 0.35;
}
.title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
h3 {
  margin: 0;
  font-size: 15px;
  color: #fff;
}
.owned {
  color: var(--c);
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.card p {
  flex: 1;
  margin: 6px 0 12px;
  color: var(--float-muted);
  font-size: 12.5px;
  line-height: 1.55;
  word-break: keep-all;
}
.buy {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  min-height: 40px;
  background: color-mix(in srgb, var(--c) 18%, transparent);
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
  transition: background 0.15s;
}
.buy:hover:not(:disabled) {
  background: color-mix(in srgb, var(--c) 36%, transparent);
}
.buy:disabled {
  background: rgba(140, 130, 190, 0.1);
  color: var(--muted);
  cursor: default;
}
.buy:disabled .diamond {
  opacity: 0.45;
  box-shadow: none;
}
.locked .visual {
  opacity: 0.45;
}
.bought {
  animation: bought 0.7s ease-out;
}
@keyframes bought {
  0% {
    filter: brightness(2);
  }
  100% {
    filter: none;
  }
}
button:focus-visible {
  outline: 2px solid var(--neon);
  outline-offset: -2px;
}
.status {
  min-height: 20px;
  margin: 12px 0 0;
  color: var(--float-muted);
  font-size: 12.5px;
}
.status.error {
  color: #ff6b9a;
}
.status button {
  text-decoration: underline;
}
@media (max-width: 520px) {
  /* 휴대폰에서는 한 줄에 하나씩, 그림을 왼쪽에 둔다 */
  .shelf {
    grid-template-columns: 1fr;
  }
  .card {
    display: grid;
    grid-template-columns: 76px 1fr;
    column-gap: 12px;
    padding: 12px;
  }
  .visual {
    grid-row: 1 / 4;
    height: auto;
  }
  .card p {
    margin: 4px 0 10px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .bought {
    animation: none;
  }
}
</style>
