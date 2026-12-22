<script setup lang="ts">
import { ElTabs, ElTabPane } from 'element-plus/es/components/tabs/index.mjs'
import 'element-plus/es/components/tabs/style/css'
import 'element-plus/es/components/tab-pane/style/css'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { usePortalApi } from '@/api/injection'
import type { PortalReportDetail, PortalReportSummary } from '@/api/types'
import { usePortalSession } from '@/composables/portalSession'
import { useReportList } from '@/composables/useReportList'
import {
  REPORT_STATUS_LABELS,
  REPORT_STATUS_TABS,
  REPORT_STATUS_TONES,
  parseReportStatusFilter,
  type ReportStatusFilter,
} from '@/domain/reportDisplay'
import EmptyState from './EmptyState.vue'
import ErrorState from './ErrorState.vue'
import LoadingState from './LoadingState.vue'
import PortalIcon from './PortalIcon.vue'
import ToneBadge from './ToneBadge.vue'

const props = withDefaults(
  defineProps<{
    selectedReportId?: number | null
    liveReport?: PortalReportDetail | null
  }>(),
  { selectedReportId: null, liveReport: null },
)

const api = usePortalApi()
const session = usePortalSession()
const route = useRoute()
const router = useRouter()

const projectCode = session.projectCode.value

const { reports, state, errorMessage, reload } = useReportList(api, projectCode, {
  reportType: 'bug',
  onUnauthorized: () => session.expire(),
})

const selectedStatus = ref<ReportStatusFilter>(parseReportStatusFilter(route.query.status))
const searchQuery = ref(typeof route.query.q === 'string' ? route.query.q : '')

watch(
  () => route.query.status,
  (rawStatus) => {
    selectedStatus.value = parseReportStatusFilter(rawStatus)
  },
)

watch(
  () => route.query.q,
  (rawQuery) => {
    const next = typeof rawQuery === 'string' ? rawQuery : ''
    if (next !== searchQuery.value.trim()) {
      searchQuery.value = next
    }
  },
)

const normalizedQuery = computed(() => searchQuery.value.trim())

