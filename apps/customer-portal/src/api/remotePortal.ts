import { TUTORIAL_MEDIA_TYPES } from './types'
import { PortalApiError } from './errors'
import {
  ResponseFormatError,
  parseReportEnvelope,
  parseReportListEnvelope,
  parseSessionEnvelope,
  parseTutorialEnvelope,
  parseTutorialPage,
  parseTutorialSeries,
} from './parsers'
import type {
  PortalApi,
  PortalReportDetail,
  PortalReportSummary,
  PortalSessionResult,
} from './types'

const API_PREFIX = '/customer_bugtags/portal/v1/projects'
const DEFAULT_TIMEOUT_MS = 15_000
const ERROR_CODE_MAX_LENGTH = 64
const SCREENSHOT_MAX_BYTES = 8 * 1024 * 1024

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface RemotePortalOptions {
  baseUrl: string
  timeoutMs?: number
  fetchFn?: FetchLike
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE'
  body?: unknown
  accept?: string
}

function projectPath(projectCode: string): string {
  return `${API_PREFIX}/${encodeURIComponent(projectCode)}`
}

function extractErrorCode(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null || !('error' in payload)) {
    return null
  }
  const code = (payload as { error: unknown }).error
  if (typeof code !== 'string' || !code.trim()) {
    return null
  }
  return code.trim().slice(0, ERROR_CODE_MAX_LENGTH)
}

