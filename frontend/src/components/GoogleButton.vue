<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { releaseGoogleButton, renderGoogleButton } from '../auth/google'

const props = defineProps<{ clientId: string }>()
const emit = defineEmits<{ credential: [credential: string] }>()

const host = ref<HTMLElement | null>(null)
const failed = ref(false)
const handler = (credential: string) => emit('credential', credential)

onMounted(async () => {
  try {
    await renderGoogleButton(host.value!, props.clientId, handler)
  } catch {
    failed.value = true
  }
})
onBeforeUnmount(() => releaseGoogleButton(handler))
</script>

<template>
  <div class="google">
    <div ref="host" />
    <span v-if="failed" class="failed">구글 로그인을 불러오지 못했어요.</span>
  </div>
</template>

<style scoped>
.google {
  display: flex;
  justify-content: center;
  min-height: 44px;
  /* 구글 버튼 iframe 둘레에 흰 배경이 생기지 않게 */
  color-scheme: light;
}
.failed {
  align-self: center;
  font-size: 13px;
  color: var(--muted);
}
</style>
