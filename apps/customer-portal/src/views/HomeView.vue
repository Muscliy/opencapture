<script setup lang="ts">
import { computed } from 'vue'

import { usePortalApi } from '@/api/injection'
import { usePortalSession } from '@/composables/portalSession'
import { useReportList } from '@/composables/useReportList'
import ErrorState from '@/components/ErrorState.vue'
import LoadingState from '@/components/LoadingState.vue'
import PortalIcon from '@/components/PortalIcon.vue'

const api = usePortalApi()
const session = usePortalSession()

const projectName = computed(() => session.project.value?.name ?? '')
const projectCode = session.projectCode.value

const { reports, state, errorMessage, reload } = useReportList(api, projectCode, {
  onUnauthorized: () => session.expire(),
})

const counts = computed(() => {
  const bugs = reports.value.filter((report) => report.report_type === 'bug')
  const requests = reports.value.filter((report) => report.report_type === 'request')
  const pendingReports = reports.value.filter(
    (report) => report.status === 'pending_acceptance' && report.acceptance_status === 'pending',
  )
  return {
    bugTotal: bugs.length,
    bugPending: pendingReports.filter((report) => report.report_type === 'bug').length,
    requestTotal: requests.length,
    requestPending: pendingReports.filter((report) => report.report_type === 'request').length,
    pendingReports,
  }
})

const firstPendingRoute = computed(() => {
  const first = counts.value.pendingReports[0]
  if (!first) return null
  return {
    name: 'portal-report-detail',
    params: { projectCode, reportId: String(first.id) },
  }
})
</script>

<template>
  <div class="home-view">
    <header class="page-heading">
      <div>
        <p class="page-heading__eyebrow">{{ projectName }}</p>
        <h1>项目门户</h1>
      </div>
      <p v-if="state === 'ready'" class="page-heading__meta">共 {{ reports.length }} 条记录</p>
    </header>

    <LoadingState v-if="state === 'loading'" label="正在加载项目数据…" />
    <ErrorState v-else-if="state === 'error'" :message="errorMessage" @retry="reload" />

    <template v-else>
      <section v-if="firstPendingRoute" class="pending-callout" aria-label="待验收提醒">
        <div class="pending-callout__text">
          <span class="pending-callout__icon"><PortalIcon name="check" :size="18" /></span>
          <div>
            <strong>{{ counts.pendingReports.length }} 条记录等待验收</strong>
            <span>验收通过后，系统将自动关闭记录。</span>
          </div>
        </div>
        <RouterLink :to="firstPendingRoute" class="button button--primary button--sm">查看待验收</RouterLink>
      </section>

      <nav class="home-grid" aria-label="门户入口">
        <RouterLink
          :to="{ name: 'portal-issues', params: { projectCode } }"
          class="entry-card entry-card--bug"
        >
          <span class="entry-card__icon"><PortalIcon name="bug" :size="22" /></span>
          <span class="entry-card__title">问题</span>
          <span class="entry-card__meta">共 {{ counts.bugTotal }} 条记录</span>
          <span v-if="counts.bugPending" class="entry-card__highlight">{{ counts.bugPending }} 条待验收</span>
          <span class="entry-card__arrow" aria-hidden="true"><PortalIcon name="arrow-right" :size="18" /></span>
        </RouterLink>

        <RouterLink
          :to="{ name: 'portal-requests', params: { projectCode } }"
          class="entry-card entry-card--request"
        >
          <span class="entry-card__icon"><PortalIcon name="request" :size="22" /></span>
          <span class="entry-card__title">需求</span>
          <span class="entry-card__meta">共 {{ counts.requestTotal }} 条记录</span>
          <span v-if="counts.requestPending" class="entry-card__highlight">
            {{ counts.requestPending }} 条待验收
          </span>
          <span class="entry-card__arrow" aria-hidden="true"><PortalIcon name="arrow-right" :size="18" /></span>
        </RouterLink>

        <RouterLink :to="{ name: 'portal-flow', params: { projectCode } }" class="entry-card entry-card--flow">
          <span class="entry-card__icon"><PortalIcon name="flow" :size="22" /></span>
          <span class="entry-card__title">流程说明</span>
          <span class="entry-card__meta">处理、验收与关单流程</span>
          <span class="entry-card__arrow" aria-hidden="true"><PortalIcon name="arrow-right" :size="18" /></span>
        </RouterLink>
        <RouterLink :to="{ name: 'portal-tutorials', params: { projectCode } }" class="entry-card entry-card--flow">
          <span class="entry-card__icon"><PortalIcon name="book" :size="22" /></span>
          <span class="entry-card__title">使用教程</span>
          <span class="entry-card__meta">搜索功能与操作步骤</span>
          <span class="entry-card__arrow" aria-hidden="true"><PortalIcon name="arrow-right" :size="18" /></span>
        </RouterLink>
      </nav>
    </template>
  </div>
</template>

<style scoped>
.home-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.page-heading {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.page-heading__eyebrow {
  margin-bottom: var(--space-1);
  color: var(--color-primary);
  font-size: 13px;
  font-weight: 700;
}

.page-heading__meta {
  color: var(--color-text-secondary);
  font-size: 13px;
}

.pending-callout {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  padding: var(--space-4) var(--space-5);
  border: 1px solid var(--color-primary-border);
  border-radius: var(--radius-lg);
  background: var(--color-primary-soft);
  animation: fade-up 200ms ease both;
}

.pending-callout__text {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.pending-callout__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--color-primary);
  color: var(--color-on-primary);
}

.pending-callout__text div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pending-callout__text strong {
  font-size: 14px;
}

.pending-callout__text span {
  color: var(--color-text-secondary);
  font-size: 13px;
}

.home-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: var(--space-5);
}

.entry-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  min-height: 190px;
  padding: var(--space-6);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  box-shadow: var(--shadow-sm);
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast),
    transform var(--transition-fast);
}

.entry-card:hover {
  border-color: var(--color-primary-border);
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}

.entry-card__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-bottom: var(--space-2);
  border-radius: var(--radius-md);
}

.entry-card--bug .entry-card__icon {
  background: var(--color-danger-soft);
  color: var(--color-danger);
}

.entry-card--request .entry-card__icon {
  background: var(--color-info-soft);
  color: var(--color-info);
}

.entry-card--flow .entry-card__icon {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.entry-card__title {
  font-size: 18px;
  font-weight: 700;
}

.entry-card__meta {
  color: var(--color-text-secondary);
  font-size: 13px;
}

.entry-card__highlight {
  margin-top: var(--space-1);
  padding: 3px 9px;
  border: 1px solid var(--color-warning-border);
  border-radius: var(--radius-pill);
  background: var(--color-warning-soft);
  color: var(--color-warning);
  font-size: 12px;
  font-weight: 600;
}

.entry-card__arrow {
  position: absolute;
  top: var(--space-5);
  right: var(--space-5);
  color: var(--color-text-muted);
  transition:
    color var(--transition-fast),
    transform var(--transition-fast);
}

.entry-card:hover .entry-card__arrow {
  color: var(--color-primary);
  transform: translateX(2px);
}

@media (max-width: 520px) {
  .entry-card {
    min-height: 0;
    padding: var(--space-5);
  }
}
</style>
