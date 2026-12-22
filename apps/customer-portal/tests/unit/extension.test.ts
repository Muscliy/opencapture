import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ExtensionSetupView from '@/extension/ExtensionSetupView.vue'
import {
  openExtensionOptions,
  parseExtensionServer,
  requestServerPermission,
  resolveExtensionPortal,
  subscribeExtensionEnvironment,
  type ChromeLike,
} from '@/extension/runtime'

function installChrome(chrome: ChromeLike | undefined): void {
  if (chrome === undefined) {
    Reflect.deleteProperty(globalThis, 'chrome')
    return
  }
  Object.defineProperty(globalThis, 'chrome', { value: chrome, configurable: true, writable: true })
}

afterEach(() => {
  installChrome(undefined)
})

describe('扩展运行时配置与权限适配', () => {
  it('只接受安全服务器来源规则并生成精确 host 权限', () => {
    expect(parseExtensionServer('https://portal.example.test/')).toEqual({
      apiBaseUrl: 'https://portal.example.test',
      hostPattern: 'https://portal.example.test/*',
    })
    expect(parseExtensionServer(' http://localhost:5173 ')).toEqual({
      apiBaseUrl: 'http://localhost:5173',
      hostPattern: 'http://localhost/*',
    })
    expect(parseExtensionServer('http://127.0.0.1:18923/')).toEqual({
      apiBaseUrl: 'http://127.0.0.1:18923',
      hostPattern: 'http://127.0.0.1/*',
    })
    for (const invalid of [
      undefined,
      null,
      '',
      '   ',
      'http://example.test',
      'https://user:secret@example.test',
      'https://example.test/path',
      'https://example.test/?q=1',
      'https://example.test/#hash',
      'javascript:alert(1)',
      'ftp://example.test',
      'example.test',
      {},
    ]) {
      expect(parseExtensionServer(invalid)).toBeNull()
    }
  })

  it('从 bugtagsSettings.server 读取 API 来源，忽略旧 portalUrl 与其它字段', async () => {
    const get = vi.fn(async () => ({
      bugtagsSettings: {
        server: ' https://server.example.test ',
        projectCode: 'old-code',
        reporterName: '操作员',
        portalUrl: 'https://old-portal.example.test/',
      },
    }))
    const chrome: ChromeLike = {
      storage: { local: { get } },
      permissions: { contains: vi.fn(async () => true), request: vi.fn(async () => true) },
    }
    const result = await resolveExtensionPortal(chrome)
    expect(get).toHaveBeenCalledWith('bugtagsSettings')
    expect(result).toEqual({
      status: 'ready',
      activeProject: null,
      endpoint: { apiBaseUrl: 'https://server.example.test', hostPattern: 'https://server.example.test/*' },
      config: { mode: 'remote', apiBaseUrl: 'https://server.example.test', requestTimeoutMs: 15_000 },
    })
    expect(JSON.stringify(result)).not.toContain('old-portal')
    expect(chrome.permissions?.contains).toHaveBeenCalledWith({ origins: ['https://server.example.test/*'] })
  })

  it('对缺失、无效、权限不足和非扩展环境返回明确适配状态', async () => {
    expect(await resolveExtensionPortal(undefined)).toEqual({ status: 'gate', gate: { reason: 'unavailable' } })
    expect(await resolveExtensionPortal({})).toEqual({ status: 'gate', gate: { reason: 'unavailable' } })

    const missing = await resolveExtensionPortal({
      storage: { local: { get: vi.fn(async () => ({ bugtagsSettings: { portalUrl: 'https://old.example.test/' } })) } },
    })
    expect(missing).toEqual({ status: 'gate', gate: { reason: 'missing' } })

    const invalid = await resolveExtensionPortal({
      storage: { local: { get: vi.fn(async () => ({ bugtagsSettings: { server: 'http://example.test' } })) } },
    })
    expect(invalid).toEqual({ status: 'gate', gate: { reason: 'invalid' } })

    const noPermission = await resolveExtensionPortal({
      storage: { local: { get: vi.fn(async () => ({ bugtagsSettings: { server: 'https://server.example.test' } })) } },
      permissions: { contains: vi.fn(async () => false), request: vi.fn(async () => true) },
    })
    expect(noPermission).toEqual({
      status: 'gate',
      gate: {
        reason: 'permission',
        apiBaseUrl: 'https://server.example.test',
        hostPattern: 'https://server.example.test/*',
      },
    })

    const readError = await resolveExtensionPortal({
      storage: { local: { get: vi.fn(async () => Promise.reject(new Error('unavailable'))) } },
    })
    expect(readError.status).toBe('gate')
    if (readError.status === 'gate') expect(readError.gate.reason).toBe('error')
  })

  it('打开扩展选项页并仅在用户操作路径申请精确 host 权限', async () => {
    const openOptionsPage = vi.fn(async () => undefined)
    const createTab = vi.fn(async () => ({}))
    const getURL = vi.fn((path: string) => `chrome-extension://test/${path}`)
    expect(
      await openExtensionOptions({ runtime: { openOptionsPage, getURL }, tabs: { create: createTab } }),
    ).toBe(true)
    expect(createTab).toHaveBeenCalledWith({ url: 'chrome-extension://test/options.html', active: true })
    expect(openOptionsPage).not.toHaveBeenCalled()
    expect(await openExtensionOptions({ runtime: { getURL }, tabs: { create: createTab } })).toBe(true)
    expect(createTab).toHaveBeenCalledTimes(2)
    expect(await openExtensionOptions({ runtime: { openOptionsPage } })).toBe(true)
    expect(openOptionsPage).toHaveBeenCalledTimes(1)
    expect(await openExtensionOptions({})).toBe(false)

    const request = vi.fn(async () => true)
    const gate = { reason: 'permission' as const, hostPattern: 'https://server.example.test/*' }
    expect(await requestServerPermission(gate, { permissions: { contains: vi.fn(async () => false), request } })).toEqual({
      granted: true,
    })
    expect(request).toHaveBeenCalledWith({ origins: ['https://server.example.test/*'] })

    const denied = await requestServerPermission(gate, {
      permissions: { contains: vi.fn(async () => false), request: vi.fn(async () => false) },
    })
    expect(denied.granted).toBe(false)
    expect(denied.error).toContain('未获得')
    const missingHost = await requestServerPermission({ reason: 'permission' }, {})
    expect(missingHost.granted).toBe(false)
    expect(missingHost.error).toContain('缺少服务器权限目标')
  })

  it('监听设置、权限和窗口焦点变化并支持清理', () => {
    type ChangeListener = (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void
    let storageListener: ChangeListener | undefined
    let addedListener: (() => void) | undefined
    let removedListener: (() => void) | undefined
    const removeStorage = vi.fn(() => {
      storageListener = undefined
    })
    const removeAdded = vi.fn(() => {
      addedListener = undefined
    })
    const removeRemoved = vi.fn(() => {
      removedListener = undefined
    })
    const chrome: ChromeLike = {
      storage: {
        onChanged: {
          addListener: (listener: ChangeListener) => {
            storageListener = listener
          },
          removeListener: removeStorage,
        },
      },
      permissions: {
        contains: vi.fn(async () => true),
        request: vi.fn(async () => true),
        onAdded: {
          addListener: (listener: () => void) => {
            addedListener = listener
          },
          removeListener: removeAdded,
        },
        onRemoved: {
          addListener: (listener: () => void) => {
            removedListener = listener
          },
          removeListener: removeRemoved,
        },
      },
    }
    const onSettingsChanged = vi.fn()
    const onPermissionsChanged = vi.fn()
    const onFocus = vi.fn()
    const unsubscribe = subscribeExtensionEnvironment(
      { onSettingsChanged, onPermissionsChanged, onFocus },
      chrome,
    )
    storageListener?.({ other: { newValue: 1 } }, 'local')
    storageListener?.({ bugtagsSettings: { newValue: {} } }, 'sync')
    expect(onSettingsChanged).not.toHaveBeenCalled()
    storageListener?.({ bugtagsSettings: { newValue: {} } }, 'local')
    expect(onSettingsChanged).toHaveBeenCalledTimes(1)
    addedListener?.()
    removedListener?.()
    expect(onPermissionsChanged).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new Event('focus'))
    expect(onFocus).toHaveBeenCalledTimes(1)
    unsubscribe()
    expect(removeStorage).toHaveBeenCalledTimes(1)
    expect(removeAdded).toHaveBeenCalledTimes(1)
    expect(removeRemoved).toHaveBeenCalledTimes(1)
    storageListener?.({ bugtagsSettings: { newValue: {} } }, 'local')
    addedListener?.()
    window.dispatchEvent(new Event('focus'))
    expect(onSettingsChanged).toHaveBeenCalledTimes(1)
    expect(onPermissionsChanged).toHaveBeenCalledTimes(2)
    expect(onFocus).toHaveBeenCalledTimes(1)
  })
})

