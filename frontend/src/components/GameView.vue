<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { achievementInfo } from '../achievements/achievements'
import { AchievementNotifier } from '../achievements/notifier'
import { api } from '../api/client'
import type { MyPlayer } from '../api/types'
import { dismissedStore, shopPromptedStore, shouldOfferSave } from '../auth/savePrompt'
import { GameController, type HudState } from '../game/GameController'
import type { CategoryId, EnergyId } from '../shop/items'
import AchievementNotice from './AchievementNotice.vue'
import AchievementsView from './AchievementsView.vue'
import CustomizeView from './CustomizeView.vue'
import EnergyPicker from './EnergyPicker.vue'
import EventPanel from './EventPanel.vue'
import ExpansionNotice from './ExpansionNotice.vue'
import GameHud from './GameHud.vue'
import RankingView from './RankingView.vue'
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
  expanded: null,
})
const failed = ref<string | null>(null)
let controller: GameController | null = null

const saveCard = ref<SaveReason | null>(null)

/** 지금 알리는 업적. idle 이면 더 알릴 업적이 없다. */
const notice = ref<{ id: string | null; idle: boolean }>({ id: null, idle: true })
const notifier = new AchievementNotifier(
  (id, idle) => (notice.value = { id, idle }),
  (id) => void api.seeAchievements([id]).catch(() => {}), // 실패하면 다음 접속 때 한 번 더 알린다
)
const noticeInfo = computed(() => (notice.value.id ? achievementInfo(notice.value.id) : undefined))
watch(() => hud.value.me?.newAchievements, (ids) => ids && notifier.push(ids))

// 저장 안내는 업적 알림이 다 지나간 뒤에 띄운다
watch([() => hud.value.me, () => props.googleClientId, () => notice.value.idle], ([me, clientId, idle]) => {
  if (idle && me && clientId && !saveCard.value && shouldOfferSave(me, dismissedStore.get())) saveCard.value = 'offer'
})

function closeSaveCard() {
  if (saveCard.value === 'offer' && hud.value.me) dismissedStore.set(hud.value.me.id)
  saveCard.value = null
}

/** 게임을 덮고 있는 화면 */
const panel = ref<'shop' | 'customize' | 'achievements' | 'ranking' | null>(null)
watch(panel, (p) => {
  controller?.setPaused(p !== null)
  notifier.setPaused(p !== null)
})

function useEnergy(id: EnergyId) {
  // 가시광선은 꾸미기 메뉴에서 재화처럼 쓴다
  if (id === 'visible') panel.value = 'customize'
  else controller?.useEnergy(id)
}

const shopCategory = ref<CategoryId>('energy')
function openShop(category: CategoryId) {
  shopCategory.value = category
  panel.value = 'shop'
}

/** 상점을 닫아 캐릭터가 바뀌는 연출과 업적 알림을 바로 보여 준다. */
function fused(me: MyPlayer) {
  panel.value = null
  controller?.applyPurchase(me)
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
  if (!me || me.googleLinked || (me.element === 1 && me.crystals === 0)) emit('leave')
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

onBeforeUnmount(() => {
  notifier.stop()
  controller?.stop()
})
</script>

<template>
  <div class="game">
    <div ref="host" class="canvas-host" />
    <GameHud
      :state="hud"
      :can-save="googleClientId !== ''"
      @leave="requestLeave"
      @save="saveCard = 'save'"
      @shop="openShop('energy')"
      @fusion="openShop('particle')"
      @customize="panel = 'customize'"
      @achievements="panel = 'achievements'"
      @ranking="panel = 'ranking'"
    />
    <Transition name="slide">
      <EventPanel v-if="hud.me && hud.zoneEvent" :key="hud.zoneEvent.id" :event="hud.zoneEvent" :me="hud.me" @bet="(moves, crystals) => controller?.bet(moves, crystals)" />
    </Transition>
    <EnergyPicker
      v-if="hud.me"
      :energy="hud.me.energy"
      :aiming="hud.aiming"
      :disabled="panel !== null"
      @use="useEnergy"
    />
    <div class="system" :class="{ below: hud.zoneEvent }">
      <Transition name="slide">
        <!-- 상점에 가려진 채 사라지지 않게, 게임 화면으로 돌아오면 보여 준다 -->
        <ExpansionNotice
          v-if="hud.expanded && panel === null"
          :key="hud.expanded.widthChunks * hud.expanded.heightChunks"
          v-bind="hud.expanded"
          @close="controller?.dismissExpanded()"
        />
      </Transition>
      <Transition name="slide">
        <AchievementNotice v-if="noticeInfo" :key="noticeInfo.id" :info="noticeInfo" />
      </Transition>
      <Transition name="slide">
        <SaveCard
          v-if="saveCard"
          :reason="saveCard"
          :client-id="googleClientId"
          @linked="linked"
          @switched="(me) => emit('switched', me)"
          @close="closeSaveCard"
          @leave="emit('leave')"
        />
      </Transition>
    </div>
    <Transition name="shop">
      <ShopView
        v-if="panel === 'shop'"
        :map-chunks="(hud.world?.widthChunks ?? 0) * (hud.world?.heightChunks ?? 0)"
        :start="shopCategory"
        @close="closeShop"
        @link="linkFromShop"
        @bought="(me) => controller?.applyPurchase(me)"
        @fused="fused"
      />
      <CustomizeView
        v-else-if="panel === 'customize' && hud.me"
        :me="hud.me"
        @close="panel = null"
        @shop="openShop('energy')"
        @applied="(me) => controller?.applyPurchase(me)"
      />
      <AchievementsView v-else-if="panel === 'achievements'" @close="panel = null" />
      <RankingView v-else-if="panel === 'ranking'" @close="panel = null" />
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
/* 시스템 메시지 자리. 맵 확장·업적 알림과 저장 안내가 겹치지 않게 위아래로 쌓는다 */
.system {
  position: absolute;
  top: calc(max(12px, env(safe-area-inset-top)) + 56px);
  right: 12px;
  width: min(300px, calc(100% - 24px));
  display: grid;
  gap: 16px;
  pointer-events: none;
}
@media (max-width: 480px) {
  /* 아래쪽 알림·에너지 표시와 겹치지 않게 그 위에 둔다 */
  .system {
    top: auto;
    bottom: calc(max(12px, env(safe-area-inset-bottom)) + 150px);
  }
}
/* 시스템 메시지가 화면 오른쪽 밖에서 왼쪽으로 밀려 들어온다 */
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
    margin-top: 170px;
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
