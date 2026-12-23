<script setup lang="ts">
import { computed } from 'vue'
import { nameParts } from '../achievements/achievements'

const props = defineProps<{ name: string }>()

const parts = computed(() => nameParts(props.name))
</script>

<template>
  <span v-if="parts.length === 1">{{ name }}</span>
  <!-- 제목은 원래 굵으므로, 강조할 글자가 있으면 나머지를 가늘게 해서 차이를 낸다 -->
  <span v-else class="mixed"><component :is="p.bold ? 'b' : 'span'" v-for="(p, i) in parts" :key="i">{{ p.text }}</component></span>
</template>

<style scoped>
.mixed {
  font-weight: 400;
}
.mixed b {
  font-weight: 900;
}
</style>
