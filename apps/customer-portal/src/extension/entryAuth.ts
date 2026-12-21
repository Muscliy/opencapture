import { getChromeApi, type ChromeLike } from '@/extension/runtime'
import type {
  PortalEntryAuth,
  PortalEntryAuthorizeOutcome,
  PortalEntryAuthorizeReason,
  PortalEntryCancelReason,
  PortalEntryClaim,
} from '@/composables/portalEntryAuth'

export const PORTAL_ENTRY_MESSAGE_VERSION = 1 as const
export const PORTAL_ENTRY_CLAIM = 'tyh-portal:entry-claim' as const
export const PORTAL_ENTRY_AUTHORIZE = 'tyh-portal:entry-authorize' as const
export const PORTAL_ENTRY_CANCEL = 'tyh-portal:entry-cancel' as const
export const PORTAL_ENTRY_AUTHORIZE_RESULT = 'tyh-portal:entry-authorize-result' as const

export const EXTENSION_PROJECT_CODE_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/

const CLAIM_TIMEOUT_MS = 2_000
const AUTHORIZE_TIMEOUT_MS = 20_000

export type PortalEntryClaimDenyReason =
  | 'not_available'
  | 'unsupported'
  | 'expired'
  | 'snapshot_mismatch'
  | 'permission_required'

export type PortalEntryClaimResponse =
  | {
      version: typeof PORTAL_ENTRY_MESSAGE_VERSION
      ok: true
      entryId: string
      server: string
      projectCode: string
      expiresAt?: string
    }
  | {
      version: typeof PORTAL_ENTRY_MESSAGE_VERSION
      ok: false
      reason: PortalEntryClaimDenyReason
    }

export interface PortalEntryAuthorizeRequest {
  version: typeof PORTAL_ENTRY_MESSAGE_VERSION
  type: typeof PORTAL_ENTRY_AUTHORIZE
  requestId: string
  entryId: string
  server: string
  projectCode: string
}

export interface PortalEntryCancelRequest {
  version: typeof PORTAL_ENTRY_MESSAGE_VERSION
  type: typeof PORTAL_ENTRY_CANCEL
  entryId: string
  requestId?: string
  reason: PortalEntryCancelReason
}

export interface PortalEntryAuthAdapter {
  claim(): Promise<PortalEntryClaimResponse>
  authorize(request: PortalEntryAuthorizeRequest): Promise<PortalEntryAuthorizeOutcome>
  cancel(request: PortalEntryCancelRequest): Promise<void> | void
}

export interface PortalEntryAuthController extends PortalEntryAuth {
  claimEntry(): Promise<PortalEntryClaim | null>
  dispose(): void
}

export interface PortalEntryAuthControllerOptions {
  expectedServer?: string
  createRequestId?: () => string
}

const CLAIM_DENY_REASONS: readonly PortalEntryClaimDenyReason[] = [
  'not_available',
  'unsupported',
  'expired',
  'snapshot_mismatch',
  'permission_required',
]

const AUTHORIZE_REASONS: readonly PortalEntryAuthorizeReason[] = [
  'authenticated',
  'unauthorized',
  'forbidden',
  'revoked',
  'expired',
  'permission_required',
  'snapshot_mismatch',
  'cancelled',
  'not_available',
  'unsupported',
  'network_error',
]

let requestSequence = 0

