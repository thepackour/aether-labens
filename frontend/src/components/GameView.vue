<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { GameController, type HudState } from '../game/GameController'
import GameHud from './GameHud.vue'

const props = defineProps<{ token: string }>()
const emit = defineEmits<{ sessionLost: []; leave: [] }>()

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
    <GameHud :state="hud" @leave="emit('leave')" />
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
