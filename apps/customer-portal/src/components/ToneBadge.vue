<script setup lang="ts">
import type { StatusTone } from '@/domain/reportDisplay'

withDefaults(defineProps<{ tone: StatusTone; label: string; size?: 'sm' | 'md' }>(), { size: 'md' })
</script>

<template>
  <span class="badge" :class="[`badge--${tone}`, `badge--${size}`]">{{ label }}</span>
</template>

<style scoped>
.badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
}

.badge--md {
  padding: 4px 10px;
  font-size: 12px;
}

.badge--sm {
  padding: 2px 8px;
  font-size: 11px;
}

.badge--neutral {
  background: var(--color-neutral-soft);
  border-color: var(--color-neutral-border);
  color: var(--color-neutral);
}

.badge--info {
  background: var(--color-info-soft);
  border-color: var(--color-info-border);
  color: var(--color-info);
}

.badge--warning {
  background: var(--color-warning-soft);
  border-color: var(--color-warning-border);
  color: var(--color-warning);
}

.badge--success {
  background: var(--color-success-soft);
  border-color: var(--color-success-border);
  color: var(--color-success);
}

.badge--danger {
  background: var(--color-danger-soft);
  border-color: var(--color-danger-border);
  color: var(--color-danger);
}
</style>
