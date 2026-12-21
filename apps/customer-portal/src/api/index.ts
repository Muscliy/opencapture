import type { PortalRuntimeConfig } from '@/config'
import { createRemotePortal } from './remotePortal'
import type { PortalApi } from './types'

export async function loadPortalApi(config: PortalRuntimeConfig): Promise<PortalApi> {
  if (config.mode === 'mock') {
    // 直接比较构建时注入的模式常量，使 remote/extension 生产构建可以完全移除本地模拟代码与演示密钥。
    if (import.meta.env.MODE === 'mock' || import.meta.env.VITE_PORTAL_API_MODE === 'mock') {
      const { createMockPortal } = await import('@/mock/mockPortal')
      return createMockPortal()
    }
    throw new Error('本地模拟模式需要通过 mock 模式运行或构建（例如 npm run dev 或 npm run build:mock）。')
  }
  return createRemotePortal({
    baseUrl: config.apiBaseUrl,
    timeoutMs: config.requestTimeoutMs,
  })
}
