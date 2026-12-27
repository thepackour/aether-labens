<script setup lang="ts">
import { computed } from 'vue'
import { textParts } from './steps'

const props = defineProps<{ text: string }>()
const parts = computed(() => textParts(props.text))
</script>

<template>
  <span class="guide-text">
    <component :is="part.strong ? 'b' : 'span'" v-for="(part, i) in parts" :key="i">{{ part.text }}</component>
  </span>
</template>

<style scoped>
.guide-text {
  color: var(--text);
  font-size: 15px;
  font-weight: 500;
  line-height: 1.5;
  text-align: center;
  text-shadow: var(--float-shadow);
  word-break: keep-all;
}
b {
  color: #fff;
  font-weight: 800;
}
</style>
