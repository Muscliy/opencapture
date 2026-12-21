<script setup lang="ts">
withDefaults(defineProps<{ mode?: 'list' | 'detail' | 'single' }>(), { mode: 'single' })
</script>

<template>
  <div class="issue-workspace" :class="`issue-workspace--${mode}`">
    <aside v-if="$slots.side" class="issue-workspace__side">
      <slot name="side" />
    </aside>
    <div class="issue-workspace__main">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.issue-workspace {
  min-width: 0;
}

.issue-workspace--list,
.issue-workspace--detail {
  display: grid;
  grid-template-columns: minmax(280px, 340px) minmax(0, 1fr);
  gap: var(--space-5);
  align-items: start;
}

.issue-workspace__side,
.issue-workspace__main {
  min-width: 0;
}

.issue-workspace--list .issue-workspace__side,
.issue-workspace--detail .issue-workspace__side {
  position: sticky;
  top: var(--space-4);
  max-height: calc(100vh - var(--space-8));
  padding-right: 2px;
  overflow-y: auto;
  overscroll-behavior-y: contain;
}

.issue-workspace--single .issue-workspace__side {
  display: none;
}

@media (max-width: 1199px) {
  .issue-workspace--list,
  .issue-workspace--detail {
    grid-template-columns: minmax(0, 1fr);
  }

  .issue-workspace--detail .issue-workspace__side {
    display: none;
  }

  .issue-workspace--list .issue-workspace__main {
    display: none;
  }

  .issue-workspace--list .issue-workspace__side,
  .issue-workspace--detail .issue-workspace__side {
    position: static;
    max-height: none;
    padding-right: 0;
    overflow: visible;
  }
}
</style>
