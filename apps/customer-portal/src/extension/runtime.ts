import { DEFAULT_REQUEST_TIMEOUT_MS, type PortalRuntimeConfig } from '@/config'

export const EXTENSION_SETTINGS_KEY = 'bugtagsSettings'

export interface ExtensionServerEndpoint {
  apiBaseUrl: string
  hostPattern: string
}

export type ExtensionGateReason = 'missing' | 'invalid' | 'unavailable' | 'permission' | 'error'

export interface ExtensionGateState {
  reason: ExtensionGateReason
  apiBaseUrl?: string
  hostPattern?: string
  errorMessage?: string
}

export type ExtensionResolution =
  | {
      status: 'ready'
      config: PortalRuntimeConfig
      endpoint: ExtensionServerEndpoint
      activeProject: string | null
    }
  | {
      status: 'gate'
      gate: ExtensionGateState
    }

export interface PermissionRequestResult {
  granted: boolean
  error?: string
}

interface ChromeStorageChange {
  oldValue?: unknown
  newValue?: unknown
}

interface ChromeStorageChangedEvent {
  addListener(listener: (changes: Record<string, ChromeStorageChange>, areaName: string) => void): void
  removeListener?(listener: (changes: Record<string, ChromeStorageChange>, areaName: string) => void): void
}

interface ChromePermissionsEvent {
  addListener(listener: () => void): void
  removeListener?(listener: () => void): void
}

export interface ChromeLike {
  storage?: {
    local?: {
      get(keys: string | string[]): Promise<Record<string, unknown>>
    }
    onChanged?: ChromeStorageChangedEvent
  }
  permissions?: {
    contains(permissions: { origins: string[] }): Promise<boolean>
    request(permissions: { origins: string[] }): Promise<boolean>
    onAdded?: ChromePermissionsEvent
    onRemoved?: ChromePermissionsEvent
  }
  runtime?: {
    id?: string
    sendMessage?(message: unknown): Promise<unknown> | void
    openOptionsPage?(): Promise<void> | void
    getURL?(path: string): string
  }
  tabs?: {
    create?(properties: { url: string; active?: boolean }): Promise<unknown> | unknown
  }
}

export interface ExtensionEnvironmentHandlers {
  onSettingsChanged?: () => void
  onPermissionsChanged?: () => void
  onFocus?: () => void
}

export function getChromeApi(): ChromeLike | undefined {
  const candidate = (globalThis as { chrome?: unknown }).chrome
  if (typeof candidate !== 'object' || candidate === null) return undefined
  return candidate as ChromeLike
}

export function parseExtensionServer(raw: unknown): ExtensionServerEndpoint | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  if (!value) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') return null
  if (url.protocol === 'http:') {
    if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return null
  } else if (url.protocol !== 'https:') {
    return null
  }
  if (!url.hostname) return null
  return {
    apiBaseUrl: url.origin,
    // Chrome host match patterns cannot include ports; this is the narrowest host permission for the configured server.
    hostPattern: `${url.protocol}//${url.hostname}/*`,
  }
}