function parseJsonText(text: string): unknown {
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function mapHttpError(status: number, code: string | null): PortalApiError {
  const message = `HTTP ${status}${code ? ` (${code})` : ''}`
  if (status === 401) return new PortalApiError('unauthorized', message, { status, code })
  if (status === 403) return new PortalApiError('forbidden', message, { status, code })
  if (status === 404) return new PortalApiError('not_found', message, { status, code })
  if (status === 409) return new PortalApiError('conflict', message, { status, code })
  if (status === 429) return new PortalApiError('rate_limited', message, { status, code })
  if (status === 400 || status === 415 || status === 422) {
    return new PortalApiError('validation', message, { status, code })
  }
  if (status >= 500) return new PortalApiError('server', message, { status, code })
  return new PortalApiError('unexpected', message, { status, code })
}

function parseResponse<T>(parser: (payload: unknown) => T, payload: unknown, status: number): T {
  try {
    return parser(payload)
  } catch (error) {
    if (error instanceof ResponseFormatError) {
      throw new PortalApiError('unexpected', `Invalid response: ${error.message}`, { status, cause: error })
    }
    throw error
  }
}

export function createRemotePortal(options: RemotePortalOptions): PortalApi {
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const fetchFn: FetchLike = options.fetchFn ?? ((input, init) => fetch(input, init))

  async function executeRequest<T>(
    path: string,
    requestOptions: RequestOptions,
    read: (response: Response, status: number) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const headers: Record<string, string> = {
      Accept: requestOptions.accept ?? 'application/json',
    }
    let body: string | undefined
    if (requestOptions.body !== undefined) {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(requestOptions.body)
    }
    try {
      const response = await fetchFn(`${baseUrl}${path}`, {
        method: requestOptions.method ?? 'GET',
        headers,
        body,
        signal: controller.signal,
        // 会话由服务端通过 HttpOnly Cookie 管理；跨源时需服务端允许携带凭据。
        credentials: 'include',
        cache: 'no-store',
      })
      return await read(response, response.status)
    } catch (error) {
      if (error instanceof PortalApiError) {
        throw error
      }
      if (controller.signal.aborted) {
        throw new PortalApiError('timeout', `Request timed out after ${timeoutMs}ms`, { cause: error })
      }
      throw new PortalApiError('network', 'Network request failed', { cause: error })
    } finally {
      clearTimeout(timer)
    }
  }

  async function request(
    path: string,
    init: Pick<RequestOptions, 'method' | 'body'> = {},
  ): Promise<{ payload: unknown; status: number }> {
    return executeRequest(path, { ...init, accept: 'application/json' }, async (response, status) => {
      const text = await response.text()
      const payload = parseJsonText(text)
      if (!response.ok) {
        throw mapHttpError(status, extractErrorCode(payload))
      }
      if (payload === undefined) {
        throw new PortalApiError('unexpected', 'Response body is empty or not JSON', { status })
      }
      return { payload, status }
    })
  }

  async function requestVoid(path: string, init: Pick<RequestOptions, 'method' | 'body'>): Promise<void> {
    return executeRequest(path, { ...init, accept: 'application/json' }, async (response, status) => {
      if (!response.ok) {
        const text = await response.text()
        throw mapHttpError(status, extractErrorCode(parseJsonText(text)))
      }
      await response.text()
    })
  }

  async function requestScreenshot(path: string): Promise<Blob> {
    return executeRequest(
      path,
      { accept: 'image/png, image/webp, image/jpeg' },
      async (response, status) => {
        if (!response.ok) {
          const text = await response.text()
          throw mapHttpError(status, extractErrorCode(parseJsonText(text)))
        }
        const contentType = (response.headers.get('Content-Type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
        if (!contentType.startsWith('image/')) {
          throw new PortalApiError('unexpected', `Unexpected screenshot content type: ${contentType || 'missing'}`, {
            status,
          })
        }
        const blob = await response.blob()
        if (blob.size === 0 || blob.size > SCREENSHOT_MAX_BYTES) {
          throw new PortalApiError('unexpected', `Screenshot size out of range: ${blob.size}`, { status })
        }
        return blob.type ? blob : new Blob([blob], { type: contentType })
      },
    )
  }

  function ensureReportId(reportId: number): void {
    if (!Number.isInteger(reportId) || reportId <= 0) {
      throw new PortalApiError('not_found', `Invalid report id: ${reportId}`)
    }
  }

  async function requestSession(path: string, init: Pick<RequestOptions, 'method' | 'body'> = {}): Promise<PortalSessionResult> {
    const { payload, status } = await request(path, init)
    return parseResponse(parseSessionEnvelope, payload, status)
  }

  return {
    mode: 'remote',
    async login(projectCode: string, accessKey: string): Promise<PortalSessionResult> {
      return requestSession(`${projectPath(projectCode)}/session`, {
        method: 'POST',
        body: { access_key: accessKey },
      })
    },
    async restoreSession(projectCode: string): Promise<PortalSessionResult> {
      return requestSession(`${projectPath(projectCode)}/session`)
    },
    async logout(projectCode: string): Promise<void> {
      await requestVoid(`${projectPath(projectCode)}/session`, { method: 'DELETE' })
    },
    async listReports(projectCode: string): Promise<PortalReportSummary[]> {
      const { payload, status } = await request(`${projectPath(projectCode)}/reports`)
      return parseResponse(parseReportListEnvelope, payload, status)
    },
    async getReport(projectCode: string, reportId: number): Promise<PortalReportDetail> {
      ensureReportId(reportId)
      const { payload, status } = await request(`${projectPath(projectCode)}/reports/${reportId}`)
      return parseResponse(parseReportEnvelope, payload, status)
    },
    async listTutorials(projectCode, query, page) {
      const params = new URLSearchParams({ q: query, page: String(page) })
      const { payload, status } = await request(`${projectPath(projectCode)}/tutorials?${params}`)
      return parseResponse(parseTutorialPage, payload, status)
    },

    async getTutorialSeries(projectCode, id, page) {
      ensureReportId(id)
      const params = new URLSearchParams({ page: String(page) })
      const { payload, status } = await request(`${projectPath(projectCode)}/tutorials/series/${id}?${params}`)
      return parseResponse(parseTutorialSeries, payload, status)
    },

    async getTutorial(projectCode, id) {
      ensureReportId(id)
      const { payload, status } = await request(`${projectPath(projectCode)}/tutorials/${id}`)
      return parseResponse(parseTutorialEnvelope, payload, status)
    },

    async getTutorialMedia(projectCode, tutorialId, stepId, imageId) {
      ensureReportId(tutorialId)
      ensureReportId(stepId)
      if (imageId !== undefined) ensureReportId(imageId)
      const query = imageId === undefined ? '' : `?image_id=${imageId}`
      return executeRequest(`${projectPath(projectCode)}/tutorials/${tutorialId}/steps/${stepId}/media${query}`,
        { accept: TUTORIAL_MEDIA_TYPES.join(', ') }, async (response, status) => {
          if (!response.ok) throw mapHttpError(status, extractErrorCode(parseJsonText(await response.text())))
          const content = await response.blob()
          if (!TUTORIAL_MEDIA_TYPES.some(type => type === content.type) || content.size > 25 * 1024 * 1024) {
            throw new PortalApiError('unexpected', 'Unsupported tutorial media', { status })
          }
          return content
        })
    },

    async getReportAttachment(projectCode: string, reportId: number, attachmentId: number): Promise<Blob> {
      ensureReportId(reportId)
      ensureReportId(attachmentId)
      return executeRequest(`${projectPath(projectCode)}/reports/${reportId}/attachments/${attachmentId}?inline=1`, { accept: '*/*' }, async (response, status) => {
        if (!response.ok) throw mapHttpError(status, extractErrorCode(parseJsonText(await response.text())))
        const blob = await response.blob()
        if (!blob.size || blob.size > 50 * 1024 * 1024) throw new PortalApiError('unexpected', 'Attachment size out of range', { status })
        const allowed = ['image/png', 'image/jpeg', 'image/webp', 'video/webm', 'video/mp4', 'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg']
        return allowed.includes(blob.type) ? blob : new Blob([blob], { type: 'application/octet-stream' })
      })
    },
    async getReportScreenshot(projectCode: string, reportId: number): Promise<Blob> {
      ensureReportId(reportId)
      return requestScreenshot(`${projectPath(projectCode)}/reports/${reportId}/screenshot`)
    },
    async reopenReport(projectCode, reportId, reason) {
      ensureReportId(reportId)
      const { payload, status } = await request(`${projectPath(projectCode)}/reports/${reportId}/reopen`, {
        method: 'POST',
        body: { reason },
      })
      return parseResponse(parseReportEnvelope, payload, status)
    },
    async acceptReport(projectCode: string, reportId: number, acceptorName: string): Promise<PortalReportDetail> {
      ensureReportId(reportId)
      const { payload, status } = await request(`${projectPath(projectCode)}/reports/${reportId}/acceptance`, {
        method: 'POST',
        body: { acceptor_name: acceptorName },
      })
      return parseResponse(parseReportEnvelope, payload, status)
    },
  }
}
