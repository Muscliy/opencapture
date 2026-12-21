<script setup lang="ts">
import PortalIcon, { type PortalIconName } from './PortalIcon.vue'

withDefaults(
  defineProps<{
    icon?: PortalIconName
    title: string
    description?: string
  }>(),
  { icon: 'report', description: '' },
)
</script>

<template>
  <div class="empty-state panel">
    <span class="empty-state__icon"><PortalIcon :name="icon" :size="24" /></span>
    <h2>{{ title }}</h2>
    <p v-if="description">{{ description }}</p>
    <slot />
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-8) var(--space-5);
  text-align: center;
}

.empty-state__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: var(--color-neutral-soft);
  color: var(--color-text-secondary);
}

.empty-state p {
  max-width: 420px;
  color: var(--color-text-secondary);
}
</style>
