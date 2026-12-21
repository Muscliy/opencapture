import type { PortalApiMode } from '@/api/types'

export const DEFAULT_REQUEST_TIMEOUT_MS = 15_000

export interface PortalRuntimeConfig {
  mode: PortalApiMode
  /** OS 系统服务源地址；留空表示与门户同源。 */
  apiBaseUrl: string
  requestTimeoutMs: number
}

export interface RuntimeEnv {
  readonly VITE_PORTAL_API_MODE?: string
  readonly VITE_PORTAL_API_BASE?: string
}

export function readRuntimeConfig(env: RuntimeEnv = import.meta.env): PortalRuntimeConfig {
  const rawMode = (env.VITE_PORTAL_API_MODE ?? '').trim()
  if (rawMode !== 'mock' && rawMode !== 'remote') {
    throw new Error(
      '缺少有效的 VITE_PORTAL_API_MODE（mock 或 remote）。请使用项目提供的 npm 脚本（dev / dev:remote / build / build:mock）。',
    )
  }
  return {
    mode: rawMode,
    apiBaseUrl: (env.VITE_PORTAL_API_BASE ?? '').trim().replace(/\/+$/, ''),
    requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
  }
}
