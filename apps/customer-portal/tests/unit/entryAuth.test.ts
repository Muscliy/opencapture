import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'

import { SESSION_EXPIRED_MESSAGE } from '@/api/errorMessages'
import { PortalApiError } from '@/api/errors'
import type { PortalApi, PortalReportDetail, PortalSessionResult } from '@/api/types'
import type {
  PortalEntryAuthorizeOutcome,
  PortalEntryAuthorizeReason,
  PortalEntryCancelReason,
} from '@/composables/portalEntryAuth'
import { bootstrapExtension } from '@/extension/bootstrap'
import {
  PORTAL_ENTRY_AUTHORIZE,
  PORTAL_ENTRY_AUTHORIZE_RESULT,
  PORTAL_ENTRY_CANCEL,
  PORTAL_ENTRY_CLAIM,
  PORTAL_ENTRY_MESSAGE_VERSION,
  createChromeEntryAuthAdapter,
  createPortalEntryAuthController,
  type PortalEntryAuthAdapter,
  type PortalEntryAuthorizeRequest,
  type PortalEntryCancelRequest,
  type PortalEntryClaimResponse,
} from '@/extension/entryAuth'
import type { ChromeLike } from '@/extension/runtime'
import { createPortalRouter } from '@/router'

const SERVER = 'https://server.example.test'
const PROJECT = 'demo-project'
const SECRET = 'synthetic-portal-secret-key'
const PROJECT_INFO = { code: PROJECT, name: '示例项目' }
const SESSION: PortalSessionResult = { project: PROJECT_INFO, expiresAt: '2099-01-01T00:00:00Z' }

interface TestChrome {
  setSettings(settings: Record<string, unknown>): void
  setPermission(granted: boolean): void
  sessionGet: ReturnType<typeof vi.fn>
  requestPermission: ReturnType<typeof vi.fn>
}

