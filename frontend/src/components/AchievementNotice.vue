<script setup lang="ts">
import { ACHIEVEMENT_REWARDS, type AchievementInfo } from '../achievements/achievements'
import AchievementName from './AchievementName.vue'
import AchievementReward from './AchievementReward.vue'

defineProps<{ info: AchievementInfo }>()
</script>

<template>
  <section class="notice" role="status">
    <p class="label">업적 달성</p>
    <h2><AchievementName :name="info.name" /></h2>
    <p>{{ info.description }}</p>
    <AchievementReward :reward="ACHIEVEMENT_REWARDS[info.category]" />
  </section>
</template>

<style scoped>
.notice {
  text-align: right;
  text-shadow: var(--float-shadow);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.6;
  word-break: keep-all;
}
p {
  margin: 0;
}
.label {
  color: #ffd84f;
}
h2 {
  margin: 1px 0 2px;
  font-size: 15px;
  color: #fff;
}
</style>
