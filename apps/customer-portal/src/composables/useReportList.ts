import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

import { describePortalError } from '@/api/errorMessages'
import { isPortalApiError, isUnauthorizedError } from '@/api/errors'
import type { PortalApi, PortalReportSummary, ReportType } from '@/api/types'

export type ListState = 'loading' | 'ready' | 'error'

export interface UseReportListOptions {
  reportType?: ReportType
  onUnauthorized?: () => void
}

export interface UseReportListResult {
  reports: Ref<PortalReportSummary[]>
  state: Ref<ListState>
  errorMessage: Ref<string | null>
  reload: () => Promise<void>
}

export function useReportList(
  api: PortalApi,
  projectCode: string,
  options: UseReportListOptions = {},
): UseReportListResult {
  const reports = ref<PortalReportSummary[]>([])
  const state = ref<ListState>('loading')
  const errorMessage = ref<string | null>(null)
  let latestRequest = 0

  async function load(): Promise<void> {
    const requestId = ++latestRequest
    state.value = 'loading'
    errorMessage.value = null
    try {
      const all = await api.listReports(projectCode)
      if (requestId !== latestRequest) return
      reports.value = options.reportType
        ? all.filter((report) => report.report_type === options.reportType)
        : all
      state.value = 'ready'
    } catch (error) {
      if (requestId !== latestRequest) return
      if (isUnauthorizedError(error)) {
        options.onUnauthorized?.()
        return
      }
      if (isPortalApiError(error) && error.kind === 'not_found') {
        errorMessage.value = describePortalError(error, 'list')
      } else {
        errorMessage.value = describePortalError(error, 'list')
      }
      state.value = 'error'
    }
  }

  onMounted(() => {
    void load()
  })

  onBeforeUnmount(() => {
    latestRequest += 1
  })

  return { reports, state, errorMessage, reload: load }
}