export async function resolveExtensionPortal(
  chromeApi: ChromeLike | undefined = getChromeApi(),
): Promise<ExtensionResolution> {
  const local = chromeApi?.storage?.local
  if (!local) {
    return { status: 'gate', gate: { reason: 'unavailable' } }
  }
  let stored: Record<string, unknown>
  try {
    stored = await local.get(EXTENSION_SETTINGS_KEY)
  } catch {
    return { status: 'gate', gate: { reason: 'error', errorMessage: '无法读取扩展设置，请重新加载扩展后重试。' } }
  }
  const raw = stored[EXTENSION_SETTINGS_KEY]
  const settings = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : undefined
  const serverValue = settings?.server
  const projectCode = settings?.projectCode
  const activeProject = typeof settings?.profileId === 'string' &&
    typeof projectCode === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(projectCode) ? projectCode : null
  if (serverValue === undefined || serverValue === null || (typeof serverValue === 'string' && !serverValue.trim())) {
    return { status: 'gate', gate: { reason: 'missing' } }
  }
  const endpoint = parseExtensionServer(serverValue)
  if (!endpoint) {
    return { status: 'gate', gate: { reason: 'invalid' } }
  }
  const permissions = chromeApi?.permissions
  if (permissions?.contains) {
    let granted = false
    try {
      granted = await permissions.contains({ origins: [endpoint.hostPattern] })
    } catch {
      granted = false
    }
    if (!granted) {
      return {
        status: 'gate',
        gate: {
          reason: 'permission',
          apiBaseUrl: endpoint.apiBaseUrl,
          hostPattern: endpoint.hostPattern,
        },
      }
    }
  }
  return {
    status: 'ready',
    endpoint,
    activeProject,
    config: {
      mode: 'remote',
      apiBaseUrl: endpoint.apiBaseUrl,
      requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
    },
  }
}

export async function openExtensionOptions(
  chromeApi: ChromeLike | undefined = getChromeApi(),
): Promise<boolean> {
  const runtime = chromeApi?.runtime
  try {
    const optionsUrl = runtime?.getURL?.('options.html')
    if (optionsUrl && chromeApi?.tabs?.create) {
      await chromeApi.tabs.create({ url: optionsUrl, active: true })
      return true
    }
    if (runtime?.openOptionsPage) {
      await runtime.openOptionsPage()
      return true
    }
  } catch {
    return false
  }
  return false
}

export async function requestServerPermission(
  gate: ExtensionGateState,
  chromeApi: ChromeLike | undefined = getChromeApi(),
): Promise<PermissionRequestResult> {
  if (!gate.hostPattern) {
    return { granted: false, error: '缺少服务器权限目标，请先在扩展设置中配置服务器地址。' }
  }
  const permissions = chromeApi?.permissions
  if (!permissions?.request) {
    return { granted: false, error: '当前环境不支持申请扩展权限。' }
  }
  try {
    const granted = await permissions.request({ origins: [gate.hostPattern] })
    return granted ? { granted: true } : { granted: false, error: '未获得访问该服务器的权限，请重试。' }
  } catch {
    return { granted: false, error: '无法申请访问该服务器的权限，请检查扩展权限设置后重试。' }
  }
}

export function subscribeExtensionEnvironment(
  handlers: ExtensionEnvironmentHandlers,
  chromeApi: ChromeLike | undefined = getChromeApi(),
): () => void {
  const cleanups: Array<() => void> = []
  const changed = chromeApi?.storage?.onChanged
  if (changed) {
    const listener = (changes: Record<string, ChromeStorageChange>, areaName: string): void => {
      if (areaName === 'local' && Object.prototype.hasOwnProperty.call(changes, EXTENSION_SETTINGS_KEY)) {
        handlers.onSettingsChanged?.()
      }
    }
    changed.addListener(listener)
    cleanups.push(() => changed.removeListener?.(listener))
  }
  const permissions = chromeApi?.permissions
  const permissionListener = (): void => {
    handlers.onPermissionsChanged?.()
  }
  if (permissions?.onAdded) {
    permissions.onAdded.addListener(permissionListener)
    cleanups.push(() => permissions.onAdded?.removeListener?.(permissionListener))
  }
  if (permissions?.onRemoved) {
    permissions.onRemoved.addListener(permissionListener)
    cleanups.push(() => permissions.onRemoved?.removeListener?.(permissionListener))
  }
  if (typeof window !== 'undefined' && handlers.onFocus) {
    const focusListener = (): void => {
      handlers.onFocus?.()
    }
    window.addEventListener('focus', focusListener)
    cleanups.push(() => window.removeEventListener('focus', focusListener))
  }
  return () => {
    for (const cleanup of cleanups) cleanup()
  }
}