const searchFilteredReports = computed(() => {
  const query = normalizedQuery.value.toLowerCase()
  if (!query) return reports.value
  const idQuery = query.replace(/^#/, '')
  return reports.value.filter((report) => {
    const matchesId = idQuery.length > 0 && String(report.id).includes(idQuery)
    const matchesTitle = report.title.toLowerCase().includes(query)
    return matchesId || matchesTitle
  })
})

const statusCounts = computed<Record<ReportStatusFilter, number>>(() => {
  const counts: Record<ReportStatusFilter, number> = {
    all: searchFilteredReports.value.length,
    todo: 0,
    reopened: 0,
    in_progress: 0,
    pending_acceptance: 0,
    closed: 0,
  }
  for (const report of searchFilteredReports.value) {
    counts[report.status] += 1
  }
  return counts
})

const visibleReports = computed(() => {
  if (selectedStatus.value === 'all') return searchFilteredReports.value
  return searchFilteredReports.value.filter((report) => report.status === selectedStatus.value)
})

const activeStatusLabel = computed(
  () => REPORT_STATUS_TABS.find((tab) => tab.key === selectedStatus.value)?.label ?? '全部',
)

const filteredEmptyTitle = computed(() =>
  normalizedQuery.value
    ? '未找到匹配的问题'
    : selectedStatus.value === 'all'
      ? '暂无问题'
      : `暂无${activeStatusLabel.value}问题`,
)

const filteredEmptyDescription = computed(() =>
  normalizedQuery.value
    ? `当前${selectedStatus.value === 'all' ? '' : `${activeStatusLabel.value}筛选下`}没有编号或标题匹配“${normalizedQuery.value}”的问题。`
    : selectedStatus.value === 'all'
      ? '当前项目还没有已提交的问题。'
      : `当前项目没有${activeStatusLabel.value}的问题。`,
)

function detailRoute(report: PortalReportSummary) {
  const query: Record<string, string> = {}
  if (selectedStatus.value !== 'all') query.status = selectedStatus.value
  if (normalizedQuery.value) query.q = normalizedQuery.value
  return {
    name: 'portal-report-detail',
    params: { projectCode, reportId: String(report.id) },
    query,
  }
}

function isSelected(report: PortalReportSummary): boolean {
  return props.selectedReportId !== null && report.id === props.selectedReportId
}

function handleTabChange(name: string | number): void {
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

function syncSearchQuery(): void {
  const query = { ...route.query }
  const trimmed = normalizedQuery.value
  if (trimmed) {
    query.q = trimmed
  } else {
    delete query.q
  }
  const current = typeof route.query.q === 'string' ? route.query.q : ''
  if (current === trimmed) return
  void router.replace({ query })
}

function handleSearchInput(event: Event): void {
  searchQuery.value = (event.target as HTMLInputElement).value
  syncSearchQuery()
}

function clearSearch(): void {
  searchQuery.value = ''
  syncSearchQuery()
}

function syncLiveReport(): void {
  const live = props.liveReport
  if (!live || live.report_type !== 'bug') return
  const current = reports.value.find((report) => report.id === live.id)
  if (!current) return
  const next: PortalReportSummary = {
    id: current.id,
    report_type: live.report_type,
    title: live.title,
    reporter_name: live.reporter_name,
    status: live.status,
    acceptance_status: live.acceptance_status,
    assignee_name: live.assignee_name,
    created_at: live.created_at,
    updated_at: live.updated_at,
  }
  const changed = (Object.keys(next) as Array<keyof PortalReportSummary>).some(
    (key) => current[key] !== next[key],
  )
  if (!changed) return
  reports.value = reports.value.map((report) => (report.id === live.id ? next : report))
}

watch([() => props.liveReport, reports], syncLiveReport, { immediate: true })
</script>

<template>
  <div class="issue-list-pane">
    <header class="page-heading">
      <component :is="selectedReportId === null ? 'h1' : 'h2'" class="page-heading__title">问题</component>
      <p v-if="state === 'ready'" class="page-heading__meta">共 {{ visibleReports.length }} 条</p>
    </header>

    <LoadingState v-if="state === 'loading'" label="正在加载问题…" />
    <ErrorState v-else-if="state === 'error'" :message="errorMessage" @retry="reload" />
    <EmptyState
      v-else-if="reports.length === 0"
      icon="bug"
      title="暂无问题"
      description="当前项目还没有已提交的问题。"
    />
    <template v-else>
      <label class="issue-locator">
        <span class="visually-hidden">按编号或标题定位问题</span>
        <input
          class="issue-locator__input"
          type="search"
          :value="searchQuery"
          placeholder="按编号或标题定位"
          aria-label="按编号或标题定位问题"
          autocomplete="off"
          @input="handleSearchInput"
        />
        <button
          v-if="searchQuery"
          type="button"
          class="issue-locator__clear"
          aria-label="清空定位输入"
          @click="clearSearch"
        >
          <PortalIcon name="close" :size="14" />
        </button>
      </label>
      <ElTabs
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
        icon="bug"
        :title="filteredEmptyTitle"
        :description="filteredEmptyDescription"
      >
        <button v-if="normalizedQuery" type="button" class="button button--secondary button--sm" @click="clearSearch">
          清除定位
        </button>
      </EmptyState>
      <nav v-else class="issue-list panel" aria-label="问题列表">
        <RouterLink
          v-for="report in visibleReports"
          :key="report.id"
          class="issue-row"
          :class="{ 'issue-row--selected': isSelected(report) }"
          :to="detailRoute(report)"
          :aria-current="isSelected(report) ? 'page' : undefined"
          :title="report.title"
        >
          <span class="issue-row__body">
            <span class="issue-row__meta">
              <span class="issue-row__id">#{{ report.id }}</span>
              <ToneBadge
                size="sm"
                :tone="REPORT_STATUS_TONES[report.status]"
                :label="REPORT_STATUS_LABELS[report.status]"
              />
            </span>
            <span class="issue-row__title">{{ report.title }}</span>
          </span>
          <PortalIcon class="issue-row__chevron" name="arrow-right" :size="15" />
        </RouterLink>
      </nav>
    </template>
  </div>
</template>

<style scoped>
.issue-list-pane {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.page-heading {
  display: flex;
  align-items: baseline;
  gap: var(--space-3);
}

.page-heading__title {
  margin: 0;
  font-size: 18px;
  font-weight: 650;
  line-height: 1.3;
}

.page-heading__meta {
  color: var(--color-text-secondary);
  font-size: 13px;
}

.issue-locator {
  position: relative;
  display: flex;
  align-items: center;
  min-width: 0;
}

.issue-locator__input {
  width: 100%;
  height: 32px;
  min-width: 0;
  padding: 0 34px 0 var(--space-3);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font-size: 13px;
}

.issue-locator__input::placeholder {
  color: var(--color-text-muted);
}

.issue-locator__input::-webkit-search-cancel-button {
  display: none;
}

.issue-locator__input:focus {
  border-color: var(--color-primary);
  outline: none;
  box-shadow: 0 0 0 3px var(--color-focus-ring);
}

.issue-locator__clear {
  position: absolute;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
}

.issue-locator__clear:hover {
  background: var(--color-neutral-soft);
  color: var(--color-text);
}

.status-tabs {
  --el-color-primary: var(--color-primary);
  --el-text-color-primary: var(--color-text);
  --el-text-color-regular: var(--color-text-secondary);
  --el-border-color-light: var(--color-border);
  --el-font-family: var(--font-sans);
  min-width: 0;
}

.status-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
}

.status-tabs :deep(.el-tabs__nav-wrap::after) {
  height: 1px;
  background: var(--color-border);
}

.status-tabs :deep(.el-tabs__content) {
  display: none;
}

.status-tabs :deep(.el-tabs__item) {
  height: 32px;
  padding: 0 2px;
  color: var(--color-text-secondary);
  font-size: 12px;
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
  gap: 2px;
  white-space: nowrap;
}

.status-tab__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 14px;
  height: 16px;
  padding: 0 3px;
  border-radius: var(--radius-pill);
  background: var(--color-neutral-soft);
  color: var(--color-text-secondary);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  line-height: 1;
}

.status-tabs :deep(.el-tabs__item.is-active) .status-tab__count {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.issue-list {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--radius-sm);
  box-shadow: none;
}

.issue-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  padding: 6px var(--space-3);
  border-left: 3px solid transparent;
  color: var(--color-text);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.issue-row + .issue-row {
  border-top: 1px solid var(--color-border);
}

.issue-row:hover {
  background: var(--color-surface-subtle);
}

.issue-row:focus-visible {
  position: relative;
  z-index: 1;
  outline-offset: -3px;
}

.issue-row--selected {
  border-left-color: var(--color-primary);
  background: var(--color-primary-soft);
}

.issue-row--selected:hover {
  background: var(--color-primary-soft);
}

.issue-row__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.issue-row__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
}

.issue-row__id {
  color: var(--color-text-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  white-space: nowrap;
}

.issue-row__title {
  display: -webkit-box;
  overflow: hidden;
  color: var(--color-text);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 1;
}

.issue-row--selected .issue-row__title {
  color: var(--color-primary-active);
}

.issue-row__chevron {
  flex: none;
  color: var(--color-text-muted);
  opacity: 0.55;
}

.issue-row--selected .issue-row__chevron {
  color: var(--color-primary);
  opacity: 1;
}

</style>
