<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { MyPlayer } from '../api/types'
import { dismissedStore, shopPromptedStore, shouldOfferSave } from '../auth/savePrompt'
import { atomOf } from '../game/atom'
import { GameController, type HudState } from '../game/GameController'
import type { EnergyId } from '../shop/items'
import CustomizeView from './CustomizeView.vue'
import EnergyPicker from './EnergyPicker.vue'
import ExpansionNotice from './ExpansionNotice.vue'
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
  expanded: null,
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

/** 암흑 에너지는 계정을 연결해야 살 수 있다 */
function linkFromShop() {
  panel.value = null
  saveCard.value = 'save'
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
        :reason="saveCard"
        :client-id="googleClientId"
        :atom-symbol="atomOf(hud.me?.score ?? 0).symbol"
        @linked="linked"
        @switched="(me) => emit('switched', me)"
        @close="closeSaveCard"
        @leave="emit('leave')"
      />
    </Transition>
    <Transition name="slide">
      <!-- 상점에 가려진 채 사라지지 않게, 게임 화면으로 돌아오면 보여 준다 -->
      <ExpansionNotice
        v-if="hud.expanded && panel === null"
        :key="hud.expanded.widthChunks * hud.expanded.heightChunks"
        :class="{ below: saveCard }"
        v-bind="hud.expanded"
        @close="controller?.dismissExpanded()"
      />
    </Transition>
    <Transition name="shop">
      <ShopView
        v-if="panel === 'shop'"
        :map-chunks="(hud.world?.widthChunks ?? 0) * (hud.world?.heightChunks ?? 0)"
        @close="closeShop"
        @link="linkFromShop"
        @bought="(me) => controller?.applyPurchase(me)"
      />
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
/* 저장 안내가 화면 오른쪽 밖에서 왼쪽으로 밀려 들어온다 */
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
/* 저장 안내와 함께 뜨면 그 아래로 비킨다. 휴대폰에서는 저장 안내가 아래쪽에 있다 */
@media (min-width: 481px) {
  .below {
    margin-top: 160px;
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
