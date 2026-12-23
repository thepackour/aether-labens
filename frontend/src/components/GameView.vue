<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { MyPlayer } from '../api/types'
import { dismissedStore, shopPromptedStore, shouldOfferSave } from '../auth/savePrompt'
import { atomOf } from '../game/atom'
import { GameController, type HudState } from '../game/GameController'
import type { EnergyId } from '../shop/items'
import CustomizeView from './CustomizeView.vue'
import EnergyPicker from './EnergyPicker.vue'
import EventPanel from './EventPanel.vue'
import GameHud from './GameHud.vue'
import SaveCard, { type SaveReason } from './SaveCard.vue'
import ShopView from './ShopView.vue'

const props = defineProps<{ token: string; googleClientId: string }>()
const emit = defineEmits<{ sessionLost: []; leave: []; switched: [me: MyPlayer] }>()

const host = ref<HTMLElement | null>(null)
const hud = shallowRef<HudState>({
  me: null,
  world: null,
  connection: 'connecting',
  selectedBlock: null,
  nearbyPlayers: 0,
  message: null,
  aiming: false,
  thermalUntil: 0,
  zoneEvent: null,
})
const failed = ref<string | null>(null)
let controller: GameController | null = null

const saveCard = ref<SaveReason | null>(null)

watch([() => hud.value.me, () => props.googleClientId], ([me, clientId]) => {
  if (me && clientId && !saveCard.value && shouldOfferSave(me, dismissedStore.get())) saveCard.value = 'offer'
})

function closeSaveCard() {
  if (saveCard.value === 'offer' && hud.value.me) dismissedStore.set(hud.value.me.id)
  saveCard.value = null
}

/** 게임을 덮고 있는 화면 */
const panel = ref<'shop' | 'customize' | null>(null)
watch(panel, (p) => controller?.setPaused(p !== null))

function useEnergy(id: EnergyId) {
  // 가시광선은 꾸미기 메뉴에서 재화처럼 쓴다
  if (id === 'visible') panel.value = 'customize'
  else controller?.useEnergy(id)
}

function closeShop() {
  panel.value = null
  // 상점을 처음 쓴 게스트에게 한 번만 저장을 권한다
  const me = hud.value.me
  if (!me || me.googleLinked || !props.googleClientId || shopPromptedStore.has(me.id)) return
  shopPromptedStore.set(me.id)
  saveCard.value ??= 'shop'
}

function linked() {
  saveCard.value = null
  controller?.markGoogleLinked()
}

function requestLeave() {
  const me = hud.value.me
  // 잃을 진행도가 없거나 저장된 계정이면 묻지 않고 나간다
  if (!me || me.googleLinked || (me.score === 0 && me.crystals === 0)) emit('leave')
  else saveCard.value = 'leave'
}

onMounted(async () => {
  controller = new GameController(
    props.token,
    (state) => (hud.value = state),
    () => emit('sessionLost'),
  )
  try {
    await controller.start(host.value!)
  } catch {
    failed.value = '서버에 연결할 수 없습니다. 잠시 후 새로고침해 주세요.'
  }
})

onBeforeUnmount(() => controller?.stop())
</script>

<template>
  <div class="game">
    <div ref="host" class="canvas-host" />
    <GameHud
      :state="hud"
      :can-save="googleClientId !== ''"
      @leave="requestLeave"
      @save="saveCard = 'save'"
      @shop="panel = 'shop'"
      @customize="panel = 'customize'"
    />
    <Transition name="slide">
      <EventPanel v-if="hud.me && hud.zoneEvent" :key="hud.zoneEvent.id" :event="hud.zoneEvent" :me="hud.me" />
    </Transition>
    <EnergyPicker
      v-if="hud.me"
      :energy="hud.me.energy"
      :aiming="hud.aiming"
      :disabled="panel !== null"
      @use="useEnergy"
    />
    <Transition name="slide">
      <SaveCard
        v-if="saveCard"
        :class="{ below: hud.zoneEvent }"
        :reason="saveCard"
        :client-id="googleClientId"
        :atom-symbol="atomOf(hud.me?.score ?? 0).symbol"
        @linked="linked"
        @switched="(me) => emit('switched', me)"
        @close="closeSaveCard"
        @leave="emit('leave')"
      />
    </Transition>
    <Transition name="shop">
      <ShopView v-if="panel === 'shop'" @close="closeShop" @bought="(me) => controller?.applyPurchase(me)" />
      <CustomizeView
        v-else-if="panel === 'customize' && hud.me"
        :me="hud.me"
        @close="panel = null"
        @shop="panel = 'shop'"
        @applied="(me) => controller?.applyPurchase(me)"
      />
    </Transition>
    <div v-if="failed" class="failed">{{ failed }}</div>
  </div>
</template>

<style scoped>
.game,
.canvas-host {
  position: absolute;
  inset: 0;
}
/* 이벤트와 저장 안내가 화면 오른쪽 밖에서 왼쪽으로 밀려 들어온다 */
.slide-enter-active {
  transition: transform 0.45s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s;
}
.slide-leave-active {
  transition: transform 0.25s ease-in, opacity 0.25s;
}
.slide-enter-from,
.slide-leave-to {
  opacity: 0;
  transform: translateX(calc(100% + 12px));
}
@media (prefers-reduced-motion: reduce) {
  .slide-enter-from,
  .slide-leave-to {
    transform: none;
  }
}
/* 이벤트 안내가 같은 자리에 떠 있으면 그 아래로 내린다 */
@media (min-width: 481px) {
  .below {
    margin-top: 110px;
  }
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
  color: var(--muted);
}
</style>
