import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, type Router } from 'vue-router'

import App from '@/App.vue'
import { portalApiKey, runtimeConfigKey } from '@/api/injection'
import type { PortalApi } from '@/api/types'
import type { PortalRuntimeConfig } from '@/config'
import { createPortalRouter } from '@/router'

export const MOCK_CONFIG: PortalRuntimeConfig = {
  mode: 'mock',
  apiBaseUrl: '',
  requestTimeoutMs: 15_000,
}

export const REMOTE_CONFIG: PortalRuntimeConfig = {
  mode: 'remote',
  apiBaseUrl: '',
  requestTimeoutMs: 15_000,
}

if (typeof window !== 'undefined') {
  // jsdom 未实现 window.scrollTo，屏蔽路由滚动行为的控制台噪声。
  Object.defineProperty(window, 'scrollTo', { value: () => undefined, writable: true, configurable: true })
}

if (typeof URL !== 'undefined' && typeof URL.createObjectURL !== 'function') {
  let objectUrlSequence = 0
  Object.defineProperty(URL, 'createObjectURL', {
    value: () => `blob:mock-${++objectUrlSequence}`,
    writable: true,
    configurable: true,
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: () => undefined,
    writable: true,
    configurable: true,
  })
}

const activeWrappers: VueWrapper[] = []

export type MemoryStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> & {
  data: Map<string, string>
}

export function createMemoryStorage(): MemoryStorage {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

export async function settle(): Promise<void> {
  await flushPromises()
  await flushPromises()
}

export interface MountedPortal {
  wrapper: VueWrapper
  router: Router
}

export async function mountPortal(
  path: string,
  api: PortalApi,
  config: PortalRuntimeConfig = MOCK_CONFIG,
): Promise<MountedPortal> {
  const router = createPortalRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, {
    global: {
      plugins: [router],
      provide: {
        [portalApiKey as symbol]: api,
        [runtimeConfigKey as symbol]: config,
      },
    },
  })
  activeWrappers.push(wrapper)
  await settle()
  return { wrapper, router }
}

export function cleanupWrappers(): void {
  while (activeWrappers.length) {
    activeWrappers.pop()?.unmount()
  }
  sessionStorage.clear()
  localStorage.clear()
}
