import type { InjectionKey } from 'vue'

export type PortalEntryCancelReason =
  | 'session_valid'
  | 'session_revoked'
  | 'session_expired'
  | 'snapshot_mismatch'
  | 'permission_required'
  | 'config_changed'
  | 'user_logout'
  | 'route_changed'
  | 'unmounted'
  | 'manual_login'
  | 'user_cancelled'
  | 'restore_failed'

export type PortalEntryAuthorizeReason =
  | 'authenticated'
  | 'unauthorized'
  | 'forbidden'
  | 'revoked'
  | 'expired'
  | 'permission_required'
  | 'snapshot_mismatch'
  | 'cancelled'
  | 'not_available'
  | 'unsupported'
  | 'network_error'

export interface PortalEntryClaim {
  readonly entryId: string
  readonly server: string
  readonly projectCode: string
  readonly expiresAt?: string
}

export interface PortalEntryAuthorizeOutcome {
  readonly ok: boolean
  readonly reason: PortalEntryAuthorizeReason
  readonly requestId?: string
  readonly entryId?: string
  readonly server?: string
  readonly projectCode?: string
}

/** 仅供扩展显式入口流程使用；独立浏览器版不提供该对象。 */
export interface PortalEntryAuth {
  readonly claim: PortalEntryClaim | null
  canAuthorize(projectCode: string): boolean
  authorize(projectCode: string): Promise<PortalEntryAuthorizeOutcome>
  cancel(reason: PortalEntryCancelReason): void
}

export const portalEntryAuthKey: InjectionKey<PortalEntryAuth> = Symbol('portalEntryAuth')
