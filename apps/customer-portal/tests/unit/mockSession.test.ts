// Regression: device remembers project login without persisting the shared key
// Found during session persistence requirement on 2026-12-21
import { describe, expect, it } from 'vitest'

import {
  MOCK_DEMO_PROJECTS,
  MOCK_SESSIONS_STORAGE_KEY,
  MOCK_STORAGE_KEY,
  createMockPortal,
  type MockSessionRecord,
} from '@/mock/mockPortal'
import { createMemoryStorage, type MemoryStorage } from './testUtils'

const T0 = new Date('2026-12-21T06:00:00Z')

function keyFor(projectCode: string): string {
  const demo = MOCK_DEMO_PROJECTS.find((item) => item.projectCode === projectCode)
  if (!demo) throw new Error(`未知演示项目：${projectCode}`)
  return demo.accessKey
}

function readRecords(storage: MemoryStorage): Record<string, MockSessionRecord> {
  const raw = storage.getItem(MOCK_SESSIONS_STORAGE_KEY)
  return raw ? (JSON.parse(raw) as Record<string, MockSessionRecord>) : {}
}

function writeRecords(storage: MemoryStorage, records: Record<string, MockSessionRecord>): void {
  storage.setItem(MOCK_SESSIONS_STORAGE_KEY, JSON.stringify(records))
}

