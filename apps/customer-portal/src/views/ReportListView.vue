<script setup lang="ts">
import { ElTabs, ElTabPane } from 'element-plus/es/components/tabs/index.mjs'
import 'element-plus/es/components/tabs/style/css'
import 'element-plus/es/components/tab-pane/style/css'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { usePortalApi } from '@/api/injection'
import type { ReportType } from '@/api/types'
import { usePortalSession } from '@/composables/portalSession'
import { useReportList } from '@/composables/useReportList'
import {
  REPORT_STATUS_TABS,
  REPORT_TYPE_LABELS,
  parseReportStatusFilter,
  type ReportStatusFilter,
} from '@/domain/reportDisplay'
import EmptyState from '@/components/EmptyState.vue'
import ErrorState from '@/components/ErrorState.vue'
import LoadingState from '@/components/LoadingState.vue'
import ReportTable from '@/components/ReportTable.vue'

const props = defineProps<{ reportType: ReportType }>()

const api = usePortalApi()
const session = usePortalSession()
const route = useRoute()
const router = useRouter()

const projectCode = session.projectCode.value

const { reports, state, errorMessage, reload } = useReportList(api, projectCode, {
  reportType: props.reportType,
  onUnauthorized: () => session.expire(),
})

const title = computed(() => REPORT_TYPE_LABELS[props.reportType])
const isBugList = computed(() => props.reportType === 'bug')
const emptyIcon = computed(() => (props.reportType === 'bug' ? 'bug' : 'request'))
const emptyDescription = computed(() =>
  props.reportType === 'bug' ? '当前项目还没有已提交的问题。' : '当前项目还没有已提交的需求。',
)

const selectedStatus = ref<ReportStatusFilter>(
  isBugList.value ? parseReportStatusFilter(route.query.status) : 'all',
)

watch(
  () => route.query.status,
  (rawStatus) => {
    if (!isBugList.value) return
    selectedStatus.value = parseReportStatusFilter(rawStatus)
  },
)

const statusCounts = computed<Record<ReportStatusFilter, number>>(() => {
  const counts: Record<ReportStatusFilter, number> = {
    all: reports.value.length,
    todo: 0,
    reopened: 0,
    in_progress: 0,
    pending_acceptance: 0,
    closed: 0,
  }
  for (const report of reports.value) {
    counts[report.status] += 1
  }
  return counts
})

const visibleReports = computed(() => {
  if (!isBugList.value || selectedStatus.value === 'all') return reports.value
  return reports.value.filter((report) => report.status === selectedStatus.value)
})

const activeStatusLabel = computed(
  () => REPORT_STATUS_TABS.find((tab) => tab.key === selectedStatus.value)?.label ?? '全部',
)

const filteredEmptyTitle = computed(() =>
  selectedStatus.value === 'all' ? `暂无${title.value}` : `暂无${activeStatusLabel.value}${title.value}`,
)

const filteredEmptyDescription = computed(() =>
  selectedStatus.value === 'all'
    ? emptyDescription.value
    : `当前项目没有${activeStatusLabel.value}的${title.value}。`,
)

function handleTabChange(name: string | number): void {
  if (!isBugList.value) return
  const value = parseReportStatusFilter(name)
  if (value === selectedStatus.value) return
  selectedStatus.value = value
  const query = { ...route.query }
  if (value === 'all') {
    delete query.status
  } else {
    query.status = value
  }
  void router.replace({ query })
}
</script>

<template>
  <div class="list-view">
    <header class="page-heading">
      <h1>{{ title }}</h1>
      <p v-if="state === 'ready'" class="page-heading__meta">共 {{ visibleReports.length }} 条</p>
    </header>

    <LoadingState v-if="state === 'loading'" :label="`正在加载${title}…`" />
    <ErrorState v-else-if="state === 'error'" :message="errorMessage" @retry="reload" />
    <EmptyState
      v-else-if="reports.length === 0"
      :icon="emptyIcon"
      :title="`暂无${title}`"
      :description="emptyDescription"
    />
    <template v-else>
      <ElTabs
        v-if="isBugList"
        class="status-tabs"
        :model-value="selectedStatus"
        @tab-change="handleTabChange"
      >
        <ElTabPane v-for="tab in REPORT_STATUS_TABS" :key="tab.key" :name="tab.key">
          <template #label>
            <span class="status-tab">
              {{ tab.label }}
              <span class="status-tab__count">{{ statusCounts[tab.key] }}</span>
            </span>
          </template>
        </ElTabPane>
      </ElTabs>
      <EmptyState
        v-if="visibleReports.length === 0"
        :icon="emptyIcon"
        :title="filteredEmptyTitle"
        :description="filteredEmptyDescription"
      />
      <ReportTable
        v-else
        :reports="visibleReports"
        :project-code="projectCode"
        :report-type-label="title"
        :status-filter="isBugList ? selectedStatus : 'all'"
      />
    </template>
  </div>
</template>

<style scoped>
.list-view {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  min-width: 0;
}

.page-heading {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
}

.page-heading__meta {
  color: var(--color-text-secondary);
  font-size: 13px;
}

.status-tabs {
  --el-color-primary: var(--color-primary);
  --el-text-color-primary: var(--color-text);
  --el-text-color-regular: var(--color-text-secondary);
  --el-border-color-light: var(--color-border);
  --el-font-family: var(--font-sans);
}

.status-tabs :deep(.el-tabs__header) {
  margin-bottom: var(--space-4);
}

.status-tabs :deep(.el-tabs__nav-wrap::after) {
  height: 1px;
  background: var(--color-border);
}

.status-tabs :deep(.el-tabs__content) {
  display: none;
}

.status-tabs :deep(.el-tabs__item) {
  height: 40px;
  padding: 0 var(--space-4);
  color: var(--color-text-secondary);
  font-size: 14px;
  font-weight: 600;
}

.status-tabs :deep(.el-tabs__item:first-child) {
  padding-left: 0;
}

.status-tabs :deep(.el-tabs__item.is-active),
.status-tabs :deep(.el-tabs__item:hover) {
  color: var(--color-primary);
}

.status-tabs :deep(.el-tabs__active-bar) {
  height: 2px;
  background: var(--color-primary);
}

.status-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.status-tab__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--color-neutral-soft);
  color: var(--color-text-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  line-height: 1;
}

.status-tabs :deep(.el-tabs__item.is-active) .status-tab__count {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

@media (max-width: 640px) {
  .status-tabs :deep(.el-tabs__item) {
    padding: 0 5px;
    font-size: 12px;
  }

  .status-tabs :deep(.el-tabs__item:first-child) {
    padding-left: 0;
  }

  .status-tab {
    gap: 3px;
  }

  .status-tab__count {
    min-width: 16px;
    height: 16px;
    padding: 0 3px;
    font-size: 10px;
  }
}
</style>