function defaultRequestId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID()
  }
  requestSequence += 1
  return `entry-${Date.now().toString(36)}-${requestSequence}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isClaimDenyReason(value: unknown): value is PortalEntryClaimDenyReason {
  return typeof value === 'string' && (CLAIM_DENY_REASONS as readonly string[]).includes(value)
}

function isAuthorizeReason(value: unknown): value is PortalEntryAuthorizeReason {
  return typeof value === 'string' && (AUTHORIZE_REASONS as readonly string[]).includes(value)
}

function unsupportedClaim(): PortalEntryClaimResponse {
  return { version: PORTAL_ENTRY_MESSAGE_VERSION, ok: false, reason: 'unsupported' }
}

function parseClaimResponse(raw: unknown): PortalEntryClaimResponse {
  if (!isRecord(raw) || raw.version !== PORTAL_ENTRY_MESSAGE_VERSION) return unsupportedClaim()
  if (raw.ok === true) {
    if (
      !isNonEmptyString(raw.entryId) ||
      !isNonEmptyString(raw.server) ||
      !isNonEmptyString(raw.projectCode)
    ) {
      return unsupportedClaim()
    }
    return {
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      ok: true,
      entryId: raw.entryId,
      server: raw.server,
      projectCode: raw.projectCode,
      ...(typeof raw.expiresAt === 'string' ? { expiresAt: raw.expiresAt } : {}),
    }
  }
  if (raw.ok === false && isClaimDenyReason(raw.reason)) {
    return { version: PORTAL_ENTRY_MESSAGE_VERSION, ok: false, reason: raw.reason }
  }
  return unsupportedClaim()
}

function parseAuthorizeResponse(
  raw: unknown,
  request: PortalEntryAuthorizeRequest,
): PortalEntryAuthorizeOutcome {
  if (!isRecord(raw) || raw.version !== PORTAL_ENTRY_MESSAGE_VERSION) {
    return { ok: false, reason: 'network_error', requestId: request.requestId, entryId: request.entryId }
  }
  if (
    raw.type !== PORTAL_ENTRY_AUTHORIZE_RESULT ||
    raw.requestId !== request.requestId ||
    raw.entryId !== request.entryId ||
    typeof raw.ok !== 'boolean' ||
    !isAuthorizeReason(raw.reason)
  ) {
    return { ok: false, reason: 'network_error', requestId: request.requestId, entryId: request.entryId }
  }
  if (raw.server !== undefined && raw.server !== request.server) {
    return { ok: false, reason: 'snapshot_mismatch', requestId: request.requestId, entryId: request.entryId }
  }
  if (raw.projectCode !== undefined && raw.projectCode !== request.projectCode) {
    return { ok: false, reason: 'snapshot_mismatch', requestId: request.requestId, entryId: request.entryId }
  }
  const ok = raw.ok === true && raw.reason === 'authenticated'
  return {
    ok,
    reason: ok ? 'authenticated' : raw.reason,
    requestId: request.requestId,
    entryId: request.entryId,
    server: request.server,
    projectCode: request.projectCode,
  }
}

function sendWithTimeout(
  send: (message: unknown) => Promise<unknown> | void,
  message: unknown,
  timeoutMs: number,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('extension message timeout'))
    }, timeoutMs)
    const finish = (callback: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      callback()
    }
    try {
      Promise.resolve(send(message)).then(
        (response) => finish(() => resolve(response)),
        (error: unknown) => finish(() => reject(error)),
      )
    } catch (error) {
      finish(() => reject(error))
    }
  })
}

/** Chrome MV3 页面对后台的窄消息适配；旧插件无处理器时按 unsupported 静默回退。 */
export function createChromeEntryAuthAdapter(
  chromeApi: ChromeLike | undefined = getChromeApi(),
): PortalEntryAuthAdapter {
  const runtime = chromeApi?.runtime
  const send = runtime?.sendMessage?.bind(runtime)
  if (!send) {
    return {
      async claim() {
        return unsupportedClaim()
      },
      async authorize(request) {
        return {
          ok: false,
          reason: 'unsupported',
          requestId: request.requestId,
          entryId: request.entryId,
        }
      },
      cancel() {},
    }
  }
  return {
    async claim() {
      try {
        const response = await sendWithTimeout(
          send,
          { version: PORTAL_ENTRY_MESSAGE_VERSION, type: PORTAL_ENTRY_CLAIM },
          CLAIM_TIMEOUT_MS,
        )
        return parseClaimResponse(response)
      } catch {
        return unsupportedClaim()
      }
    },
    async authorize(request) {
      try {
        const response = await sendWithTimeout(send, request, AUTHORIZE_TIMEOUT_MS)
        return parseAuthorizeResponse(response, request)
      } catch {
        return {
          ok: false,
          reason: 'network_error',
          requestId: request.requestId,
          entryId: request.entryId,
        }
      }
    },
    async cancel(request) {
      try {
        await send(request)
      } catch {
        // 取消是 best-effort；没有后台处理器或页面正在卸载时保持静默。
      }
    },
  }
}

export function createPortalEntryAuthController(
  adapter: PortalEntryAuthAdapter,
  options: PortalEntryAuthControllerOptions = {},
): PortalEntryAuthController {
  const createRequestId = options.createRequestId ?? defaultRequestId
  let claimState: PortalEntryClaim | null = null
  let claimStarted = false
  let attempted = false
  let released = false
  let epoch = 0
  let activeRequestId: string | null = null

  function sendCancel(
    entryId: string,
    requestId: string | null | undefined,
    reason: PortalEntryCancelReason,
  ): Promise<void> {
    try {
      return Promise.resolve(
        adapter.cancel({
          version: PORTAL_ENTRY_MESSAGE_VERSION,
          type: PORTAL_ENTRY_CANCEL,
          entryId,
          ...(requestId ? { requestId } : {}),
          reason,
        }),
      ).catch(() => undefined)
    } catch {
      return Promise.resolve()
    }
  }

  function claim(): Promise<PortalEntryClaim | null> {
    if (claimStarted || released) return Promise.resolve(null)
    claimStarted = true
    const claimEpoch = epoch
    return adapter.claim().then((response) => {
      if (epoch !== claimEpoch || released) {
        if (response.ok) void sendCancel(response.entryId, undefined, 'route_changed')
        return null
      }
      if (!response.ok) return null
      if (
        !EXTENSION_PROJECT_CODE_PATTERN.test(response.projectCode) ||
        (options.expectedServer !== undefined && response.server !== options.expectedServer)
      ) {
        void sendCancel(response.entryId, undefined, 'snapshot_mismatch')
        return null
      }
      claimState = {
        entryId: response.entryId,
        server: response.server,
        projectCode: response.projectCode,
        ...(response.expiresAt ? { expiresAt: response.expiresAt } : {}),
      }
      return claimState
    })
  }

  function cancel(reason: PortalEntryCancelReason): void {
    if (released) return
    released = true
    epoch += 1
    const snapshot = claimState
    const requestId = activeRequestId
    claimState = null
    activeRequestId = null
    if (snapshot) void sendCancel(snapshot.entryId, requestId, reason)
  }

  function canAuthorize(projectCode: string): boolean {
    return (
      !released &&
      !attempted &&
      claimState !== null &&
      claimState.projectCode === projectCode &&
      (options.expectedServer === undefined || claimState.server === options.expectedServer)
    )
  }

  async function authorize(projectCode: string): Promise<PortalEntryAuthorizeOutcome> {
    const snapshot = claimState
    if (!snapshot || !canAuthorize(projectCode)) {
      const reason: PortalEntryAuthorizeReason = released || attempted ? 'not_available' : 'snapshot_mismatch'
      return { ok: false, reason }
    }
    attempted = true
    const requestEpoch = epoch
    const requestId = createRequestId()
    activeRequestId = requestId
    const request: PortalEntryAuthorizeRequest = {
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      type: PORTAL_ENTRY_AUTHORIZE,
      requestId,
      entryId: snapshot.entryId,
      server: snapshot.server,
      projectCode: snapshot.projectCode,
    }
    let outcome: PortalEntryAuthorizeOutcome
    try {
      outcome = await adapter.authorize(request)
    } catch {
      outcome = { ok: false, reason: 'network_error', requestId, entryId: snapshot.entryId }
    }
    if (released || epoch !== requestEpoch) {
      return {
        ok: false,
        reason: 'cancelled',
        requestId,
        entryId: snapshot.entryId,
        server: snapshot.server,
        projectCode: snapshot.projectCode,
      }
    }
    activeRequestId = null
    claimState = null
    const validOutcome =
      outcome.requestId === undefined || outcome.requestId === requestId
        ? outcome
        : { ok: false, reason: 'network_error' as const, requestId, entryId: snapshot.entryId }
    if (
      (validOutcome.entryId !== undefined && validOutcome.entryId !== snapshot.entryId) ||
      (validOutcome.server !== undefined && validOutcome.server !== snapshot.server) ||
      (validOutcome.projectCode !== undefined && validOutcome.projectCode !== snapshot.projectCode)
    ) {
      return {
        ok: false,
        reason: 'snapshot_mismatch',
        requestId,
        entryId: snapshot.entryId,
        server: snapshot.server,
        projectCode: snapshot.projectCode,
      }
    }
    return {
      ok: validOutcome.ok && validOutcome.reason === 'authenticated',
      reason: validOutcome.ok && validOutcome.reason === 'authenticated' ? 'authenticated' : validOutcome.reason,
      requestId,
      entryId: snapshot.entryId,
      server: snapshot.server,
      projectCode: snapshot.projectCode,
    }
  }

  function dispose(): void {
    cancel('unmounted')
  }

  return {
    get claim() {
      return claimState
    },
    claimEntry: claim,
    canAuthorize,
    authorize,
    cancel,
    dispose,
  }
}
