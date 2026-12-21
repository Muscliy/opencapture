<script setup lang="ts">
import IssueListPane from '@/components/IssueListPane.vue'
import IssueWorkspaceLayout from '@/components/IssueWorkspaceLayout.vue'
import PortalIcon from '@/components/PortalIcon.vue'
</script>

<template>
  <IssueWorkspaceLayout mode="list">
    <template #side>
      <IssueListPane />
    </template>
    <section class="issue-placeholder panel" aria-label="问题详情">
      <span class="issue-placeholder__icon"><PortalIcon name="bug" :size="26" /></span>
      <h2>选择一个问题查看详情</h2>
      <p>在左侧按状态筛选问题，选择后即可查看描述、截图、处理进度与验收记录。</p>
    </section>
  </IssueWorkspaceLayout>
</template>

<style scoped>
.issue-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  min-height: 360px;
  padding: var(--space-8) var(--space-6);
  text-align: center;
}

.issue-placeholder__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.issue-placeholder p {
  max-width: 360px;
  color: var(--color-text-secondary);
  font-size: 14px;
}
</style>
