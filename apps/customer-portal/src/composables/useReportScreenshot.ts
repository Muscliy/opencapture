import { onBeforeUnmount, onMounted, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'

import { describePortalError } from '@/api/errorMessages'
import { isUnauthorizedError } from '@/api/errors'
import type { PortalApi } from '@/api/types'

export type ScreenshotState = 'loading' | 'ready' | 'error'

export interface UseReportScreenshotOptions {
  onUnauthorized?: () => void
}

export interface UseReportScreenshotResult {
  state: Ref<ScreenshotState>
  objectUrl: Ref<string | null>
  errorMessage: Ref<string | null>
  reload: () => Promise<void>
}

export function useReportScreenshot(
  api: PortalApi,
  projectCode: string,
  reportId: MaybeRefOrGetter<number | null>,
  options: UseReportScreenshotOptions = {},
): UseReportScreenshotResult {
  const state = ref<ScreenshotState>(toValue(reportId) === null ? 'error' : 'loading')
  const objectUrl = ref<string | null>(null)
  const errorMessage = ref<string | null>(null)
  let latestRequest = 0
  let activeObjectUrl: string | null = null

  function releaseObjectUrl(): void {
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl)
      activeObjectUrl = null
    }
  }

  async function load(): Promise<void> {
    const currentId = toValue(reportId)
    if (currentId === null) {
      releaseObjectUrl()
      objectUrl.value = null
      state.value = 'error'
      return
    }
    const requestId = ++latestRequest
    state.value = 'loading'
    errorMessage.value = null
    try {
      const blob = await api.getReportScreenshot(projectCode, currentId)
      if (requestId !== latestRequest) return
      releaseObjectUrl()
      const nextUrl = URL.createObjectURL(blob)
      activeObjectUrl = nextUrl
      objectUrl.value = nextUrl
      state.value = 'ready'
    } catch (error) {
      if (requestId !== latestRequest) return
      if (isUnauthorizedError(error)) {
        options.onUnauthorized?.()
        return
      }
      releaseObjectUrl()
      objectUrl.value = null
      errorMessage.value = describePortalError(error, 'screenshot')
      state.value = 'error'
    }
  }

  watch(
    () => toValue(reportId),
    (nextId, previousId) => {
      if (nextId === previousId) return
      latestRequest += 1
      releaseObjectUrl()
      objectUrl.value = null
      errorMessage.value = null
      if (nextId === null) {
        state.value = 'error'
        return
      }
      state.value = 'loading'
      void load()
    },
  )

  onMounted(() => {
    if (toValue(reportId) !== null) {
      void load()
    }
  })

  onBeforeUnmount(() => {
    latestRequest += 1
    releaseObjectUrl()
    objectUrl.value = null
  })

  return { state, objectUrl, errorMessage, reload: load }
}
