<script setup lang="ts">
import { Application } from 'pixi.js'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Look } from '../api/types'
import { AtomView } from '../game/AtomView'

/** 게임과 같은 그림으로 내 캐릭터를 크게 보여 준다. */
const props = defineProps<{ color: number; element: number; electrons: number; look: Look }>()

/** 그림을 그리는 크기. 화면에 보이는 크기는 CSS 로 정한다. */
const SIZE = 300
const host = ref<HTMLElement | null>(null)
let app: Application | null = null
let atom: AtomView | null = null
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
  view.root.position.set(SIZE / 2)
  view.root.scale.set(3.1)
  app.stage.addChild(view.root)
  let t = 0
  app.ticker.add((ticker) => view.update((t += ticker.deltaMS)))
  host.value!.appendChild(app.canvas)
  atom = view
})
onBeforeUnmount(() => {
  closed = true
  // true 로 지우면 게임 화면과 함께 쓰는 Pixi 자원까지 풀려서 게임 그림이 깨진다
  app?.destroy({ removeView: true }, { children: true })
  app = null
  atom = null
})

watch(
  () => props.look,
  (look) => atom?.setLook(look),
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
@media (max-width: 620px) {
  .preview {
    width: 220px;
    height: 220px;
  }
}
</style>