function installChrome(initial: {
  settings: Record<string, unknown> | undefined
  permission?: boolean
}): TestChrome {
  let settings = initial.settings
  let permission = initial.permission ?? true
  const storageListeners = new Set<
    (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void
  >()
  const permissionAdded = new Set<() => void>()
  const permissionRemoved = new Set<() => void>()
  const sessionGet = vi.fn(async () => ({ bugtagsToken: SECRET }))
  const requestPermission = vi.fn(async () => {
    const wasGranted = permission
    permission = true
    if (!wasGranted) {
      for (const listener of [...permissionAdded]) listener()
    }
    return true
  })
  const chrome: ChromeLike = {
    storage: {
      local: {
        get: vi.fn(async () => (settings === undefined ? {} : { bugtagsSettings: settings })),
      },
      onChanged: {
        addListener: (listener) => {
          storageListeners.add(listener)
        },
        removeListener: (listener) => {
          storageListeners.delete(listener)
        },
      },
    },
    permissions: {
      contains: vi.fn(async () => permission),
      request: requestPermission,
      onAdded: {
        addListener: (listener) => {
          permissionAdded.add(listener)
        },
        removeListener: (listener) => {
          permissionAdded.delete(listener)
        },
      },
      onRemoved: {
        addListener: (listener) => {
          permissionRemoved.add(listener)
        },
        removeListener: (listener) => {
          permissionRemoved.delete(listener)
        },
      },
    },
    runtime: {
      openOptionsPage: vi.fn(async () => undefined),
      getURL: (path: string) => `chrome-extension://test/${path}`,
    },
    tabs: { create: vi.fn(async () => ({})) },
  }
  Object.defineProperty(globalThis, 'chrome', { value: chrome, configurable: true, writable: true })
  return {
    setSettings(next) {
      settings = next
      for (const listener of [...storageListeners]) {
        listener({ bugtagsSettings: { newValue: next } }, 'local')
      }
    },
    setPermission(granted) {
      if (permission === granted) return
      permission = granted
      for (const listener of [...(granted ? permissionAdded : permissionRemoved)]) listener()
    },
    sessionGet,
    requestPermission,
  }
}

function claimOk(
  overrides: Partial<Extract<PortalEntryClaimResponse, { ok: true }>> = {},
): PortalEntryClaimResponse {
  return {
    version: PORTAL_ENTRY_MESSAGE_VERSION,
    ok: true,
    entryId: 'entry-1',
    server: SERVER,
    projectCode: PROJECT,
    ...overrides,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

interface SyntheticAdapterOptions {
  claim?: (call: number) => PortalEntryClaimResponse | Promise<PortalEntryClaimResponse>
  authorize?: (
    request: PortalEntryAuthorizeRequest,
    call: number,
  ) => PortalEntryAuthorizeOutcome | Promise<PortalEntryAuthorizeOutcome>
  cancel?: (request: PortalEntryCancelRequest) => void | Promise<void>
}

function createSyntheticAdapter(options: SyntheticAdapterOptions = {}) {
  let claimCall = 0
  let authorizeCall = 0
  const claimCalls = vi.fn(async () => {
    claimCall += 1
    return options.claim
      ? options.claim(claimCall)
      : ({ version: PORTAL_ENTRY_MESSAGE_VERSION, ok: false, reason: 'not_available' } as const)
  })
  const authorizeCalls = vi.fn(async (request: PortalEntryAuthorizeRequest) => {
    authorizeCall += 1
    return options.authorize
      ? options.authorize(request, authorizeCall)
      : {
          ok: false,
          reason: 'not_available' as const,
          requestId: request.requestId,
          entryId: request.entryId,
        }
  })
  const cancelCalls = vi.fn(async (request: PortalEntryCancelRequest) => {
    await options.cancel?.(request)
  })
  const adapter: PortalEntryAuthAdapter = {
    claim: claimCalls,
    authorize: authorizeCalls,
    cancel: cancelCalls,
  }
  return { adapter, claimCalls, authorizeCalls, cancelCalls }
}

function createStubApi(overrides: Partial<PortalApi> = {}): PortalApi {
  return {
    mode: 'remote',
    restoreSession: vi.fn(async () => SESSION),
    login: vi.fn(async () => SESSION),
    logout: vi.fn(async () => undefined),
    listReports: vi.fn(async () => []),
    getReport: vi.fn(async () => {
      throw new PortalApiError('not_found', 'missing', { status: 404, code: 'report_not_found' })
    }),
    getReportScreenshot: vi.fn(async () => new Blob(['<svg/>'], { type: 'image/svg+xml' })),
    acceptReport: vi.fn(async () => {
      throw new PortalApiError('not_found', 'missing', { status: 404, code: 'report_not_found' })
    }),
    ...overrides,
  }
}

const cleanups: Array<() => void> = []

if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'scrollTo', { value: () => undefined, writable: true, configurable: true })
}

async function mountExtension(options: {
  settings?: Record<string, unknown> | undefined
  permission?: boolean
  route?: string
  adapter: PortalEntryAuthAdapter
  api: PortalApi
}) {
  const chrome = installChrome({
    settings:
      options.settings === undefined
        ? { server: SERVER, projectCode: PROJECT }
        : options.settings,
    permission: options.permission ?? true,
  })
  const router = createPortalRouter(createMemoryHistory())
  await router.push(options.route ?? `/p/${PROJECT}`)
  await router.isReady()
  const root = document.createElement('div')
  document.body.append(root)
  const cleanup = await bootstrapExtension(root, {
    entryAuthAdapter: options.adapter,
    createApi: () => options.api,
    router,
  })
  let disposed = false
  const dispose = (): void => {
    if (disposed) return
    disposed = true
    cleanup()
    root.remove()
  }
  cleanups.push(dispose)
  await settle()
  return { root, router, chrome, api: options.api, dispose }
}

async function settle(): Promise<void> {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flushPromises()
  await flushPromises()
}

afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
  Reflect.deleteProperty(globalThis, 'chrome')
  vi.restoreAllMocks()
})

