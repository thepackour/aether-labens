<script setup lang="ts">
import { Application, Container } from 'pixi.js'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Look } from '../api/types'
import { AtomView } from '../game/AtomView'
import { GlowTrail } from '../game/GlowTrail'

/** 게임과 같은 그림으로 내 캐릭터를 크게 보여 준다. moving 이면 좌우로 오가며 이동 빛을 보여 준다. */
const props = defineProps<{ color: number; element: number; electrons: number; look: Look; moving: boolean }>()

/** 그림을 그리는 크기. 화면에 보이는 크기는 CSS 로 정한다. */
const SIZE = 300
const TILE = 32
/** 이동을 보여 줄 때 오가는 칸 수, 한 번 미끄러지는 시간, 다음 이동까지의 간격(ms) */
const CELLS = 10
const SLIDE_MS = 230
const CYCLE_MS = 1300
const host = ref<HTMLElement | null>(null)
let app: Application | null = null
let atom: AtomView | null = null
let drop = () => {}
let closed = false

onMounted(async () => {
  const created = new Application()
  await created.init({
    width: SIZE,
    height: SIZE,
    backgroundAlpha: 0,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    preference: 'webgl',
  })
  if (closed) {
    created.destroy({ removeView: true }, { children: true })
    return
  }
  app = created
  const view = new AtomView(props.color, true, props.element, props.electrons, props.look)
  // 이동 빛은 칸 좌표로 그리므로, 오가는 칸들이 가운데에 오게 맞춘 판 위에 올린다
  const lane = new Container()
  const zoom = SIZE / ((CELLS + 1.5) * TILE)
  lane.scale.set(zoom)
  lane.position.set((SIZE - (CELLS + 1) * TILE * zoom) / 2, (SIZE - TILE * zoom) / 2)
  app.stage.addChild(lane, view.root)

  let t = 0
  let run: { glow: GlowTrail; from: number; to: number; start: number } | null = null
  drop = () => {
    run?.glow.destroy()
    run = null
  }
  const slide = () => {
    if (!run || t - run.start >= CYCLE_MS) {
      const from = run?.to ?? 0
      drop()
      const to = CELLS - from
      const glow = new GlowTrail({ x: from, y: 0 }, { x: to, y: 0 }, TILE, () => false, props.look.trail === 1)
      lane.addChild(glow.root)
      run = { glow, from, to, start: t }
    }
    const k = Math.min(1, (t - run.start) / SLIDE_MS)
    const head = { x: run.from + (run.to - run.from) * (1 - (1 - k) ** 3), y: 0 }
    if (k >= 1) run.glow.stop(head)
    if (!run.glow.root.destroyed) run.glow.update(t, k < 1 ? head : null)
    view.root.position.set(lane.x + (head.x + 0.5) * TILE * zoom, SIZE / 2)
    view.root.scale.set(zoom)
  }
  app.ticker.add((ticker) => {
    t += ticker.deltaMS
    if (props.moving) slide()
    else {
      drop()
      view.root.position.set(SIZE / 2)
      view.root.scale.set(3.1)
    }
    view.update(t)
  })
  host.value!.appendChild(app.canvas)
  atom = view
})
onBeforeUnmount(() => {
  closed = true
  drop()
  // true 로 지우면 게임 화면과 함께 쓰는 Pixi 자원까지 풀려서 게임 그림이 깨진다
  app?.destroy({ removeView: true }, { children: true })
  app = null
  atom = null
})

watch(
  () => props.look,
  (look, before) => {
    atom?.setLook(look)
    if (look.trail !== before.trail) drop()
  },
)
</script>

<template>
  <div ref="host" class="preview" role="img" aria-label="내 캐릭터 미리보기" />
</template>

<style scoped>
.preview {
  width: 300px;
  height: 300px;
}
.preview :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}
@media (max-width: 760px) {
  .preview {
    width: 220px;
    height: 220px;
  }
}
</style>
