<script setup lang="ts">
import type { ProgressStep } from '@/domain/reportDisplay'
import PortalIcon from './PortalIcon.vue'

defineProps<{ steps: ProgressStep[] }>()
</script>

<template>
  <ol class="timeline">
    <li
      v-for="(step, index) in steps"
      :key="step.key"
      class="timeline__step"
      :class="[`timeline__step--${step.state}`, { 'timeline__step--last': index === steps.length - 1 }]"
      :aria-current="step.state === 'current' ? 'step' : undefined"
    >
      <span class="timeline__marker" aria-hidden="true">
        <PortalIcon
          v-if="step.state === 'done' || (step.state === 'current' && step.key === 'closed')"
          name="check"
          :size="13"
        />
        <PortalIcon v-else-if="step.state === 'failed'" name="close" :size="13" />
        <span v-else class="timeline__index">{{ index + 1 }}</span>
      </span>
      <span class="timeline__label">
        {{ step.label }}
        <span v-if="step.state === 'failed'" class="timeline__failed-note">未通过</span>
      </span>
    </li>
  </ol>
</template>

<style scoped>
.timeline {
  display: flex;
  padding: 0;
  margin: var(--space-4) 0 0;
  list-style: none;
}

.timeline__step {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  color: var(--color-text-muted);
  font-size: 13px;
  font-weight: 600;
  text-align: center;
}

.timeline__step:not(.timeline__step--last)::after {
  position: absolute;
  top: 13px;
  left: calc(50% + 18px);
  width: calc(100% - 36px);
  height: 2px;
  background: var(--color-border);
  content: '';
}

.timeline__step--done:not(.timeline__step--last)::after {
  background: var(--color-primary);
}

.timeline__marker {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 2px solid var(--color-border-strong);
  border-radius: 50%;
  background: var(--color-surface);
  color: var(--color-text-muted);
  font-size: 12px;
}

.timeline__step--done {
  color: var(--color-text);
}

.timeline__step--done .timeline__marker {
  border-color: var(--color-primary);
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.timeline__step--current {
  color: var(--color-primary);
}

.timeline__step--current .timeline__marker {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  color: var(--color-primary);
  box-shadow: 0 0 0 4px var(--color-primary-soft);
}

.timeline__step--failed {
  color: var(--color-danger);
}

.timeline__step--failed .timeline__marker {
  border-color: var(--color-danger);
  background: var(--color-danger);
  color: var(--color-on-primary);
}

.timeline__label {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.timeline__failed-note {
  font-size: 11px;
  font-weight: 600;
}

@media (max-width: 420px) {
  .timeline__step {
    font-size: 12px;
  }

  .timeline__step:not(.timeline__step--last)::after {
    left: calc(50% + 16px);
    width: calc(100% - 32px);
  }
}
</style>