describe('扩展配置引导视图', () => {
  it('缺配置时展示品牌引导并可打开扩展设置', async () => {
    const createTab = vi.fn(async () => ({}))
    const openOptionsPage = vi.fn(async () => undefined)
    installChrome({
      runtime: { openOptionsPage, getURL: (path: string) => `chrome-extension://test/${path}` },
      tabs: { create: createTab },
    })
    const wrapper = mount(ExtensionSetupView, { props: { gate: { reason: 'missing' } } })
    expect(wrapper.text()).toContain('泰源合 客户门户')
    expect(wrapper.get('h1').text()).toBe('配置服务器地址')
    await wrapper.get('button.button--primary').trigger('click')
    await flushPromises()
    expect(createTab).toHaveBeenCalledWith({ url: 'chrome-extension://test/options.html', active: true })
    expect(openOptionsPage).not.toHaveBeenCalled()
  })

  it('权限不足时只按点击申请精确 host 权限并在授予后请求重新检查', async () => {
    const request = vi.fn(async () => true)
    installChrome({
      permissions: { contains: vi.fn(async () => false), request },
      runtime: { openOptionsPage: vi.fn(async () => undefined) },
    })
    const wrapper = mount(ExtensionSetupView, {
      props: {
        gate: {
          reason: 'permission',
          apiBaseUrl: 'https://server.example.test',
          hostPattern: 'https://server.example.test/*',
        },
      },
    })
    expect(wrapper.get('h1').text()).toBe('授权访问服务器')
    expect(wrapper.text()).toContain('https://server.example.test')
    const buttons = wrapper.findAll('button')
    const grant = buttons.find((button) => button.text() === '授权访问服务器')
    expect(grant).toBeDefined()
    await grant!.trigger('click')
    await flushPromises()
    expect(request).toHaveBeenCalledWith({ origins: ['https://server.example.test/*'] })
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })

  it('权限被拒绝时展示可操作错误，非扩展页面仅说明需在扩展中打开', async () => {
    installChrome({
      permissions: { contains: vi.fn(async () => false), request: vi.fn(async () => false) },
    })
    const denied = mount(ExtensionSetupView, {
      props: {
        gate: {
          reason: 'permission',
          apiBaseUrl: 'https://server.example.test',
          hostPattern: 'https://server.example.test/*',
        },
      },
    })
    const grant = denied.findAll('button').find((button) => button.text() === '授权访问服务器')
    await grant!.trigger('click')
    await flushPromises()
    expect(denied.get('[role="alert"]').text()).toContain('未获得访问该服务器的权限')
    expect(denied.emitted('retry')).toBeUndefined()

    const unavailable = mount(ExtensionSetupView, { props: { gate: { reason: 'unavailable' } } })
    expect(unavailable.text()).toContain('请在泰源合 Clipper 扩展中打开')
    expect(unavailable.findAll('button')).toHaveLength(0)
  })
})
