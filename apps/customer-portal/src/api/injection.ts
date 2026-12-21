import { inject, type InjectionKey } from 'vue'

import type { PortalRuntimeConfig } from '@/config'
import type { PortalApi } from './types'

export const portalApiKey: InjectionKey<PortalApi> = Symbol('portalApi')
export const runtimeConfigKey: InjectionKey<PortalRuntimeConfig> = Symbol('runtimeConfig')

export function usePortalApi(): PortalApi {
  const api = inject(portalApiKey)
  if (!api) {
    throw new Error('PortalApi 未提供')
  }
  return api
}

export function useRuntimeConfig(): PortalRuntimeConfig {
  const config = inject(runtimeConfigKey)
  if (!config) {
    throw new Error('PortalRuntimeConfig 未提供')
  }
  return config
}
