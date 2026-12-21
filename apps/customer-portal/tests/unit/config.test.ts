import { describe, expect, it } from 'vitest'

import { DEFAULT_REQUEST_TIMEOUT_MS, readRuntimeConfig } from '@/config'

describe('readRuntimeConfig', () => {
  it('读取本地模拟模式配置', () => {
    const config = readRuntimeConfig({ VITE_PORTAL_API_MODE: 'mock' })
    expect(config).toEqual({
      mode: 'mock',
      apiBaseUrl: '',
      requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
    })
  })

  it('读取真实服务模式并去除地址末尾斜杠', () => {
    const config = readRuntimeConfig({
      VITE_PORTAL_API_MODE: ' remote ',
      VITE_PORTAL_API_BASE: 'https://portal.example.com///',
    })
    expect(config.mode).toBe('remote')
    expect(config.apiBaseUrl).toBe('https://portal.example.com')
  })

  it('缺少或未知模式时明确报错', () => {
    expect(() => readRuntimeConfig({})).toThrow(/VITE_PORTAL_API_MODE/)
    expect(() => readRuntimeConfig({ VITE_PORTAL_API_MODE: 'demo' })).toThrow(/VITE_PORTAL_API_MODE/)
  })
})