describe('mock 会话持久登录', () => {
  it('登录后只写入不透明模拟会话记录，不保存共用密钥', async () => {
    const storage = createMemoryStorage()
    const portal = createMockPortal({ latencyMs: 0, storage, now: () => T0, sessionTtlMs: 60_000 })

    const session = await portal.login('demo-project', keyFor('demo-project'))

    expect(session.project).toEqual({ code: 'demo-project', name: '示例项目' })
    expect(session.expiresAt).toBe(new Date(T0.getTime() + 60_000).toISOString())
    const records = readRecords(storage)
    expect(Object.keys(records)).toEqual(['demo-project'])
    const record = records['demo-project']
    expect(record).toMatchObject({ projectCode: 'demo-project', revoked: false })
    expect(record?.sessionId).toBeTruthy()
    expect(record?.sessionId).not.toBe(keyFor('demo-project'))

    const serialized = [...storage.data.entries()].map(([key, value]) => `${key}=${value}`).join('\n')
    for (const demo of MOCK_DEMO_PROJECTS) {
      expect(serialized).not.toContain(demo.accessKey)
    }
    expect(serialized).toContain(MOCK_SESSIONS_STORAGE_KEY)
  })

  it('新页面/重新创建客户端实例后可用同一模拟状态恢复项目登录', async () => {
    const storage = createMemoryStorage()
    const first = createMockPortal({ latencyMs: 0, storage, now: () => T0 })
    await first.login('demo-project', keyFor('demo-project'))

    const reopened = createMockPortal({ latencyMs: 0, storage, now: () => T0 })
    const restored = await reopened.restoreSession('demo-project')

    expect(restored.project).toEqual({ code: 'demo-project', name: '示例项目' })
    const reports = await reopened.listReports('demo-project')
    expect(reports).toHaveLength(6)
  })

  it('项目切换隔离：每个项目独立会话，未登录项目仍需密钥', async () => {
    const storage = createMemoryStorage()
    const portal = createMockPortal({ latencyMs: 0, storage, now: () => T0 })
    await portal.login('demo-project', keyFor('demo-project'))

    const reopened = createMockPortal({ latencyMs: 0, storage, now: () => T0 })
    await expect(reopened.restoreSession('demo-project-b')).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_required',
    })
    await expect(reopened.listReports('demo-project-b')).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_required',
    })
    await reopened.login('demo-project-b', keyFor('demo-project-b'))

    expect((await reopened.restoreSession('demo-project')).project.code).toBe('demo-project')
    expect((await reopened.restoreSession('demo-project-b')).project.code).toBe('demo-project-b')
    expect((await reopened.listReports('demo-project')).map((report) => report.id)).toEqual([
      103, 104, 102, 101, 106, 105,
    ])
    expect((await reopened.listReports('demo-project-b')).map((report) => report.id)).toEqual([202, 201])
  })

  it('退出仅注销当前项目会话且幂等', async () => {
    const storage = createMemoryStorage()
    const portal = createMockPortal({ latencyMs: 0, storage, now: () => T0 })
    await portal.login('demo-project', keyFor('demo-project'))
    await portal.login('demo-project-b', keyFor('demo-project-b'))

    await portal.logout('demo-project')

    expect(Object.keys(readRecords(storage))).toEqual(['demo-project-b'])
    await expect(portal.restoreSession('demo-project')).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_required',
    })
    await expect(portal.listReports('demo-project')).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_required',
    })
    expect((await portal.restoreSession('demo-project-b')).project.code).toBe('demo-project-b')
    await expect(portal.logout('demo-project')).resolves.toBeUndefined()
  })

  it('会话过期后返回登录并清理到期记录，重新登录可恢复', async () => {
    const storage = createMemoryStorage()
    let currentNow = T0
    const portal = createMockPortal({
      latencyMs: 0,
      storage,
      now: () => currentNow,
      sessionTtlMs: 1_000,
    })
    await portal.login('demo-project', keyFor('demo-project'))

    currentNow = new Date(T0.getTime() + 1_001)
    const reopened = createMockPortal({ latencyMs: 0, storage, now: () => currentNow, sessionTtlMs: 1_000 })
    await expect(reopened.restoreSession('demo-project')).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_expired',
    })
    expect(readRecords(storage)['demo-project']).toBeUndefined()

    await reopened.login('demo-project', keyFor('demo-project'))
    expect((await reopened.restoreSession('demo-project')).project.code).toBe('demo-project')
  })

  it('会话在有效期内但被撤销时，恢复与数据请求均返回撤销错误', async () => {
    const storage = createMemoryStorage()
    const portal = createMockPortal({ latencyMs: 0, storage, now: () => T0 })
    await portal.login('demo-project', keyFor('demo-project'))
    const records = readRecords(storage)
    const record = records['demo-project']
    expect(record).toBeDefined()
    writeRecords(storage, {
      ...records,
      'demo-project': { ...record!, revoked: true },
    })

    await expect(portal.restoreSession('demo-project')).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_revoked',
    })
    expect(readRecords(storage)['demo-project']).toBeUndefined()
  })

  it('活动会话被服务端撤销后，业务数据请求返回撤销错误', async () => {
    const storage = createMemoryStorage()
    const portal = createMockPortal({ latencyMs: 0, storage, now: () => T0 })
    await portal.login('demo-project', keyFor('demo-project'))
    const records = readRecords(storage)
    const record = records['demo-project']
    writeRecords(storage, {
      ...records,
      'demo-project': { ...record!, revoked: true },
    })

    await expect(portal.listReports('demo-project')).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_revoked',
    })

    await portal.login('demo-project', keyFor('demo-project'))
    const refreshed = readRecords(storage)
    writeRecords(storage, {
      ...refreshed,
      'demo-project': { ...refreshed['demo-project']!, revoked: true },
    })
    await expect(portal.getReport('demo-project', 103)).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_revoked',
    })
  })

  it('会话记录绑定错误项目时视为无效会话并清理', async () => {
    const storage = createMemoryStorage()
    const portal = createMockPortal({ latencyMs: 0, storage, now: () => T0 })
    await portal.login('demo-project', keyFor('demo-project'))
    const records = readRecords(storage)
    const record = records['demo-project']
    writeRecords(storage, {
      ...records,
      'demo-project': { ...record!, projectCode: 'demo-project-b' },
    })

    await expect(portal.restoreSession('demo-project')).rejects.toMatchObject({
      kind: 'unauthorized',
      code: 'session_invalid',
    })
    expect(readRecords(storage)['demo-project']).toBeUndefined()
  })

  it('存储不可用时退回内存模拟会话，不泄露密钥到存储', async () => {
    const base = createMemoryStorage()
    const failing: MemoryStorage = {
      data: base.data,
      getItem: (key) => base.getItem(key),
      setItem: () => {
        throw new Error('quota exceeded')
      },
      removeItem: (key) => base.removeItem(key),
    }
    const portal = createMockPortal({ latencyMs: 0, storage: failing, now: () => T0 })
    await portal.login('demo-project', keyFor('demo-project'))
    expect((await portal.restoreSession('demo-project')).project.code).toBe('demo-project')
    await expect(portal.listReports('demo-project')).resolves.toHaveLength(6)
    expect(base.data.has(MOCK_STORAGE_KEY)).toBe(false)
    expect(base.data.has(MOCK_SESSIONS_STORAGE_KEY)).toBe(false)

    const newInstance = createMockPortal({ latencyMs: 0, storage: failing, now: () => T0 })
    await expect(newInstance.restoreSession('demo-project')).rejects.toMatchObject({
      kind: 'unauthorized',
    })
  })
})
