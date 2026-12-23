<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { api, ApiError } from '../api/client'
import type { MyPlayer, ShopData, ShopOffer } from '../api/types'
import { CATEGORIES, ITEMS, type CategoryId, type ItemInfo } from '../shop/items'
import EnergyWave from './EnergyWave.vue'

const emit = defineEmits<{ close: []; bought: [me: MyPlayer] }>()

const shop = shallowRef<ShopData | null>(null)
const category = ref<CategoryId>('energy')
const buying = ref<string | null>(null)
/** 방금 산 상품. 카드가 한 번 빛난다. */
const justBought = ref<string | null>(null)
const error = ref<string | null>(null)
const root = ref<HTMLElement | null>(null)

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
  if (isFull(o)) return '최대 보유'
  return null
}

async function load() {
  error.value = null
  try {
    shop.value = await api.shop()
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
    shop.value = await api.buy(id)
    justBought.value = id
    emit('bought', shop.value.me)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '서버에 연결할 수 없습니다.'
  } finally {
    buying.value = null
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
}
onMounted(() => {
  window.addEventListener('keydown', onKey)
  root.value?.focus()
  void load()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <section ref="root" class="shop" role="dialog" aria-modal="true" aria-label="상점" tabindex="-1">
    <div class="console">
      <header>
        <h2>상점</h2>
        <div class="balance" title="에테르 결정">
          <span class="diamond" role="img" aria-label="에테르 결정" />
          <b>{{ shop ? crystals : '-' }}</b>
        </div>
        <button class="close" aria-label="상점 닫기" @click="emit('close')">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 2l12 12M14 2L2 14" /></svg>
        </button>
      </header>

      <nav role="tablist" aria-label="상품 종류">
        <button
          v-for="c in CATEGORIES"
          :key="c.id"
          role="tab"
          :aria-selected="category === c.id"
          :class="{ on: category === c.id }"
          @click="category = c.id"
        >
          {{ c.name }}
        </button>
      </nav>

      <div class="shelf" role="tabpanel">
        <article
          v-for="{ info, offer } in cards"
          :key="info.id"
          class="card"
          :class="{ locked: offer && !offer.onSale, bought: justBought === info.id }"
          :style="{ '--c': info.color }"
        >
          <div class="visual">
            <EnergyWave v-if="info.waves" class="wave" preserveAspectRatio="none" :waves="info.waves" :color="info.color" :width="230" :height="64" />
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
    </div>
  </section>
</template>

<style scoped>
.shop {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr); /* 내용이 길어도 창이 화면을 넘지 않게 */
  place-items: center;
  padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom));
  background: rgba(4, 1, 12, 0.72);
  outline: none;
}
.console {
  --cut: 18px;
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(1040px, 100%);
  height: min(630px, 100%); /* 종류를 바꿔도 창 크기가 그대로이게 */
  padding: 20px 24px 16px;
  /* 모서리를 비스듬히 자른 계기판. 테두리도 같은 모양으로 잘리게 바탕을 두 겹으로 깐다 */
  clip-path: polygon(var(--cut) 0, 100% 0, 100% calc(100% - var(--cut)), calc(100% - var(--cut)) 100%, 0 100%, 0 var(--cut));
  background: linear-gradient(160deg, rgba(62, 240, 255, 0.55), rgba(177, 140, 255, 0.3) 40%, rgba(62, 240, 255, 0.35));
}
.console::before {
  content: '';
  position: absolute;
  inset: 1px;
  z-index: -1;
  clip-path: polygon(var(--cut) 0, 100% 0, 100% calc(100% - var(--cut)), calc(100% - var(--cut)) 100%, 0 100%, 0 var(--cut));
  background:
    linear-gradient(rgba(122, 140, 255, 0.055) 1px, transparent 1px) 0 0 / 100% 32px,
    linear-gradient(90deg, rgba(122, 140, 255, 0.055) 1px, transparent 1px) 0 0 / 32px 100%,
    radial-gradient(ellipse at 80% -10%, #1d1048, transparent 60%),
    #0a0419;
}
.console {
  isolation: isolate;
}
header {
  display: flex;
  align-items: center;
  gap: 16px;
}
h2 {
  margin: 0;
  font-size: 20px;
  color: #fff;
}
.balance {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  margin-left: auto;
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}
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
.close {
  margin-right: -12px;
  padding: 12px;
  line-height: 0;
}
.close path {
  stroke: var(--text);
  stroke-width: 1.8;
  stroke-linecap: round;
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
  .console {
    padding: 14px 14px 10px;
  }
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
