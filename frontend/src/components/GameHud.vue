<script setup lang="ts">
import { computed } from 'vue'
import { atomOf } from '../game/atom'
import type { HudState } from '../game/GameController'

const props = defineProps<{ state: HudState; canSave: boolean }>()
defineEmits<{ leave: []; save: [] }>()

const score = computed(() => props.state.me?.score ?? 0)
const atom = computed(() => atomOf(score.value))
const progress = computed(() => {
  const { from, next } = atom.value
  return next === null ? 100 : ((score.value - from) / (next - from)) * 100
})

const connectionLabel = computed(
  () =>
    ({
      connecting: '연결 중',
      open: '연결됨',
      reconnecting: '다시 연결 중',
      closed: '끊김',
    })[props.state.connection],
)
</script>

<template>
  <div class="hud">
    <div class="top">
      <div v-if="state.me" class="chip" title="다음 원소까지 점수">
        <b>{{ atom.symbol }}</b>
        <span>{{ atom.name }}</span>
        <span class="progress"><span :style="{ width: `${progress}%` }" /></span>
        <span class="muted">{{ score }}<template v-if="atom.next !== null"> / {{ atom.next }}</template></span>
      </div>
      <div class="chip">
        <span class="diamond" />
        <b>{{ state.me?.crystals ?? 0 }}</b>
      </div>
      <div class="chip" title="오늘 남은 색상 블록 이동 횟수">
        <span class="block" />
        <b>{{ state.me?.colorMovesLeft ?? '-' }}</b>
        <span class="muted">/ {{ state.world?.dailyColorMoves ?? '-' }}</span>
      </div>
      <div class="chip muted">주변 {{ state.nearbyPlayers }}명</div>
      <div class="chip muted" :class="state.connection">● {{ connectionLabel }}</div>
      <div class="actions">
        <button v-if="canSave && state.me && !state.me.googleLinked" class="chip save" @click="$emit('save')">
          진행도 저장
        </button>
        <button class="chip" @click="$emit('leave')">나가기</button>
      </div>
    </div>
    <div class="bottom">
      <span v-if="state.me" class="muted">({{ state.me.x }}, {{ state.me.y }})</span>
      <span v-if="state.selectedBlock" class="hint">색상 블록 선택됨: 방향을 누르면 블록이 미끄러져요 · Esc 로 취소</span>
    </div>
    <transition name="fade">
      <div v-if="state.message" class="toast">{{ state.message }}</div>
    </transition>
  </div>
</template>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  padding: max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}
.top,
.bottom {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
  font-size: 13px;
  color: var(--text);
  backdrop-filter: blur(4px);
}
.actions {
  display: flex;
  gap: 8px;
  margin-left: auto;
  pointer-events: auto;
}
.save {
  border-color: var(--neon);
  color: var(--neon);
}
.muted {
  color: var(--muted);
}
.open {
  color: #6bff8f;
}
.reconnecting,
.connecting {
  color: #ffd84f;
}
.closed {
  color: #ff6b9a;
}
.progress {
  width: 56px;
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
}
.progress > span {
  display: block;
  height: 100%;
  background: #7ff3ff;
  transition: width 0.3s;
}
.diamond {
  width: 10px;
  height: 10px;
  background: #c7a6ff;
  transform: rotate(45deg);
  box-shadow: 0 0 8px #c7a6ff;
}
.block {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: #ff4fd8;
  box-shadow: 0 0 8px #ff4fd8;
}
.hint {
  padding: 6px 10px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.1);
  font-size: 13px;
}
.toast {
  position: absolute;
  left: 50%;
  bottom: 64px;
  transform: translateX(-50%);
  padding: 8px 14px;
  border-radius: 8px;
  background: rgba(10, 4, 24, 0.88);
  border: 1px solid var(--line);
  font-size: 14px;
  white-space: nowrap;
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
