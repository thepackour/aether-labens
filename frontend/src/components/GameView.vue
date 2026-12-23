<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { MyPlayer } from '../api/types'
import { dismissedStore, shouldOfferSave } from '../auth/savePrompt'
import { GameController, type HudState } from '../game/GameController'
import GameHud from './GameHud.vue'
import SaveCard, { type SaveReason } from './SaveCard.vue'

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
    <GameHud :state="hud" :can-save="googleClientId !== ''" @leave="requestLeave" @save="saveCard = 'save'" />
    <SaveCard
      v-if="saveCard"
      :reason="saveCard"
      :client-id="googleClientId"
      @linked="linked"
      @switched="(me) => emit('switched', me)"
      @close="closeSaveCard"
      @leave="emit('leave')"
    />
    <div v-if="failed" class="failed">{{ failed }}</div>
  </div>
</template>

<style scoped>
.game,
.canvas-host {
  position: absolute;
  inset: 0;
}
.failed {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--muted);
}
</style>
