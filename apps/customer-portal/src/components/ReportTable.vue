<script setup lang="ts">
import { ElTable, ElTableColumn } from 'element-plus/es/components/table/index.mjs'
import 'element-plus/es/components/table/style/css'
import { useRouter } from 'vue-router'

import type { PortalReportSummary } from '@/api/types'
import {
  ACCEPTANCE_STATUS_LABELS,
  ACCEPTANCE_STATUS_TONES,
  REPORT_STATUS_LABELS,
  REPORT_STATUS_TONES,
  formatDateTime,
  type ReportStatusFilter,
} from '@/domain/reportDisplay'
import ToneBadge from './ToneBadge.vue'

const props = withDefaults(
  defineProps<{
    reports: PortalReportSummary[]
    projectCode: string
    reportTypeLabel: string
    statusFilter?: ReportStatusFilter
  }>(),
  { statusFilter: 'all' },
)

const router = useRouter()

function detailRoute(row: PortalReportSummary | Record<PropertyKey, unknown>) {
  return {
    name: 'portal-report-detail',
    params: { projectCode: props.projectCode, reportId: String((row as { id: unknown }).id) },
    query: props.statusFilter === 'all' ? {} : { status: props.statusFilter },
  }
}

function openReport(row: PortalReportSummary): void {
  void router.push(detailRoute(row))
}

function rowClassName(): string {
  return 'report-table__row'
}
</script>

<template>
  <div
    class="report-table-scroll"
    role="region"
    :aria-label="`${reportTypeLabel}列表，可横向滚动查看全部列`"
    tabindex="0"
  >
    <div class="report-table-scroll__content">
      <ElTable
        class="report-table"
        :data="reports"
        row-key="id"
        :border="false"
        table-layout="fixed"
        :row-class-name="rowClassName"
        @row-click="openReport"
      >
        <ElTableColumn label="编号" width="78">
          <template #default="{ row }">
            <span class="report-table__id">#{{ row.id }}</span>
          </template>
        </ElTableColumn>

        <ElTableColumn label="标题" min-width="280">
          <template #default="{ row }">
            <div class="report-table__title-cell">
              <RouterLink class="report-table__title-link" :to="detailRoute(row)" @click.stop>
                {{ row.title }}
              </RouterLink>
              <span class="report-table__reporter">上报人：{{ row.reporter_name }}</span>
            </div>
          </template>
        </ElTableColumn>

        <ElTableColumn label="处理状态" width="100">
          <template #default="{ row }">
            <ToneBadge
              size="sm"
              :tone="REPORT_STATUS_TONES[row.status as keyof typeof REPORT_STATUS_TONES]"
              :label="REPORT_STATUS_LABELS[row.status as keyof typeof REPORT_STATUS_LABELS]"
            />
          </template>
        </ElTableColumn>

        <ElTableColumn label="验收状态" width="112">
          <template #default="{ row }">
            <ToneBadge
              size="sm"
              :tone="ACCEPTANCE_STATUS_TONES[row.acceptance_status as keyof typeof ACCEPTANCE_STATUS_TONES]"
              :label="ACCEPTANCE_STATUS_LABELS[row.acceptance_status as keyof typeof ACCEPTANCE_STATUS_LABELS]"
            />
          </template>
        </ElTableColumn>

        <ElTableColumn label="修复人" width="132">
          <template #default="{ row }">
            <span :class="{ 'report-table__muted': !row.assignee_name }">{{ row.assignee_name ?? '待分派' }}</span>
          </template>
        </ElTableColumn>

        <ElTableColumn label="上报时间" width="166">
          <template #default="{ row }">
            <span class="report-table__time">{{ formatDateTime(row.created_at) }}</span>
          </template>
        </ElTableColumn>
      </ElTable>
    </div>
  </div>
</template>

<style scoped>
.report-table-scroll {
  --el-color-primary: var(--color-primary);
  --el-color-primary-light-9: var(--color-primary-soft);
  --el-text-color-primary: var(--color-text);
  --el-text-color-regular: var(--color-text-secondary);
  --el-text-color-secondary: var(--color-text-muted);
  --el-border-color: var(--color-border);
  --el-border-color-lighter: var(--color-border);
  --el-fill-color-lighter: var(--color-surface-subtle);
  --el-fill-color-light: var(--color-neutral-soft);
  --el-table-bg-color: var(--color-surface);
  --el-table-tr-bg-color: var(--color-surface);
  --el-table-header-bg-color: var(--color-surface-subtle);
  --el-table-row-hover-bg-color: var(--color-primary-soft);
  --el-table-border-color: var(--color-border);
  --el-table-header-text-color: var(--color-text-secondary);
  --el-table-text-color: var(--color-text);
  --el-font-family: var(--font-sans);

  max-width: 100%;
  min-width: 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  box-shadow: var(--shadow-sm);
}

.report-table-scroll:focus-visible {
  outline: 3px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.report-table-scroll__content {
  min-width: 880px;
}

.report-table {
  width: 100%;
  font-family: var(--font-sans);
}

.report-table :deep(.el-table__inner-wrapper::before) {
  display: none;
}

.report-table :deep(th.el-table__cell) {
  padding: 11px 0;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface-subtle);
}

.report-table :deep(td.el-table__cell) {
  padding: 14px 0;
  border-bottom: 1px solid var(--color-border);
}

.report-table :deep(.el-table__body tr:last-child td.el-table__cell) {
  border-bottom: none;
}

.report-table :deep(.el-table__cell .cell) {
  padding: 0 var(--space-4);
  line-height: 1.55;
}

.report-table :deep(.el-table__header .cell) {
  color: var(--color-text-secondary);
  font-size: 12px;
  font-weight: 600;
}

.report-table :deep(.el-table__body) {
  color: var(--color-text);
  font-size: 13px;
}

.report-table :deep(.el-table__body tr.report-table__row) {
  cursor: pointer;
}

.report-table :deep(.el-table__body tr.report-table__row:focus-within) {
  background: var(--color-primary-soft);
}

.report-table__id {
  color: var(--color-text-muted);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  white-space: nowrap;
}

.report-table__title-cell {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.report-table__title-link {
  color: var(--color-text);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: normal;
  word-break: break-word;
}

.report-table__title-link:hover {
  color: var(--color-primary);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.report-table__title-link:focus-visible {
  border-radius: 2px;
  color: var(--color-primary);
}

.report-table__reporter {
  color: var(--color-text-muted);
  font-size: 12px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.report-table__muted {
  color: var(--color-text-muted);
}

.report-table__time {
  color: var(--color-text-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
