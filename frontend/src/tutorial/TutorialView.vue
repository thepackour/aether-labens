<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { MyPlayer, Point } from '../api/types'
import GameHud from '../components/GameHud.vue'
import ShopView from '../components/ShopView.vue'
import type { HudState } from '../game/GameController'
import type { CategoryId } from '../shop/items'
import { placeCallout, type Side } from './callout'
import GuideText from './GuideText.vue'
import SpotLight from './SpotLight.vue'
import { currentStep, NOTHING_DONE, stepText, type Progress, type Step } from './steps'
import { EXIT_MS, TutorialGame } from './TutorialGame'

const props = defineProps<{ player: MyPlayer | null }>()
const emit = defineEmits<{ done: [] }>()

/** 모금함이 3/3 으로 차는 것을 보여 준 다음 상점을 닫는다 */
const EXPAND_PAUSE_MS = 1100

const host = ref<HTMLElement | null>(null)
const hint = ref<HTMLElement | null>(null)
const hud = shallowRef<HudState | null>(null)
const progress = shallowRef<Progress>(NOTHING_DONE)
/** 열린 상점의 탭. 닫혀 있으면 null */
const shop = ref<CategoryId | null>(null)
const leaving = ref(false)
const failed = ref(false)
const touch = window.matchMedia('(pointer: coarse)').matches

let timer: number | undefined
let frame = 0

const game = new TutorialGame(props.player, {
  hud: (state) => (hud.value = state),
  progress: (p) => (progress.value = p),
  exit: () => {
    leaving.value = true
    timer = window.setTimeout(() => emit('done'), EXIT_MS)
  },
})

const step = computed(() => currentStep(progress.value, shop.value))

/** 버튼이나 상점을 가리키는 단계에서 밝게 남길 것 */
const targets = computed((): string[] => {
  switch (step.value) {
    case 'shop':
    case 'shop-again':
      return ['shop']
    case 'particle':
      return ['tab-particle']
    case 'requirements':
      return ['fusion']
    case 'fuse': {
      void hud.value // 입자를 사면 다시 계산한다
      const missing = game.shop.missing
      return missing.length ? missing.map((id) => `item-${id}`) : ['fuse']
    }
    case 'expansion':
      return ['tab-expansion']
    case 'expand':
      return ['item-darkenergy']
    default:
      return []
  }
})
const spotText = computed(() => (targets.value.length ? stepText(step.value, touch, 0) : null))
watch(
  () => targets.value.length > 0 || shop.value !== null,
  (paused) => game.setPaused(paused),
)

watch(
  () => progress.value.expanded,
  () => {
    timer = window.setTimeout(() => {
      shop.value = null
      game.openEast()
    }, EXPAND_PAUSE_MS)
  },
)

// ------------------------------------------------------------ 맵 위에 뜨는 안내

type Kind = 'crystal' | 'crack' | 'block'
const NEAR: Partial<Record<Step, Kind>> = { crystal: 'crystal', crack: 'crack', block: 'block' }
/** 안내할 것을 감싸는 테두리의 반지름(칸). 결정은 원, 블록은 사각형으로 감싼다 */
const RING: Record<Kind, number> = { crystal: 0.42, crack: 0.64, block: 0.64 }

/** 캐릭터 밑에 뜨는 안내 */
const hintText = ref<string | null>(null)
/** 맵 위의 것을 테두리와 선으로 가리키는 안내 */
const calloutText = ref<string | null>(null)
const callout = ref<HTMLElement | null>(null)
const ring = ref<SVGRectElement | null>(null)
const line = ref<SVGPolylineElement | null>(null)
/** 한번 띄운 안내는 조금 멀어져도 그 단계가 끝날 때까지 둔다 */
let anchor: { step: Step; at: Point } | null = null
let side: Side | null = null

function placeHint() {
  frame = requestAnimationFrame(placeHint)
  const area = host.value
  if (!hud.value || !area) return
  const now = step.value
  const screen = { w: area.clientWidth, h: area.clientHeight }
  // 카메라가 캐릭터에 고정돼 있어 캐릭터는 늘 화면 가운데에 있다
  const center = { x: screen.w / 2, y: screen.h / 2 }

  hintText.value = now === 'move' || now === 'gather' ? stepText(now, touch, 0) : null
  const el = hint.value
  if (hintText.value && el) el.style.transform = `translate(${center.x - el.offsetWidth / 2}px, ${center.y + 26}px)`

  const kind = NEAR[now]
  if (kind) {
    const at = game.near(kind)
    if (at) anchor = { step: now, at }
    // 블록을 밀면 새 자리를 따라간다
    else if (anchor && !game.has(kind, anchor.at)) anchor = kind === 'block' ? withBlock(now) : null
  }
  if (anchor?.step !== now) anchor = null
  const cell = anchor && game.cellOnScreen(anchor.at)
  const r = cell && kind ? cell.size * RING[kind] : 0
  const round = kind === 'crystal'
  // 선은 원이면 둘레에서, 사각형이면 모서리에서 시작한다
  const target = cell && { x: cell.x + cell.size / 2, y: cell.y + cell.size / 2, edge: round ? r * Math.SQRT1_2 : r }
  if (!target || target.x < 0 || target.y < 0 || target.x > screen.w || target.y > screen.h) {
    calloutText.value = null
    side = null
    return
  }
  calloutText.value = stepText(now, touch, game.hitsLeft(anchor!.at))
  const label = callout.value
  if (!label || !ring.value || !line.value) return
  const placed = placeCallout(target, { w: label.offsetWidth, h: label.offsetHeight }, screen, { ...center, r: cell.size }, side)
  side = placed.side
  label.style.transform = `translate(${placed.label.x}px, ${placed.label.y}px)`
  label.style.textAlign = side[0] > 0 ? 'left' : 'right'
  const box = { x: target.x - r, y: target.y - r, width: r * 2, height: r * 2, rx: round ? r : 0 }
  for (const [name, value] of Object.entries(box)) ring.value.setAttribute(name, `${value}`)
  line.value.setAttribute('points', placed.line.map((p) => `${p.x},${p.y}`).join(' '))
}

