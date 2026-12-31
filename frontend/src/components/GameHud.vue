<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { atomOf, fusionProgress } from '../game/atom'
import type { HudState } from '../game/GameController'

/** guide: 튜토리얼에서는 배우는 것만 남기고, 상점 버튼도 배울 때만 보여 준다 */
const props = defineProps<{ state: HudState; canSave: boolean; guide?: { shop: boolean } }>()
defineEmits<{ leave: []; save: []; shop: []; customize: []; achievements: []; ranking: []; fusion: [] }>()

const atom = computed(() => atomOf(props.state.me?.element ?? 1))
const progress = computed(() => {
  const me = props.state.me
  return me ? fusionProgress(me) * 100 : 0
})
/** 남은 입자를 모두 살 수 있어서 바로 핵융합할 수 있다 */
const canFuse = computed(() => !!props.state.me?.fusionCost && progress.value >= 100)

const now = ref(performance.now())
let clock: number | undefined
onMounted(() => (clock = window.setInterval(() => (now.value = performance.now()), 250)))
onBeforeUnmount(() => window.clearInterval(clock))
const thermalSeconds = computed(() => Math.max(0, Math.ceil((props.state.thermalUntil - now.value) / 1000)))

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
      <div v-if="state.me" class="item atom" title="다음 핵융합까지">
        <b>{{ atom.symbol }}</b>
        <span
          class="progress"
          role="progressbar"
          aria-label="다음 핵융합까지"
          :aria-valuenow="Math.round(progress)"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <span :style="{ width: `${progress}%` }" />
        </span>
        <button v-if="canFuse && !guide" class="fuse" @click="$emit('fusion')">핵융합</button>
      </div>
      <div class="item crystals" title="에테르 결정">
        <span class="diamond" role="img" aria-label="에테르 결정" />
        <b>{{ state.me?.crystals ?? 0 }}</b>
      </div>
      <div class="item" title="오늘 남은 에테르 클러스터 이동 횟수">
        <span class="block">블록 이동</span>
        <b>{{ state.me?.colorMovesLeft ?? '-' }}</b>
        <span class="muted">/ {{ state.me?.colorMovesMax ?? '-' }}</span>
      </div>
      <div v-if="!guide" class="item muted">주변 {{ state.nearbyPlayers }}명</div>
      <div v-if="!guide" class="item connection" :class="state.connection">{{ connectionLabel }}</div>
      <div v-if="guide" class="actions">
        <button v-if="guide.shop" class="shop" data-guide="shop" @click="$emit('shop')">상점</button>
        <button @click="$emit('leave')">건너뛰기</button>
      </div>
      <div v-else class="actions">
        <button v-if="state.me" class="shop" @click="$emit('shop')">상점</button>
        <button v-if="state.me" class="customize" @click="$emit('customize')">꾸미기</button>
        <button v-if="state.me" class="achievements" @click="$emit('achievements')">업적</button>
        <button v-if="state.me" class="ranking" @click="$emit('ranking')">순위</button>
        <button v-if="canSave && state.me && !state.me.googleLinked" class="save" @click="$emit('save')">
          진행도 저장
        </button>
        <button @click="$emit('leave')">나가기</button>
      </div>
    </div>
    <div class="bottom">
      <span v-if="state.me" class="muted">({{ state.me.x }}, {{ state.me.y }})</span>
      <span v-if="thermalSeconds" class="thermal">열화상 {{ thermalSeconds }}초</span>
      <span v-if="state.aiming">순간이동할 빈칸을 누르세요 · Esc 로 취소</span>
      <span v-if="state.selectedBlock">에테르 클러스터 선택됨: 방향을 누르면 미끄러져요 · Esc 로 취소</span>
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
  isolation: isolate;
  pointer-events: none;
  padding: max(12px, env(safe-area-inset-top)) 12px max(12px, env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  text-shadow: var(--float-shadow);
}
/* 가장자리에 뜬 작은 글자가 블록에 묻히지 않게 화면 둘레만 살짝 어둡게 한다 */
.hud::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: radial-gradient(ellipse farthest-corner, transparent 55%, rgba(3, 1, 8, 0.6));
}
.top,
.bottom {
  display: flex;
  gap: 4px 18px;
  flex-wrap: wrap;
  align-items: center;
}
.bottom {
  padding-right: 160px; /* 오른쪽 아래의 에너지 표시와 겹치지 않게 */
}
.item {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}
.atom,
.crystals,
.connection {
  align-items: center;
}
.atom,
.crystals {
  gap: 8px;
}
.progress {
  width: 80px;
  height: 2px;
  background: rgba(255, 255, 255, 0.28);
  box-shadow: 0 0 4px var(--bg), 0 0 4px var(--bg);
}
.progress > span {
  display: block;
  height: 100%;
  background: #fff;
  transition: width 0.3s;
}
.actions {
  display: flex;
  gap: 4px;
  margin-left: auto;
  pointer-events: auto;
}
button {
  /* 글자만 보이지만 손가락으로 누를 자리는 남긴다 */
  padding: 10px 8px;
  border: none;
  background: none;
  color: inherit;
  font-weight: inherit;
  text-shadow: inherit;
}
button:hover,
button:focus-visible {
  outline: none;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.shop {
  color: #c7a6ff;
}
.customize {
  color: #7dff9b;
}
.fuse {
  margin: -10px 0; /* 누를 자리는 두되 줄 높이는 그대로 */
  color: #ffd84f;
  pointer-events: auto;
}
.achievements {
  color: #ffd84f;
}
.ranking {
  color: #ff9ad5;
}
.thermal {
  color: #ffd05a;
}
.save {
  color: var(--neon);
}
.muted {
  color: var(--float-muted);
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
.diamond {
  width: 8px;
  height: 8px;
  background: #c7a6ff;
  transform: rotate(45deg);
  box-shadow: 0 0 8px #c7a6ff;
}
.connection::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 4px var(--bg), 0 0 4px var(--bg);
}
.block {
  animation: rainbow 14s linear infinite;
}
/* 어느 색에서도 어두운 배경 위에서 읽히게 밝은 색만 돈다 */
@keyframes rainbow {
  0%,
  100% {
    color: #ff8a8a;
  }
  16% {
    color: #ffc46b;
  }
  32% {
    color: #f4f07a;
  }
  48% {
    color: #7dff9b;
  }
  64% {
    color: #6fe3ff;
  }
  80% {
    color: #a99bff;
  }
  90% {
    color: #ff8fe6;
  }
}
.toast {
  position: absolute;
  left: 50%;
  bottom: 64px;
  transform: translateX(-50%);
  font-size: 13px;
  font-weight: 700;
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