describe('扩展入口授权消息 adapter 与控制器', () => {
  it('Chrome adapter 使用窄消息与结构化响应，不含密钥，缺失/失败按 unsupported 回退', async () => {
    const requests: unknown[] = []
    const sendMessage = vi.fn(async (message: unknown) => {
      requests.push(message)
      if ((message as { type?: string }).type === PORTAL_ENTRY_CLAIM) return claimOk()
      if ((message as { type?: string }).type === PORTAL_ENTRY_AUTHORIZE) {
        const request = message as PortalEntryAuthorizeRequest
        return {
          version: PORTAL_ENTRY_MESSAGE_VERSION,
          type: PORTAL_ENTRY_AUTHORIZE_RESULT,
          requestId: request.requestId,
          entryId: request.entryId,
          ok: true,
          reason: 'authenticated',
          server: request.server,
          projectCode: request.projectCode,
        }
      }
      return { ok: true }
    })
    const chrome: ChromeLike = { runtime: { sendMessage } }
    const adapter = createChromeEntryAuthAdapter(chrome)
    expect(await adapter.claim()).toEqual(claimOk())
    const authorizeRequest: PortalEntryAuthorizeRequest = {
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      type: PORTAL_ENTRY_AUTHORIZE,
      requestId: 'req-1',
      entryId: 'entry-1',
      server: SERVER,
      projectCode: PROJECT,
    }
    expect(await adapter.authorize(authorizeRequest)).toMatchObject({ ok: true, reason: 'authenticated' })
    await adapter.cancel({
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      type: PORTAL_ENTRY_CANCEL,
      entryId: 'entry-1',
      requestId: 'req-1',
      reason: 'unmounted',
    })
    expect(requests).toEqual([
      { version: PORTAL_ENTRY_MESSAGE_VERSION, type: PORTAL_ENTRY_CLAIM },
      authorizeRequest,
      {
        version: PORTAL_ENTRY_MESSAGE_VERSION,
        type: PORTAL_ENTRY_CANCEL,
        entryId: 'entry-1',
        requestId: 'req-1',
        reason: 'unmounted',
      },
    ])
    expect(JSON.stringify(requests)).not.toContain(SECRET)

    const missing = createChromeEntryAuthAdapter({})
    expect(await missing.claim()).toEqual({
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      ok: false,
      reason: 'unsupported',
    })
    expect(await missing.authorize(authorizeRequest)).toMatchObject({ ok: false, reason: 'unsupported' })

    const oldPlugin = createChromeEntryAuthAdapter({
      runtime: {
        sendMessage: vi.fn(async () => {
          throw new Error('Could not establish connection. Receiving end does not exist.')
        }),
      },
    })
    expect(await oldPlugin.claim()).toEqual({
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      ok: false,
      reason: 'unsupported',
    })

    const malformed = createChromeEntryAuthAdapter({
      runtime: {
        sendMessage: vi.fn(async (message: unknown) => {
          if ((message as { type?: string }).type === PORTAL_ENTRY_CLAIM) return { ok: true, entryId: 'x' }
          return {
            version: PORTAL_ENTRY_MESSAGE_VERSION,
            type: PORTAL_ENTRY_AUTHORIZE_RESULT,
            requestId: 'wrong-request',
            entryId: 'entry-1',
            ok: true,
            reason: 'authenticated',
          }
        }),
      },
    })
    expect(await malformed.claim()).toMatchObject({ ok: false, reason: 'unsupported' })
    expect(await malformed.authorize(authorizeRequest)).toMatchObject({ ok: false, reason: 'network_error' })

    const wrongSnapshot = createChromeEntryAuthAdapter({
      runtime: {
        sendMessage: vi.fn(async () => ({
          version: PORTAL_ENTRY_MESSAGE_VERSION,
          type: PORTAL_ENTRY_AUTHORIZE_RESULT,
          requestId: authorizeRequest.requestId,
          entryId: authorizeRequest.entryId,
          ok: true,
          reason: 'authenticated',
          server: 'https://other.example.test',
        })),
      },
    })
    expect(await wrongSnapshot.authorize(authorizeRequest)).toMatchObject({
      ok: false,
      reason: 'snapshot_mismatch',
    })
  })

  it('控制器 claim/authorize 严格一次性消费，取消后迟到结果丢弃且不匹配快照拒绝', async () => {
    let claimCount = 0
    let authorizeCount = 0
    const authorizeDeferred = deferred<PortalEntryAuthorizeOutcome>()
    const adapter: PortalEntryAuthAdapter = {
      async claim() {
        claimCount += 1
        return claimOk()
      },
      authorize() {
        authorizeCount += 1
        return authorizeDeferred.promise
      },
      cancel: vi.fn(),
    }
    const controller = createPortalEntryAuthController(adapter, {
      expectedServer: SERVER,
      createRequestId: () => 'req-1',
    })
    expect(await controller.claimEntry()).toEqual({
      entryId: 'entry-1',
      server: SERVER,
      projectCode: PROJECT,
    })
    expect(await controller.claimEntry()).toBeNull()
    expect(claimCount).toBe(1)
    expect(controller.canAuthorize(PROJECT)).toBe(true)
    const pending = controller.authorize(PROJECT)
    expect(await controller.authorize(PROJECT)).toMatchObject({ ok: false, reason: 'not_available' })
    expect(authorizeCount).toBe(1)
    expect(await adapter.claim()).toEqual(claimOk())
    controller.cancel('user_cancelled')
    expect(adapter.cancel).toHaveBeenCalledWith({
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      type: PORTAL_ENTRY_CANCEL,
      entryId: 'entry-1',
      requestId: 'req-1',
      reason: 'user_cancelled',
    })
    authorizeDeferred.resolve({
      ok: true,
      reason: 'authenticated',
      requestId: 'req-1',
      entryId: 'entry-1',
    })
    expect(await pending).toMatchObject({ ok: false, reason: 'cancelled' })
    expect(controller.canAuthorize(PROJECT)).toBe(false)

    const wrongServerAdapter = createSyntheticAdapter({
      claim: () => claimOk({ server: 'https://other.example.test' }),
    })
    const wrongServer2 = createPortalEntryAuthController(wrongServerAdapter.adapter, {
      expectedServer: SERVER,
    })
    expect(await wrongServer2.claimEntry()).toBeNull()
    expect(wrongServerAdapter.cancelCalls).toHaveBeenCalledWith({
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      type: PORTAL_ENTRY_CANCEL,
      entryId: 'entry-1',
      reason: 'snapshot_mismatch',
    })
  })
})

