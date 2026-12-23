<script setup lang="ts">
import type { AchievementReward } from '../achievements/achievements'

defineProps<{ reward: AchievementReward }>()
</script>

<template>
  <span class="reward">
    <span v-if="reward.score">점수 +{{ reward.score }}</span>
    <span v-if="reward.crystals" class="crystals">
      <span class="diamond" role="img" aria-label="에테르 결정" />+{{ reward.crystals }}
    </span>
  </span>
</template>

<style scoped>
.reward {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.crystals {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.diamond {
  width: 7px;
  height: 7px;
  background: #c7a6ff;
  transform: rotate(45deg);
  box-shadow: 0 0 6px #c7a6ff;
}
</style>
