<script setup lang="ts">
import { nameParts } from '../achievements/achievements'

defineProps<{ name: string }>()
</script>

<template>
  <span><component :is="p.italic ? 'i' : 'span'" v-for="(p, i) in nameParts(name)" :key="i">{{ p.text }}</component></span>
</template>
