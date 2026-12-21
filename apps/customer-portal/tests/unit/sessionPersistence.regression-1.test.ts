// Regression: device remembers project login; no shared key or real session token in browser storage
// Found during session persistence requirement on 2026-12-21
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SESSION_EXPIRED_MESSAGE } from '@/api/errorMessages'
import { PortalApiError } from '@/api/errors'
import type { PortalApi } from '@/api/types'
import {
  MOCK_SESSIONS_STORAGE_KEY,
  createMockPortal,
  type MockSessionRecord,
} from '@/mock/mockPortal'
import {
  cleanupWrappers,
  createMemoryStorage,
  mountPortal,
  settle,
  type MemoryStorage,
} from './testUtils'

const T0 = new Date('2026-12-21T06:00:00Z')
const PROJECT_KEY = 'demo-portal-key'
const PROJECT_KEY_B = 'demo-portal-key-b'
const LEGACY_KEY = 'bugtags.portal.key.demo-project'

type Wrapper = Awaited<ReturnType<typeof mountPortal>>['wrapper']

function createMock(
  storage: MemoryStorage,
  options: { now?: () => Date; ttl?: number } = {},
): PortalApi {
  return createMockPortal({
    latencyMs: 0,
    storage,
    ...(options.now ? { now: options.now } : {}),
    ...(options.ttl ? { sessionTtlMs: options.ttl } : {}),
  })
}

function serializedStorage(storage: MemoryStorage): string {
  return [...storage.data.entries()].map(([key, value]) => `${key}=${value}`).join('\n')
}

function readRecords(storage: MemoryStorage): Record<string, MockSessionRecord> {
  const raw = storage.getItem(MOCK_SESSIONS_STORAGE_KEY)
  return raw ? (JSON.parse(raw) as Record<string, MockSessionRecord>) : {}
}

function requireRecord(storage: MemoryStorage, projectCode: string): MockSessionRecord {
  const record = readRecords(storage)[projectCode]
  if (!record) {
    throw new Error(`缺少模拟会话记录：${projectCode}`)
  }
  return record
}

function writeRecords(storage: MemoryStorage, records: Record<string, MockSessionRecord>): void {
  storage.setItem(MOCK_SESSIONS_STORAGE_KEY, JSON.stringify(records))
}

async function enterKey(wrapper: Wrapper, key: string): Promise<void> {
  await wrapper.find('#portal-access-key').setValue(key)
  await wrapper.find('.access-form').trigger('submit')
  await settle()
}

beforeEach(() => {
  cleanupWrappers()
})

afterEach(() => {
  cleanupWrappers()
})

