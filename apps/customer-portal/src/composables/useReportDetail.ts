import { onBeforeUnmount, onMounted, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'

import { describePortalError } from '@/api/errorMessages'
import { isPortalApiError, isUnauthorizedError } from '@/api/errors'
import type { PortalApi, PortalReportDetail } from '@/api/types'

export type DetailState = 'loading' | 'ready' | 'not_found' | 'error'

export interface UseReportDetailOptions {
  onUnauthorized?: () => void
}

export interface UseReportDetailResult {
  report: Ref<PortalReportDetail | null>
  state: Ref<DetailState>
  errorMessage: Ref<string | null>
  refreshing: Ref<boolean>
  refreshError: Ref<string | null>
  reload: () => Promise<void>
  refresh: () => Promise<void>
  applyReport: (updated: PortalReportDetail) => void
}

export function useReportDetail(
  api: PortalApi,
  projectCode: string,
  reportId: MaybeRefOrGetter<number | null>,
  options: UseReportDetailOptions = {},
): UseReportDetailResult {
  const report = ref<PortalReportDetail | null>(null)
  const state = ref<DetailState>(toValue(reportId) === null ? 'not_found' : 'loading')
  const errorMessage = ref<string | null>(null)
  const refreshing = ref(false)
  const refreshError = ref<string | null>(null)
  let latestRequest = 0

  async function fetchReport(mode: 'initial' | 'refresh'): Promise<void> {
    const currentId = toValue(reportId)
    if (currentId === null) {
      report.value = null
      state.value = 'not_found'
      errorMessage.value = null
      refreshing.value = false
      refreshError.value = null
      return
    }
    const requestId = ++latestRequest
    const isRefresh = mode === 'refresh' && report.value !== null
    if (isRefresh) {
      refreshing.value = true
      refreshError.value = null
    } else {
      state.value = 'loading'
      errorMessage.value = null
    }
    let shouldClearRefreshing = isRefresh
    try {
      const result = await api.getReport(projectCode, currentId)
      if (requestId !== latestRequest) return
      report.value = result
      state.value = 'ready'
      refreshError.value = null
    } catch (error) {
      if (requestId !== latestRequest) return
      if (isUnauthorizedError(error)) {
        shouldClearRefreshing = false
        options.onUnauthorized?.()
        return
      }
      const message = describePortalError(error, 'detail')
      if (isPortalApiError(error) && error.kind === 'not_found' && !isRefresh) {
        report.value = null
        state.value = 'not_found'
        errorMessage.value = message
        shouldClearRefreshing = false
        return
      }
      if (isRefresh) {
        refreshError.value = message
      } else {
        state.value = 'error'
        errorMessage.value = message
      }
    } finally {
      if (requestId === latestRequest && shouldClearRefreshing) {
        refreshing.value = false
      }
    }
  }

  function applyReport(updated: PortalReportDetail): void {
    report.value = updated
    state.value = 'ready'
    refreshError.value = null
  }

  watch(
    () => toValue(reportId),
    (nextId, previousId) => {
      if (nextId === previousId) return
      latestRequest += 1
      refreshing.value = false
      refreshError.value = null
      errorMessage.value = null
      if (nextId === null) {
        report.value = null
        state.value = 'not_found'
        return
      }
      state.value = 'loading'
      void fetchReport('initial')
    },
  )

  onMounted(() => {
    if (toValue(reportId) !== null) {
      void fetchReport('initial')
    }
  })

  onBeforeUnmount(() => {
    latestRequest += 1
  })

  return {
    report,
    state,
    errorMessage,
    refreshing,
    refreshError,
    reload: () => fetchReport('initial'),
    refresh: () => fetchReport('refresh'),
    applyReport,
  }
}
