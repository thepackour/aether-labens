<script setup lang="ts">
import { computed } from 'vue'
import type { ShopData } from '../api/types'
import { atomOf, MAX_ATOMIC_NUMBER } from '../game/atom'

/** 다음 원소에 무엇이 얼마나 필요한지 보여 주고, 다 모으면 핵융합한다. */
const props = defineProps<{ shop: ShopData; busy: boolean }>()
defineEmits<{ fuse: [] }>()

const now = computed(() => atomOf(props.shop.me.element))
const next = computed(() => (now.value.number < MAX_ATOMIC_NUMBER ? atomOf(now.value.number + 1) : null))
const needs = computed(() => {
  const offer = (id: string) => props.shop.offers.find((o) => o.id === id)
  return [
    // 점수는 핵융합해도 줄지 않아 필요한 만큼을 넘을 수 있다. 총점을 알 수 있게 그대로 보여 준다
    { name: '점수', have: props.shop.me.score, need: now.value.next ?? 0 },
    // 최대 보유 개수가 곧 다음 핵융합에 필요한 개수다
    { name: '양성자', have: offer('proton')?.owned ?? 0, need: offer('proton')?.max ?? 0 },
    { name: '중성자', have: offer('neutron')?.owned ?? 0, need: offer('neutron')?.max ?? 0 },
  ]
})
const ready = computed(() => needs.value.every((n) => n.have >= n.need))
</script>

<template>
  <section v-if="next" class="fusion" data-guide="fusion" aria-label="핵융합">
    <h3>{{ now.symbol }} <span aria-hidden="true">→</span> {{ next.symbol }}<small>{{ next.name }}</small></h3>
    <dl>
      <div v-for="n in needs" :key="n.name" :class="{ met: n.have >= n.need }">
        <dt>{{ n.name }}</dt>
        <dd><template v-if="n.need">{{ n.have.toLocaleString() }} / {{ n.need.toLocaleString() }}</template><template v-else>필요 없음</template></dd>
      </div>
    </dl>
    <button data-guide="fuse" :disabled="!ready || busy" @click="$emit('fuse')">핵융합</button>
  </section>
  <section v-else class="fusion"><h3>{{ now.symbol }}<small>마지막 원소</small></h3></section>
</template>

<style scoped>
.fusion {
  display: flex;
  align-items: center;
  gap: 12px 32px;
  margin-bottom: 12px;
  padding: 14px 16px;
  background: linear-gradient(90deg, rgba(255, 216, 79, 0.14), rgba(120, 110, 200, 0.1) 70%);
}
h3 {
  margin: 0;
  color: #fff;
  font-size: 20px;
  white-space: nowrap;
}
h3 span {
  color: #ffd84f;
}
small {
  margin-left: 10px;
  color: var(--float-muted);
  font-size: 12.5px;
}
dl {
  display: flex;
  flex: 1;
  gap: 8px 28px;
  margin: 0;
}
dt {
  color: var(--float-muted);
  font-size: 12px;
}
dd {
  margin: 2px 0 0;
  font-size: 14px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.met dd {
  color: #7dff9b;
}
button {
  min-height: 40px;
  padding: 0 24px;
  border: none;
  background: #ffd84f;
  color: #1a1030;
  font-size: 14px;
  font-weight: 700;
  clip-path: polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px);
}
button:disabled {
  background: rgba(140, 130, 190, 0.1);
  color: var(--muted);
  cursor: default;
}
button:focus-visible {
  outline: 2px solid var(--neon);
  outline-offset: -4px;
}
@media (max-width: 620px) {
  .fusion {
    flex-wrap: wrap;
    padding: 12px;
  }
  h3 {
    flex-basis: 100%;
  }
  dl {
    gap: 8px 18px;
  }
  button {
    flex-basis: 100%;
  }
}
</style>
