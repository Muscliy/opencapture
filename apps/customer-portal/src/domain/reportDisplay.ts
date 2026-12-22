import type { AcceptanceStatus, ReportStatus, ReportType } from '@/api/types'

export const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  bug: '问题',
  request: '需求',
}

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  todo: '打开',
  reopened: '重新打开',
  in_progress: '进行中',
  pending_acceptance: '已解决',
  closed: '已关闭',
}

export const ACCEPTANCE_STATUS_LABELS: Record<AcceptanceStatus, string> = {
  not_ready: '未进入验收',
  pending: '待验收',
  passed: '验收通过',
  failed: '验收未通过',
}

export type ReportStatusFilter = 'all' | ReportStatus

const REPORT_STATUS_FILTER_VALUES: readonly ReportStatusFilter[] = [
  'all',
  'todo',
  'reopened',
  'in_progress',
  'pending_acceptance',
  'closed',
]

export function parseReportStatusFilter(raw: unknown): ReportStatusFilter {
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' && (REPORT_STATUS_FILTER_VALUES as readonly string[]).includes(value)
    ? (value as ReportStatusFilter)
    : 'all'
}

export const REPORT_STATUS_TABS: ReadonlyArray<{ key: ReportStatusFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'todo', label: REPORT_STATUS_LABELS.todo },
  { key: 'reopened', label: REPORT_STATUS_LABELS.reopened },
  { key: 'in_progress', label: REPORT_STATUS_LABELS.in_progress },
  { key: 'pending_acceptance', label: REPORT_STATUS_LABELS.pending_acceptance },
  { key: 'closed', label: REPORT_STATUS_LABELS.closed },
]

export type StatusTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger'

export const REPORT_STATUS_TONES: Record<ReportStatus, StatusTone> = {
  todo: 'neutral',
  reopened: 'warning',
  in_progress: 'info',
  pending_acceptance: 'warning',
  closed: 'success',
}

export const ACCEPTANCE_STATUS_TONES: Record<AcceptanceStatus, StatusTone> = {
  not_ready: 'neutral',
  pending: 'warning',
  passed: 'success',
  failed: 'danger',
}

export type ProgressStepState = 'done' | 'current' | 'upcoming' | 'failed'

export interface ProgressStep {
  key: ReportStatus
  label: string
  state: ProgressStepState
}

const PROGRESS_ORDER: readonly ReportStatus[] = ['todo', 'in_progress', 'pending_acceptance', 'closed']

export function buildProgressSteps(status: ReportStatus, acceptanceStatus: AcceptanceStatus): ProgressStep[] {
  const order: readonly ReportStatus[] = status === 'reopened'
    ? ['todo', 'reopened', 'in_progress', 'pending_acceptance', 'closed'] : PROGRESS_ORDER
  const currentIndex = order.indexOf(status)
  return order.map((key, index) => {
    let state: ProgressStepState
    if (index < currentIndex) {
      state = 'done'
    } else if (index === currentIndex) {
      state = 'current'
    } else {
      state = 'upcoming'
    }
    if (acceptanceStatus === 'failed' && key === 'pending_acceptance' && index >= currentIndex) {
      state = 'failed'
    }
    return { key, label: REPORT_STATUS_LABELS[key], state }
  })
}

export function parseReportId(raw: string): number | null {
  const text = raw.trim()
  if (!/^[1-9]\d*$/.test(text)) {
    return null
  }
  const value = Number(text)
  return Number.isSafeInteger(value) ? value : null
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return '—'
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  const pad = (value: number): string => String(value).padStart(2, '0')
  const year = date.getFullYear()
  const month = pad(date.getMonth() + 1)
  const day = pad(date.getDate())
  const hours = pad(date.getHours())
  const minutes = pad(date.getMinutes())
  return `${year}年${month}月${day}日 ${hours}:${minutes}`
}