function withBlock(now: Step) {
  const at = game.colorBlock()
  return at && { step: now, at }
}

onMounted(async () => {
  try {
    await game.start(host.value!)
    placeHint()
  } catch {
    failed.value = true
  }
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.clearTimeout(timer)
  game.stop()
})
</script>

<template>
  <div class="tutorial">
    <div ref="host" class="canvas-host" />
    <GameHud
      v-if="hud"
      :state="hud"
      :can-save="false"
      :guide="{ shop: step === 'shop' || step === 'shop-again' || shop !== null }"
      @shop="shop = 'energy'"
      @leave="emit('done')"
    />
    <div v-show="hintText" ref="hint" class="hint" role="status"><GuideText :text="hintText ?? ''" /></div>
    <!-- key 가 바뀌면 새로 그려져 깜빡이며 나온다 -->
    <div v-if="calloutText" :key="step" class="callout">
      <svg>
        <rect ref="ring" />
        <polyline ref="line" />
      </svg>
      <div ref="callout" class="callout-text" role="status"><GuideText :text="calloutText" /></div>
    </div>
    <Transition name="shop">
      <ShopView
        v-if="shop"
        start="energy"
        :map-chunks="2"
        :source="game.shop"
        @category="(id) => (shop = id)"
        @close="shop = null"
        @fused="shop = null"
      />
    </Transition>
    <SpotLight
      v-if="spotText"
      :targets="targets"
      :text="spotText"
      :confirm="step === 'requirements'"
      @confirm="game.confirm()"
    />
    <div class="fade" :class="{ on: leaving }" />
    <div v-if="failed" class="failed">
      <button @click="emit('done')">튜토리얼을 열 수 없습니다. 눌러서 게임으로 이동</button>
    </div>
  </div>
</template>

<style scoped>
.tutorial,
.canvas-host {
  position: absolute;
  inset: 0;
}
.hint {
  position: absolute;
  top: 0;
  left: 0;
  max-width: min(300px, calc(100% - 24px));
  text-align: center;
  pointer-events: none;
}
.callout {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  animation: blink-in 0.2s step-end;
}
/* 0.1초 켜졌다가 0.1초 꺼지고 다시 켜진다 */
@keyframes blink-in {
  0% {
    opacity: 1;
  }
  50% {
    opacity: 0;
  }
}
.callout svg {
  width: 100%;
  height: 100%;
  fill: none;
  stroke: #fff;
  stroke-width: 2;
  stroke-linejoin: miter;
  stroke-linecap: round;
  /* 벽도 흰 선이라 빛이 번지게 해서 구분한다 */
  filter: drop-shadow(0 0 3px #fff) drop-shadow(0 0 8px #fff) drop-shadow(0 0 18px rgba(255, 255, 255, 0.6));
}
.callout-text {
  position: absolute;
  top: 0;
  left: 0;
  width: max-content;
  max-width: min(230px, 37%);
  text-wrap: balance;
}
.callout-text > * {
  display: block;
  text-align: inherit;
  /* --float-shadow 는 넓게 번지는 어두운 그림자라 흰빛을 덮는다. 글자 둘레만 가늘게 어둡게 하고 그 밖에 빛을 둔다 */
  text-shadow:
    0 0 2px var(--bg),
    0 0 2px var(--bg),
    0 0 7px rgba(255, 255, 255, 0.9),
    0 0 16px rgba(255, 255, 255, 0.8);
}
@media (prefers-reduced-motion: reduce) {
  .callout {
    animation: none;
  }
}
.fade {
  position: absolute;
  inset: 0;
  background: var(--bg);
  opacity: 0;
  pointer-events: none;
  transition: opacity 1s 2.1s ease-in;
}
.fade.on {
  opacity: 1;
}
.shop-enter-active,
.shop-leave-active {
  transition: opacity 0.2s;
}
.shop-enter-from,
.shop-leave-to {
  opacity: 0;
}
.failed {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}
.failed button {
  border: none;
  background: none;
  color: var(--text);
}
</style>
