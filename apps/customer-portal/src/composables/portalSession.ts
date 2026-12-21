import { inject, type InjectionKey, type Ref } from 'vue'

import type { PortalProject } from '@/api/types'

export type PortalSessionState = 'checking' | 'locked' | 'ready' | 'error'

export interface PortalSession {
  readonly projectCode: Ref<string>
  readonly project: Ref<PortalProject | null>
  readonly state: Ref<PortalSessionState>
  readonly accessError: Ref<string | null>
  /** 清除当前页面登录状态并回到密钥输入界面。 */
  lock(): void
  /** 接口返回 401 时使当前会话失效。 */
  expire(message?: string): void
}

export const portalSessionKey: InjectionKey<PortalSession> = Symbol('portalSession')

export function usePortalSession(): PortalSession {
  const session = inject(portalSessionKey)
  if (!session) {
    throw new Error('PortalSession 未提供')
  }
  return session
}

export const LEGACY_ACCESS_KEY_PREFIX = 'bugtags.portal.key.'

/** 清理旧版本写入 sessionStorage 的原始访问密钥；新版不再持久化任何密钥。 */
export function clearLegacyStoredAccessKeys(): void {
  try {
    if (typeof window === 'undefined') return
    const storage = window.sessionStorage
    const legacyKeys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key?.startsWith(LEGACY_ACCESS_KEY_PREFIX)) {
        legacyKeys.push(key)
      }
    }
    for (const key of legacyKeys) {
      storage.removeItem(key)
    }
  } catch {
    // 清理旧版密钥失败不影响门户使用；新版不会再写入密钥。
  }
}