describe('Vue 扩展入口授权流程（合成 adapter/API）', () => {
  it('明确入口先 GET 现有 Cookie 会话，有效则直达且不调用后台，不读 token/Cookie/日志', async () => {
    const synthetic = createSyntheticAdapter({ claim: () => claimOk() })
    const api = createStubApi()
    const logs = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { root, router, chrome } = await mountExtension({
      adapter: synthetic.adapter,
      api,
    })
    expect(await root.textContent).toContain('项目门户')
    expect(router.currentRoute.value.fullPath).toBe(`/p/${PROJECT}`)
    expect(api.restoreSession).toHaveBeenCalledTimes(1)
    expect(api.restoreSession).toHaveBeenCalledWith(PROJECT)
    expect(synthetic.authorizeCalls).not.toHaveBeenCalled()
    expect(synthetic.cancelCalls).toHaveBeenCalledWith({
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      type: PORTAL_ENTRY_CANCEL,
      entryId: 'entry-1',
      reason: 'session_valid',
    })
    expect(chrome.sessionGet).not.toHaveBeenCalled()
    expect(root.innerHTML).not.toContain(SECRET)
    expect(router.currentRoute.value.fullPath).not.toContain(SECRET)
    expect(JSON.stringify(synthetic.claimCalls.mock.calls)).not.toContain(SECRET)
    expect(logs).not.toHaveBeenCalled()
    expect(warns).not.toHaveBeenCalled()
    expect(errors).not.toHaveBeenCalled()
  })

  it('入口在根路由时按 claim 项目快照跳转指定项目并复用有效会话', async () => {
    const synthetic = createSyntheticAdapter({ claim: () => claimOk() })
    const api = createStubApi()
    const { root, router } = await mountExtension({
      route: '/',
      adapter: synthetic.adapter,
      api,
    })
    expect(router.currentRoute.value.fullPath).toBe(`/p/${PROJECT}`)
    expect(await root.textContent).toContain('项目门户')
    expect(synthetic.authorizeCalls).not.toHaveBeenCalled()
    expect(api.restoreSession).toHaveBeenCalledWith(PROJECT)
  })

  it('首个 session_required 才调用后台一次，成功后重新 GET 会话，后续 401 不再自动授权', async () => {
    let restoreCount = 0
    const api = createStubApi({
      restoreSession: vi.fn(async (code: string) => {
        restoreCount += 1
        if (code === PROJECT && restoreCount === 1) {
          throw new PortalApiError('unauthorized', 'session required', {
            status: 401,
            code: 'session_required',
          })
        }
        if (code === PROJECT) return SESSION
        throw new PortalApiError('unauthorized', 'session required', {
          status: 401,
          code: 'session_required',
        })
      }),
    })
    const synthetic = createSyntheticAdapter({
      claim: () => claimOk(),
      authorize: (request) => ({
        ok: true,
        reason: 'authenticated',
        requestId: request.requestId,
        entryId: request.entryId,
        server: request.server,
        projectCode: request.projectCode,
      }),
    })
    const { root, router } = await mountExtension({
      adapter: synthetic.adapter,
      api,
    })
    expect(await root.textContent).toContain('项目门户')
    expect(api.restoreSession).toHaveBeenCalledTimes(2)
    expect(synthetic.authorizeCalls).toHaveBeenCalledTimes(1)
    expect(synthetic.authorizeCalls).toHaveBeenCalledWith({
      version: PORTAL_ENTRY_MESSAGE_VERSION,
      type: PORTAL_ENTRY_AUTHORIZE,
      requestId: expect.any(String),
      entryId: 'entry-1',
      server: SERVER,
      projectCode: PROJECT,
    })
    await router.push(`/p/other-project`)
    await settle()
    expect(root.textContent).toContain('输入项目访问密钥')
    expect(synthetic.authorizeCalls).toHaveBeenCalledTimes(1)
    expect(api.restoreSession).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['unauthorized', '访问密钥无效或已失效'],
    ['forbidden', '没有访问该项目门户的权限'],
    ['revoked', SESSION_EXPIRED_MESSAGE],
    ['expired', SESSION_EXPIRED_MESSAGE],
    ['permission_required', '缺少访问服务器的权限'],
    ['snapshot_mismatch', '服务器或项目配置已改变'],
    ['network_error', '无法连接 OS 系统'],
  ] as Array<[PortalEntryAuthorizeReason, string]>)(
    '后台授权失败 %s 展示既有提示且只调用一次、不自动重试',
    async (reason, expectedMessage) => {
      const api = createStubApi({
        restoreSession: vi.fn(async () => {
          throw new PortalApiError('unauthorized', 'session required', {
            status: 401,
            code: 'session_required',
          })
        }),
      })
      const synthetic = createSyntheticAdapter({
        claim: () => claimOk(),
        authorize: (request) => ({
          ok: false,
          reason,
          requestId: request.requestId,
          entryId: request.entryId,
          server: request.server,
          projectCode: request.projectCode,
        }),
      })
      const { root } = await mountExtension({
        adapter: synthetic.adapter,
        api,
      })
      expect(root.textContent).toContain('输入项目访问密钥')
      expect(root.textContent).toContain(expectedMessage)
      expect(synthetic.authorizeCalls).toHaveBeenCalledTimes(1)
      expect(api.restoreSession).toHaveBeenCalledTimes(1)
      await settle()
      expect(synthetic.authorizeCalls).toHaveBeenCalledTimes(1)
      expect(api.restoreSession).toHaveBeenCalledTimes(1)
    },
  )

  it.each(['session_revoked', 'session_expired'] as const)(
    '初始会话 %s 不调用后台授权并保留既有失效提示',
    async (code) => {
      const api = createStubApi({
        restoreSession: vi.fn(async () => {
          throw new PortalApiError('unauthorized', code, { status: 401, code })
        }),
      })
      const synthetic = createSyntheticAdapter({
        claim: () => claimOk(),
        authorize: () => ({ ok: true, reason: 'authenticated' }),
      })
      const { root } = await mountExtension({
        adapter: synthetic.adapter,
        api,
      })
      expect(root.textContent).toContain('输入项目访问密钥')
      expect(root.textContent).toContain(SESSION_EXPIRED_MESSAGE)
      expect(synthetic.authorizeCalls).not.toHaveBeenCalled()
      expect(synthetic.cancelCalls).toHaveBeenCalledWith(
        expect.objectContaining({ entryId: 'entry-1', reason: code === 'session_expired' ? 'session_expired' : 'session_revoked' }),
      )
    },
  )

  it('主动退出保持锁定、不自动重登；刷新/重新进入无新 intent 时走手工登录', async () => {
    let sessionActive = true
    let loginKey = ''
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        if (!sessionActive) {
          throw new PortalApiError('unauthorized', 'session required', {
            status: 401,
            code: 'session_required',
          })
        }
        return SESSION
      }),
      logout: vi.fn(async () => {
        sessionActive = false
      }),
      login: vi.fn(async (_code: string, key: string) => {
        loginKey = key
        sessionActive = true
        return SESSION
      }),
    })
    const synthetic = createSyntheticAdapter({
      claim: (call) => {
        if (call === 1) return claimOk()
        return { version: PORTAL_ENTRY_MESSAGE_VERSION, ok: false, reason: 'not_available' }
      },
      authorize: (request) => ({
        ok: true,
        reason: 'authenticated',
        requestId: request.requestId,
        entryId: request.entryId,
      }),
    })
    const mounted = await mountExtension({ adapter: synthetic.adapter, api })
    expect(mounted.root.textContent).toContain('项目门户')
    const logoutButton = mounted.root.querySelector<HTMLButtonElement>(
      'button[aria-label="退出当前项目访问"]',
    )
    expect(logoutButton).not.toBeNull()
    logoutButton!.click()
    await settle()
    expect(api.logout).toHaveBeenCalledTimes(1)
    expect(mounted.root.textContent).toContain('输入项目访问密钥')
    expect(synthetic.authorizeCalls).not.toHaveBeenCalled()

    mounted.chrome.setSettings({ server: SERVER, projectCode: PROJECT })
    await settle()
    expect(mounted.root.textContent).toContain('输入项目访问密钥')
    expect(synthetic.claimCalls).toHaveBeenCalledTimes(2)
    expect(synthetic.authorizeCalls).not.toHaveBeenCalled()
    expect(api.login).not.toHaveBeenCalled()

    const input = mounted.root.querySelector<HTMLInputElement>('#portal-access-key')
    expect(input).not.toBeNull()
    input!.value = 'manual-key'
    input!.dispatchEvent(new Event('input'))
    const form = mounted.root.querySelector<HTMLFormElement>('.access-form')
    form!.dispatchEvent(new Event('submit'))
    await settle()
    expect(api.login).toHaveBeenCalledWith(PROJECT, 'manual-key')
    expect(loginKey).toBe('manual-key')
    expect(mounted.root.textContent).toContain('项目门户')
    expect(synthetic.authorizeCalls).not.toHaveBeenCalled()
  })

  it('换服务器/项目配置时取消在途授权并丢弃迟到成功响应，不写入登录状态', async () => {
    const pendingAuthorize = deferred<PortalEntryAuthorizeOutcome>()
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'session required', {
          status: 401,
          code: 'session_required',
        })
      }),
    })
    const synthetic = createSyntheticAdapter({
      claim: (call) =>
        call === 1
          ? claimOk()
          : { version: PORTAL_ENTRY_MESSAGE_VERSION, ok: false, reason: 'snapshot_mismatch' },
      authorize: () => pendingAuthorize.promise,
    })
    const { root, chrome } = await mountExtension({ adapter: synthetic.adapter, api })
    expect(synthetic.authorizeCalls).toHaveBeenCalledTimes(1)
    expect(root.textContent).toContain('正在确认项目访问权限')

    chrome.setSettings({ server: 'https://new-server.example.test', projectCode: 'new-project' })
    await settle()
    expect(synthetic.cancelCalls).toHaveBeenCalledWith(
      expect.objectContaining({ entryId: 'entry-1', reason: 'config_changed' }),
    )
    const request = synthetic.authorizeCalls.mock.calls[0]?.[0]
    expect(request).toBeDefined()
    pendingAuthorize.resolve({
      ok: true,
      reason: 'authenticated',
      requestId: request!.requestId,
      entryId: 'entry-1',
      server: SERVER,
      projectCode: PROJECT,
    })
    await settle()
    expect(root.textContent).toContain('输入项目访问密钥')
    expect(root.textContent).not.toContain('项目门户')
    expect(api.restoreSession).toHaveBeenCalledTimes(2)
    expect(synthetic.authorizeCalls).toHaveBeenCalledTimes(1)
    expect(synthetic.claimCalls).toHaveBeenCalledTimes(2)
  })

  it('卸载/权限移除取消在途授权、丢弃迟到响应；缺权限时不提前 claim 或请求', async () => {
    const pendingAuthorize = deferred<PortalEntryAuthorizeOutcome>()
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'session required', {
          status: 401,
          code: 'session_required',
        })
      }),
    })
    const synthetic = createSyntheticAdapter({
      claim: () => claimOk(),
      authorize: (request) => pendingAuthorize.promise.then(() => ({
        ok: true,
        reason: 'authenticated',
        requestId: request.requestId,
        entryId: request.entryId,
      })),
    })
    const unmounted = await mountExtension({ adapter: synthetic.adapter, api })
    expect(synthetic.authorizeCalls).toHaveBeenCalledTimes(1)
    const request = synthetic.authorizeCalls.mock.calls[0]?.[0]
    unmounted.dispose()
    expect(synthetic.cancelCalls).toHaveBeenCalledWith(
      expect.objectContaining({
        entryId: 'entry-1',
        requestId: request!.requestId,
        reason: 'unmounted',
      }),
    )
    pendingAuthorize.resolve({
      ok: true,
      reason: 'authenticated',
      requestId: request!.requestId,
      entryId: 'entry-1',
    })
    await settle()
    expect(api.restoreSession).toHaveBeenCalledTimes(1)
    cleanups.splice(cleanups.indexOf(unmounted.dispose), 1)

    const permissionPending = deferred<PortalEntryAuthorizeOutcome>()
    const permissionSynthetic = createSyntheticAdapter({
      claim: () => claimOk(),
      authorize: (req) => permissionPending.promise.then(() => ({
        ok: true,
        reason: 'authenticated',
        requestId: req.requestId,
        entryId: req.entryId,
      })),
    })
    const permissionApi = createStubApi({
      restoreSession: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'session required', {
          status: 401,
          code: 'session_required',
        })
      }),
    })
    const permissionMounted = await mountExtension({
      adapter: permissionSynthetic.adapter,
      api: permissionApi,
    })
    expect(permissionSynthetic.authorizeCalls).toHaveBeenCalledTimes(1)
    permissionMounted.chrome.setPermission(false)
    await settle()
    expect(permissionSynthetic.cancelCalls).toHaveBeenCalledWith(
      expect.objectContaining({ entryId: 'entry-1', reason: 'permission_required' }),
    )
    const permRequest = permissionSynthetic.authorizeCalls.mock.calls[0]?.[0]
    permissionPending.resolve({
      ok: true,
      reason: 'authenticated',
      requestId: permRequest!.requestId,
      entryId: permRequest!.entryId,
    })
    await settle()
    expect(permissionMounted.root.textContent).toContain('授权访问服务器')
    expect(permissionMounted.root.textContent).not.toContain('项目门户')
    expect(permissionApi.restoreSession).toHaveBeenCalledTimes(1)
    expect(permissionSynthetic.authorizeCalls).toHaveBeenCalledTimes(1)

    const noPermissionSynthetic = createSyntheticAdapter({ claim: () => claimOk() })
    const noPermissionApi = createStubApi()
    const noPermissionMounted = await mountExtension({
      permission: false,
      adapter: noPermissionSynthetic.adapter,
      api: noPermissionApi,
    })
    expect(noPermissionMounted.root.textContent).toContain('授权访问服务器')
    expect(noPermissionSynthetic.claimCalls).not.toHaveBeenCalled()
    expect(noPermissionSynthetic.authorizeCalls).not.toHaveBeenCalled()
    expect(noPermissionApi.restoreSession).not.toHaveBeenCalled()
    expect(noPermissionMounted.chrome.requestPermission).not.toHaveBeenCalled()
  })

  it('缺服务器配置展示设置引导且不调用 adapter/API', async () => {
    const synthetic = createSyntheticAdapter({ claim: () => claimOk() })
    const api = createStubApi()
    const { root } = await mountExtension({
      settings: { projectCode: PROJECT },
      adapter: synthetic.adapter,
      api,
    })
    expect(root.textContent).toContain('配置服务器地址')
    expect(synthetic.claimCalls).not.toHaveBeenCalled()
    expect(synthetic.authorizeCalls).not.toHaveBeenCalled()
    expect(api.restoreSession).not.toHaveBeenCalled()
  })

  it('claim 项目或 server 快照与路由/配置不匹配时不自动授权并消费入口', async () => {
    const wrongProjectSynthetic = createSyntheticAdapter({
      claim: () => claimOk({ projectCode: 'other-project' }),
      authorize: () => ({ ok: true, reason: 'authenticated' }),
    })
    const wrongProjectApi = createStubApi({
      restoreSession: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'session required', {
          status: 401,
          code: 'session_required',
        })
      }),
    })
    const wrongProject = await mountExtension({
      adapter: wrongProjectSynthetic.adapter,
      api: wrongProjectApi,
    })
    expect(wrongProject.root.textContent).toContain('输入项目访问密钥')
    expect(wrongProjectSynthetic.cancelCalls).toHaveBeenCalledWith(
      expect.objectContaining({ entryId: 'entry-1', reason: 'snapshot_mismatch' }),
    )
    expect(wrongProjectSynthetic.authorizeCalls).not.toHaveBeenCalled()

    const wrongServerSynthetic = createSyntheticAdapter({
      claim: () => claimOk({ server: 'https://other.example.test' }),
      authorize: () => ({ ok: true, reason: 'authenticated' }),
    })
    const wrongServerApi = createStubApi({
      restoreSession: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'session required', {
          status: 401,
          code: 'session_required',
        })
      }),
    })
    const wrongServer = await mountExtension({
      adapter: wrongServerSynthetic.adapter,
      api: wrongServerApi,
    })
    expect(wrongServer.root.textContent).toContain('输入项目访问密钥')
    expect(wrongServerSynthetic.cancelCalls).toHaveBeenCalledWith(
      expect.objectContaining({ entryId: 'entry-1', reason: 'snapshot_mismatch' }),
    )
    expect(wrongServerSynthetic.authorizeCalls).not.toHaveBeenCalled()
  })

  it('旧插件无入口消息或返回 unsupported 时静默回退，会话恢复/手工登录保持可用', async () => {
    const synthetic = createSyntheticAdapter({
      claim: () => ({ version: PORTAL_ENTRY_MESSAGE_VERSION, ok: false, reason: 'unsupported' }),
      authorize: () => ({ ok: true, reason: 'authenticated' }),
    })
    let sessionActive = false
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        if (!sessionActive) {
          throw new PortalApiError('unauthorized', 'session required', {
            status: 401,
            code: 'session_required',
          })
        }
        return SESSION
      }),
      login: vi.fn(async (_code: string, key: string) => {
        if (key !== 'manual-key') {
          throw new PortalApiError('unauthorized', 'bad key', { status: 401, code: 'invalid_project_key' })
        }
        sessionActive = true
        return SESSION
      }),
    })
    const mounted = await mountExtension({ adapter: synthetic.adapter, api })
    expect(mounted.root.textContent).toContain('输入项目访问密钥')
    expect(synthetic.claimCalls).toHaveBeenCalledTimes(1)
    expect(synthetic.authorizeCalls).not.toHaveBeenCalled()
    expect(api.login).not.toHaveBeenCalled()

    const input = mounted.root.querySelector<HTMLInputElement>('#portal-access-key')
    input!.value = 'manual-key'
    input!.dispatchEvent(new Event('input'))
    mounted.root.querySelector<HTMLFormElement>('.access-form')!.dispatchEvent(new Event('submit'))
    await settle()
    expect(api.login).toHaveBeenCalledWith(PROJECT, 'manual-key')
    expect(mounted.root.textContent).toContain('项目门户')

    const existingSessionSynthetic = createSyntheticAdapter({
      claim: () => ({ version: PORTAL_ENTRY_MESSAGE_VERSION, ok: false, reason: 'unsupported' }),
    })
    const existingSession = await mountExtension({
      adapter: existingSessionSynthetic.adapter,
      api: createStubApi(),
    })
    expect(existingSession.root.textContent).toContain('项目门户')
    expect(existingSessionSynthetic.authorizeCalls).not.toHaveBeenCalled()
  })

  it('缺权限后经显式授权重试可完成一次入口授权，授权前不调用 API/adapter', async () => {
    const synthetic = createSyntheticAdapter({
      claim: () => claimOk(),
      authorize: (request) => ({
        ok: true,
        reason: 'authenticated',
        requestId: request.requestId,
        entryId: request.entryId,
      }),
    })
    let restoreCount = 0
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        restoreCount += 1
        if (restoreCount === 1) {
          throw new PortalApiError('unauthorized', 'session required', {
            status: 401,
            code: 'session_required',
          })
        }
        return SESSION
      }),
    })
    const mounted = await mountExtension({
      permission: false,
      adapter: synthetic.adapter,
      api,
    })
    expect(mounted.root.textContent).toContain('授权访问服务器')
    expect(mounted.chrome.requestPermission).not.toHaveBeenCalled()
    expect(synthetic.claimCalls).not.toHaveBeenCalled()
    expect(synthetic.authorizeCalls).not.toHaveBeenCalled()
    expect(api.restoreSession).not.toHaveBeenCalled()
    const grantButton = Array.from(mounted.root.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('授权访问服务器'),
    )
    expect(grantButton).toBeDefined()
    grantButton!.click()
    await settle()
    expect(mounted.chrome.requestPermission).toHaveBeenCalledWith({
      origins: ['https://server.example.test/*'],
    })
    expect(synthetic.claimCalls).toHaveBeenCalledTimes(1)
    expect(synthetic.authorizeCalls).toHaveBeenCalledTimes(1)
    expect(api.restoreSession).toHaveBeenCalledTimes(2)
    expect(mounted.root.textContent).toContain('项目门户')
  })

  it('初始会话有效后的撤销/过期不触发自动授权，且不保留手工密钥到存储/URL', async () => {
    let failNext = false
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        if (failNext) {
          throw new PortalApiError('unauthorized', 'revoked', { status: 401, code: 'session_revoked' })
        }
        return SESSION
      }),
      getReport: vi.fn(async (): Promise<PortalReportDetail> => {
        throw new PortalApiError('unauthorized', 'revoked', { status: 401, code: 'session_revoked' })
      }),
    })
    const synthetic = createSyntheticAdapter({
      claim: () => claimOk(),
      authorize: () => ({ ok: true, reason: 'authenticated' }),
    })
    const { root, router, chrome } = await mountExtension({
      adapter: synthetic.adapter,
      api,
    })
    expect(root.textContent).toContain('项目门户')
    failNext = true
    await router.push(`/p/${PROJECT}/reports/103`)
    await settle()
    expect(root.textContent).toContain('输入项目访问密钥')
    expect(root.textContent).toContain(SESSION_EXPIRED_MESSAGE)
    expect(synthetic.authorizeCalls).not.toHaveBeenCalled()
    expect(chrome.sessionGet).not.toHaveBeenCalled()
    expect(JSON.stringify(synthetic.claimCalls.mock.calls)).not.toContain(SECRET)
    expect(root.innerHTML).not.toContain(SECRET)
  })
})

// Keep unused type import intentional for type-only cancellation checks.
const _cancelReasonTypeCheck: PortalEntryCancelReason = 'config_changed'
void _cancelReasonTypeCheck