describe('设备级项目登录记忆', () => {
  it('首次登录后刷新/重新打开同一项目无需密钥，密钥不写入浏览器存储', async () => {
    const storage = createMemoryStorage()
    const first = await mountPortal('/p/demo-project', createMock(storage, { now: () => T0 }))
    expect(first.wrapper.find('#portal-access-key').exists()).toBe(true)

    await enterKey(first.wrapper, PROJECT_KEY)
    expect(first.wrapper.find('#portal-access-key').exists()).toBe(false)
    expect(first.wrapper.text()).toContain('项目门户')
    expect(first.wrapper.find('.brand__sub').text()).toBe('示例项目 · demo-project')

    const serialized = serializedStorage(storage)
    expect(serialized).not.toContain(PROJECT_KEY)
    expect(serialized).not.toContain(PROJECT_KEY_B)
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.length).toBe(0)
    const record = requireRecord(storage, 'demo-project')
    expect(record.projectCode).toBe('demo-project')
    expect(record.sessionId).toBeTruthy()
    expect(record.sessionId).not.toContain(PROJECT_KEY)

    const reopened = await mountPortal('/p/demo-project', createMock(storage, { now: () => T0 }))
    expect(reopened.wrapper.find('#portal-access-key').exists()).toBe(false)
    expect(reopened.wrapper.text()).toContain('项目门户')
    expect(reopened.wrapper.text()).toContain('共 6 条记录')
  })

  it('关闭再打开同一项目保持登录；项目切换隔离，未登录项目仍需密钥', async () => {
    const storage = createMemoryStorage()
    const first = await mountPortal('/p/demo-project', createMock(storage, { now: () => T0 }))
    await enterKey(first.wrapper, PROJECT_KEY)

    const projectB = await mountPortal('/p/demo-project-b', createMock(storage, { now: () => T0 }))
    expect(projectB.wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(projectB.wrapper.text()).not.toContain('登录已失效')

    await enterKey(projectB.wrapper, PROJECT_KEY)
    expect(projectB.wrapper.text()).toContain('访问密钥无效或已失效，请重新输入。')
    await enterKey(projectB.wrapper, PROJECT_KEY_B)
    expect(projectB.wrapper.text()).toContain('示例项目 B · demo-project-b')

    const projectAReopened = await mountPortal('/p/demo-project', createMock(storage, { now: () => T0 }))
    expect(projectAReopened.wrapper.find('#portal-access-key').exists()).toBe(false)
    expect(projectAReopened.wrapper.text()).toContain('示例项目 · demo-project')

    const records = readRecords(storage)
    expect(records['demo-project']?.projectCode).toBe('demo-project')
    expect(records['demo-project-b']?.projectCode).toBe('demo-project-b')
    expect(records['demo-project']?.sessionId).not.toBe(records['demo-project-b']?.sessionId)
  })

  it('退出清除当前项目会话并回到密钥入口，其他项目会话保留', async () => {
    const storage = createMemoryStorage()
    const portal = createMock(storage, { now: () => T0 })
    await portal.login('demo-project', PROJECT_KEY)
    await portal.login('demo-project-b', PROJECT_KEY_B)

    const { wrapper } = await mountPortal('/p/demo-project', portal)
    expect(wrapper.text()).toContain('项目门户')

    await wrapper.find('button[aria-label="退出当前项目访问"]').trigger('click')
    await settle()
    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(readRecords(storage)['demo-project']).toBeUndefined()
    expect(readRecords(storage)['demo-project-b']).toBeDefined()

    const reopenedA = await mountPortal('/p/demo-project', createMock(storage, { now: () => T0 }))
    expect(reopenedA.wrapper.find('#portal-access-key').exists()).toBe(true)

    const reopenedB = await mountPortal('/p/demo-project-b', createMock(storage, { now: () => T0 }))
    expect(reopenedB.wrapper.find('#portal-access-key').exists()).toBe(false)
    expect(reopenedB.wrapper.text()).toContain('示例项目 B')
  })

  it('会话过期后刷新或重新打开回到密钥入口，提示登录失效并可重新登录', async () => {
    const storage = createMemoryStorage()
    const portal = createMock(storage, { now: () => T0, ttl: 1_000 })
    const first = await mountPortal('/p/demo-project', portal)
    await enterKey(first.wrapper, PROJECT_KEY)
    expect(first.wrapper.find('#portal-access-key').exists()).toBe(false)

    const expiredNow = new Date(T0.getTime() + 1_001)
    const expiredPortal = createMock(storage, { now: () => expiredNow, ttl: 1_000 })
    const reopened = await mountPortal('/p/demo-project', expiredPortal)

    expect(reopened.wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(reopened.wrapper.text()).toContain(SESSION_EXPIRED_MESSAGE)
    expect(readRecords(storage)['demo-project']).toBeUndefined()

    await enterKey(reopened.wrapper, PROJECT_KEY)
    expect(reopened.wrapper.find('#portal-access-key').exists()).toBe(false)
    expect(reopened.wrapper.text()).toContain('项目门户')
    expect(requireRecord(storage, 'demo-project').revoked).toBe(false)
  })

  it('服务端撤销会话后重新打开回到密钥入口并提示登录失效', async () => {
    const storage = createMemoryStorage()
    const portal = createMock(storage, { now: () => T0 })
    await portal.login('demo-project', PROJECT_KEY)
    const current = requireRecord(storage, 'demo-project')
    writeRecords(storage, {
      ...readRecords(storage),
      'demo-project': { ...current, revoked: true },
    })

    const reopened = await mountPortal('/p/demo-project', createMock(storage, { now: () => T0 }))
    expect(reopened.wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(reopened.wrapper.text()).toContain(SESSION_EXPIRED_MESSAGE)
    expect(readRecords(storage)['demo-project']).toBeUndefined()
  })

  it('活动页面请求遇到会话撤销时立即退回密钥入口', async () => {
    const storage = createMemoryStorage()
    const portal = createMock(storage, { now: () => T0 })
    await portal.login('demo-project', PROJECT_KEY)
    const { wrapper } = await mountPortal('/p/demo-project', portal)
    expect(wrapper.text()).toContain('项目门户')

    const current = requireRecord(storage, 'demo-project')
    writeRecords(storage, {
      ...readRecords(storage),
      'demo-project': { ...current, revoked: true },
    })
    await wrapper.find('.entry-card--bug').trigger('click')
    await settle()

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(wrapper.text()).toContain(SESSION_EXPIRED_MESSAGE)
    expect(readRecords(storage)['demo-project']).toBeUndefined()
  })

  it('首次登录失败不创建会话也不保存密钥', async () => {
    const storage = createMemoryStorage()
    const portal = createMock(storage, { now: () => T0 })
    const { wrapper } = await mountPortal('/p/demo-project', portal)

    await enterKey(wrapper, 'wrong-key')

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(wrapper.text()).toContain('访问密钥无效或已失效，请重新输入。')
    expect(storage.data.size).toBe(0)
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.length).toBe(0)
  })

  it('清理旧版 sessionStorage 中的原始访问密钥且不自动登录', async () => {
    const storage = createMemoryStorage()
    sessionStorage.setItem(LEGACY_KEY, PROJECT_KEY)
    const portal = createMock(storage, { now: () => T0 })
    const { wrapper } = await mountPortal('/p/demo-project', portal)

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(sessionStorage.getItem(LEGACY_KEY)).toBeNull()
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.length).toBe(0)
    expect(serializedStorage(storage)).not.toContain(PROJECT_KEY)
  })

  it('退出请求失败时保留当前登录并提示可重试', async () => {
    const session = { project: { code: 'demo-project', name: '示例项目' }, expiresAt: null }
    const logout = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new PortalApiError('network', 'offline'))
      .mockResolvedValueOnce(undefined)
    const api: PortalApi = {
      mode: 'remote',
      restoreSession: vi.fn(async () => session),
      login: vi.fn(async () => session),
      logout,
      listReports: vi.fn(async () => []),
      getReport: vi.fn(async () => {
        throw new Error('unused')
      }),
      getReportScreenshot: vi.fn(async () => new Blob()),
      acceptReport: vi.fn(async () => {
        throw new Error('unused')
      }),
    }
    const { wrapper } = await mountPortal('/p/demo-project', api)

    await wrapper.find('button[aria-label="退出当前项目访问"]').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('退出登录失败，请检查网络后重试。')
    expect(wrapper.find('#portal-access-key').exists()).toBe(false)
    expect(wrapper.text()).toContain('项目门户')

    const retryButton = wrapper.find('.logout-notice button')
    expect(retryButton.exists()).toBe(true)
    await retryButton.trigger('click')
    await settle()
    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(logout).toHaveBeenCalledTimes(2)
  })
})
