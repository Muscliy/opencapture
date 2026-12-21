<script setup lang="ts">
import PortalIcon from './PortalIcon.vue'

withDefaults(
  defineProps<{
    message: string | null
    title?: string
    retryLabel?: string
  }>(),
  { title: '加载失败', retryLabel: '重试' },
)

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div class="error-state panel" role="alert">
    <span class="error-state__icon"><PortalIcon name="alert" :size="24" /></span>
    <h2>{{ title }}</h2>
    <p>{{ message ?? '操作失败，请稍后重试。' }}</p>
    <button type="button" class="button button--primary" @click="emit('retry')">
      <PortalIcon name="refresh" :size="16" />
      {{ retryLabel }}
    </button>
  </div>
</template>

<style scoped>
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-8) var(--space-5);
  text-align: center;
}

.error-state__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.error-state p {
  max-width: 420px;
  color: var(--color-text-secondary);
}
</style>
