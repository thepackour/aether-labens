<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { freeFocus } from '../game/focus'
import { FADE_MS, Spectator } from '../game/Spectator'

/** 다른 플레이어가 실시간으로 노는 배경. panel 에 가려지지 않는 쪽에 그 플레이어를 둔다. */
const props = defineProps<{ panel: HTMLElement | null }>()

const host = ref<HTMLElement | null>(null)
const visible = ref(false)
let spectator: Spectator | null = null
let resize: ResizeObserver | null = null

function place() {
  const { width, height } = host.value!.getBoundingClientRect()
  if (props.panel && width && height) spectator?.setFocus(freeFocus(props.panel.getBoundingClientRect(), width, height))
}

onMounted(() => {
  spectator = new Spectator(host.value!, (v) => (visible.value = v))
  spectator.start()
  resize = new ResizeObserver(place)
  resize.observe(host.value!)
  if (props.panel) resize.observe(props.panel)
})
onBeforeUnmount(() => {
  resize?.disconnect()
  spectator?.stop()
})
</script>

<template>
  <div ref="host" class="spectator" :class="{ visible }" :style="{ transitionDuration: `${FADE_MS}ms` }" aria-hidden="true" />
</template>

<style scoped>
.spectator {
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
  transition: opacity;
}
.visible {
  opacity: 1;
}
</style>
