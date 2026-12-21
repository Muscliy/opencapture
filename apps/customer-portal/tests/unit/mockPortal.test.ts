import { describe, expect, it } from 'vitest'

import { PortalApiError } from '@/api/errors'
import type { PortalApi, PortalReportDetail } from '@/api/types'
import { MOCK_DEMO_PROJECTS, MOCK_STORAGE_KEY, createMockPortal } from '@/mock/mockPortal'
import { createMemoryStorage, type MemoryStorage } from './testUtils'

const FIXED_NOW = new Date('2026-12-21T06:00:00Z')

function keyFor(projectCode: string): string {
  const demo = MOCK_DEMO_PROJECTS.find((item) => item.projectCode === projectCode)
  if (!demo) throw new Error(`未知演示项目：${projectCode}`)
  return demo.accessKey
}

function createPortal(storage: MemoryStorage | null = null): PortalApi {
  return createMockPortal({ latencyMs: 0, storage, now: () => FIXED_NOW })
}

async function createLoggedInPortal(
  projectCode = 'demo-project',
  storage: MemoryStorage | null = null,
): Promise<PortalApi> {
  const portal = createPortal(storage)
  await portal.login(projectCode, keyFor(projectCode))
  return portal
}

async function expectApiError(promise: Promise<unknown>, kind: string, code?: string): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(PortalApiError)
  await promise.catch((error: PortalApiError) => {
    expect(error.kind).toBe(kind)
    if (code) {
      expect(error.code).toBe(code)
    }
  })
}

describe('mockPortal 登录鉴权与项目隔离', () => {
  it('提供两个演示项目且密钥各不相同', () => {
    expect(MOCK_DEMO_PROJECTS).toHaveLength(2)
    expect(new Set(MOCK_DEMO_PROJECTS.map((item) => item.accessKey)).size).toBe(2)
  })

  it('无效密钥返回未授权，未知项目返回不存在', async () => {
    const portal = createPortal()
    await expectApiError(portal.login('demo-project', 'wrong-key'), 'unauthorized', 'invalid_project_key')
    await expectApiError(portal.login('missing-project', 'demo-portal-key'), 'not_found', 'project_not_found')
  })

  it('每个项目的密钥只能登录对应项目，会话按项目隔离', async () => {
    const portal = createPortal()
    await expectApiError(portal.login('demo-project-b', 'demo-portal-key'), 'unauthorized', 'invalid_project_key')

    const loginA = await portal.login('demo-project', 'demo-portal-key')
    expect(loginA.project).toEqual({ code: 'demo-project', name: '示例项目' })
    expect(loginA.expiresAt).toBeTruthy()

    await expectApiError(portal.restoreSession('demo-project-b'), 'unauthorized', 'session_required')
    await expectApiError(portal.listReports('demo-project-b'), 'unauthorized', 'session_required')

    const loginB = await portal.login('demo-project-b', 'demo-portal-key-b')
    expect(loginB.project).toEqual({ code: 'demo-project-b', name: '示例项目 B' })
    expect((await portal.restoreSession('demo-project')).project.code).toBe('demo-project')
    expect((await portal.restoreSession('demo-project-b')).project.code).toBe('demo-project-b')
  })

  it('数据接口在无会话时返回未授权', async () => {
    const portal = createPortal()
    await expectApiError(portal.listReports('demo-project'), 'unauthorized', 'session_required')
    await expectApiError(portal.getReport('demo-project', 103), 'unauthorized', 'session_required')
    await expectApiError(portal.getReportScreenshot('demo-project', 103), 'unauthorized', 'session_required')
    await expectApiError(portal.acceptReport('demo-project', 103, '张三'), 'unauthorized', 'session_required')
  })

  it('列表只包含当前项目的摘要字段且按更新时间倒序', async () => {
    const portal = createPortal()
    await portal.login('demo-project', 'demo-portal-key')
    await portal.login('demo-project-b', 'demo-portal-key-b')

    const reportsA = await portal.listReports('demo-project')
    expect(reportsA.map((report) => report.id)).toEqual([103, 104, 102, 101, 106, 105])
    expect(reportsA.every((report) => !('description' in report))).toBe(true)
    expect(reportsA.every((report) => !('resolution' in report))).toBe(true)
    const reportsB = await portal.listReports('demo-project-b')
    expect(reportsB.map((report) => report.id)).toEqual([202, 201])
  })
})

describe('mockPortal 详情、截图与验收', () => {
  it('读取详情，缺失记录返回不存在', async () => {
    const portal = await createLoggedInPortal()
    const report = await portal.getReport('demo-project', 103)
    expect(report.title).toBe('扫码上料后工单状态未刷新')
    expect(report.assignee_name).toBe('李工')
    expect(report.acceptance_status).toBe('pending')
    await expectApiError(portal.getReport('demo-project', 999), 'not_found', 'report_not_found')
  })

  it('验收人姓名不合法时拒绝', async () => {
    const portal = await createLoggedInPortal()
    await expectApiError(portal.acceptReport('demo-project', 103, '   '), 'validation')
    await expectApiError(portal.acceptReport('demo-project', 103, '张'.repeat(121)), 'validation')
    await expectApiError(portal.acceptReport('demo-project', 103, '张\0三'), 'validation')
  })

  it('非待验收记录验收时返回冲突', async () => {
    const portal = await createLoggedInPortal()
    await expectApiError(portal.acceptReport('demo-project', 101, '张三'), 'conflict')
    await expectApiError(portal.acceptReport('demo-project', 105, '张三'), 'conflict')
  })

  it('验收通过后关单并记录姓名与时间，重复验收返回冲突', async () => {
    const portal = await createLoggedInPortal()
    const updated = await portal.acceptReport('demo-project', 103, '  张三  ')
    expect(updated).toMatchObject<Partial<PortalReportDetail>>({
      id: 103,
      status: 'closed',
      acceptance_status: 'passed',
      accepted_by_name: '张三',
      accepted_at: FIXED_NOW.toISOString(),
      updated_at: FIXED_NOW.toISOString(),
    })

    const detail = await portal.getReport('demo-project', 103)
    expect(detail.status).toBe('closed')
    expect(detail.accepted_by_name).toBe('张三')
    await expectApiError(portal.acceptReport('demo-project', 103, '李四'), 'conflict')
  })

  it('模拟状态与登录状态写入专用模拟存储，可在重新创建后恢复', async () => {
    const storage = createMemoryStorage()
    const portal = await createLoggedInPortal('demo-project', storage)
    await portal.acceptReport('demo-project', 103, '张三')
    expect(storage.data.has(MOCK_STORAGE_KEY)).toBe(true)

    const restored = createPortal(storage)
    expect((await restored.restoreSession('demo-project')).project.code).toBe('demo-project')
    const detail = await restored.getReport('demo-project', 103)
    expect(detail.status).toBe('closed')
    expect(detail.accepted_by_name).toBe('张三')
  })

  it('损坏的上报存储数据回退到初始种子数据', async () => {
    const storage = createMemoryStorage()
    const portal = await createLoggedInPortal('demo-project', storage)
    storage.setItem(MOCK_STORAGE_KEY, '{not-json')

    const restored = createPortal(storage)
    const detail = await restored.getReport('demo-project', 103)
    expect(detail.status).toBe('pending_acceptance')
    expect((await portal.restoreSession('demo-project')).project.code).toBe('demo-project')
  })
})
