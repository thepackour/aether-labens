<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { MyPlayer, Point } from '../api/types'
import GameHud from '../components/GameHud.vue'
import ShopView from '../components/ShopView.vue'
import type { HudState } from '../game/GameController'
import type { CategoryId } from '../shop/items'
import GuideText from './GuideText.vue'
import SpotLight from './SpotLight.vue'
import { currentStep, NOTHING_DONE, stepText, type Progress, type Step } from './steps'
import { TutorialGame } from './TutorialGame'

const props = defineProps<{ player: MyPlayer | null }>()
const emit = defineEmits<{ done: [] }>()

/** 모금함이 3/3 으로 차는 것을 보여 준 다음 상점을 닫는다 */
const EXPAND_PAUSE_MS = 1100
const LEAVE_MS = 900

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
    timer = window.setTimeout(() => emit('done'), LEAVE_MS)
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

const NEAR: Partial<Record<Step, 'crystal' | 'crack' | 'block'>> = { crystal: 'crystal', crack: 'crack', block: 'block' }
const hintText = ref<string | null>(null)
/** 한번 띄운 안내는 조금 멀어져도 그 단계가 끝날 때까지 둔다 */
let anchor: { step: Step; at: Point } | null = null

function placeHint() {
  frame = requestAnimationFrame(placeHint)
  const now = step.value
  const kind = NEAR[now]
  if (anchor?.step !== now) anchor = null
  if (kind) {
    const at = game.near(kind)
    if (at) anchor = { step: now, at }
  }
  const onMe = now === 'move' || now === 'gather'
  if (!hud.value || (!onMe && !anchor)) {
    hintText.value = null
    return
  }
  hintText.value = stepText(now, touch, anchor ? game.hitsLeft(anchor.at) : 0)
  const el = hint.value
  const area = host.value
  if (!el || !area) return
  const [width, height] = [area.clientWidth, area.clientHeight]
  const cell = anchor && game.cellOnScreen(anchor.at)
  // 카메라가 캐릭터에 고정돼 있어 캐릭터는 늘 화면 가운데에 있다
  const x = cell ? cell.x + cell.size / 2 : width / 2
  // 캐릭터가 안내할 것보다 아래에 있으면 글자가 캐릭터를 가리지 않게 위에 띄운다
  const above = cell && cell.y + cell.size < height / 2
  const y = cell ? (above ? cell.y - el.offsetHeight - 8 : cell.y + cell.size + 8) : height / 2 + 26
  const clamp = (v: number, max: number) => Math.max(12, Math.min(v, max - 12))
  el.style.transform = `translate(${clamp(x - el.offsetWidth / 2, width - el.offsetWidth)}px, ${clamp(y, height - el.offsetHeight)}px)`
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
.fade {
  position: absolute;
  inset: 0;
  background: var(--bg);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.9s ease-in;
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
