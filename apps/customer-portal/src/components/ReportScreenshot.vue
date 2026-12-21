<script setup lang="ts">
import type { ScreenshotState } from '@/composables/useReportScreenshot'
import PortalIcon from './PortalIcon.vue'

defineProps<{
  state: ScreenshotState
  objectUrl: string | null
  errorMessage: string | null
  alt: string
}>()

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <section class="panel screenshot-panel" aria-labelledby="screenshot-title">
    <div class="screenshot-panel__header">
      <h2 id="screenshot-title">截图</h2>
      <a
        v-if="state === 'ready' && objectUrl"
        :href="objectUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="screenshot-panel__open"
      >
        <PortalIcon name="eye" :size="15" />
        在新窗口查看大图
      </a>
    </div>

    <div v-if="state === 'loading'" class="screenshot-panel__state" role="status">
      <span class="screenshot-panel__spinner" aria-hidden="true"></span>
      <span>正在加载截图…</span>
    </div>

    <div
      v-else-if="state === 'error'"
      class="screenshot-panel__state screenshot-panel__state--error"
      role="alert"
    >
      <PortalIcon name="alert" :size="18" />
      <span>{{ errorMessage ?? '截图暂不可用' }}</span>
      <button type="button" class="button button--secondary button--sm" @click="emit('retry')">重试</button>
    </div>

    <figure v-else-if="objectUrl" class="screenshot-panel__frame">
      <img :src="objectUrl" :alt="alt" class="screenshot-panel__image" />
    </figure>
  </section>
</template>

<style scoped>
.screenshot-panel {
  padding: var(--space-5) var(--space-6);
}

.screenshot-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.screenshot-panel__header h2 {
  font-size: 16px;
}

.screenshot-panel__open {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--color-primary);
  font-size: 13px;
  font-weight: 600;
}

.screenshot-panel__open:hover {
  color: var(--color-primary-hover);
}

.screenshot-panel__state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  min-height: 140px;
  padding: var(--space-5) var(--space-4);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
  color: var(--color-text-secondary);
  font-size: 14px;
  text-align: center;
}

.screenshot-panel__state--error {
  flex-wrap: wrap;
  border-color: var(--color-danger-border);
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.screenshot-panel__spinner {
  width: 18px;
  height: 18px;
  border: 2px solid var(--color-border-strong);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 800ms linear infinite;
}

.screenshot-panel__frame {
  margin: 0;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-subtle);
}

.screenshot-panel__image {
  display: block;
  width: 100%;
  max-height: 440px;
  object-fit: contain;
}

@media (max-width: 560px) {
  .screenshot-panel {
    padding: var(--space-4);
  }
}
</style>
