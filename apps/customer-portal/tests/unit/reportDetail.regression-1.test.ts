// Regression: ISSUE-001 — request detail labels description as 问题描述
// Regression: ISSUE-005 — detail page does not show the submitted screenshot
// Found by /qa on 2026-12-21
// Report: .gstack/qa-reports/run-20261221T053346Z/qa-report-127.0.0.1-2026-12-21.md
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SESSION_EXPIRED_MESSAGE } from '@/api/errorMessages'
import { PortalApiError } from '@/api/errors'
import type { PortalApi, PortalReportDetail } from '@/api/types'
import { createMockPortal } from '@/mock/mockPortal'
import { cleanupWrappers, mountPortal, settle } from './testUtils'

const REPORT: PortalReportDetail = {
  id: 103,
  report_type: 'bug',
  title: '扫码上料后工单状态未刷新',
  reporter_name: '陈工',
  status: 'pending_acceptance',
  acceptance_status: 'pending',
  assignee_name: '李工',
  created_at: '2026-12-17T11:00:00Z',
  updated_at: '2026-12-21T03:15:00Z',
  description: '扫码上料成功后，工单看板仍停留在“待上料”状态。',
  resolution: '已修复工单状态刷新逻辑。',
  accepted_by_name: null,
  accepted_at: null,
}

const SESSION = {
  project: { code: 'demo-project', name: '示例项目' },
  expiresAt: '2027-01-01T00:00:00Z',
}

function createDetailApi(overrides: Partial<PortalApi> = {}): PortalApi {
  return {
    mode: 'remote',
    restoreSession: vi.fn(async () => SESSION),
    login: vi.fn(async () => SESSION),
    logout: vi.fn(async () => undefined),
    listReports: vi.fn(async () => []),
    getReport: vi.fn(async () => ({ ...REPORT })),
    getReportScreenshot: vi.fn(async () => new Blob(['<svg/>'], { type: 'image/svg+xml' })),
    acceptReport: vi.fn(async () => ({ ...REPORT })),
    ...overrides,
  }
}

async function createLoggedInMockPortal() {
  const api = createMockPortal({ latencyMs: 0, storage: null })
  await api.login('demo-project', 'demo-portal-key')
  return api
}

describe('ReportDetailView regression', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  afterEach(() => {
    cleanupWrappers()
  })

  it('ISSUE-001 需求详情展示“需求描述”，问题详情展示“问题描述”', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper, router } = await mountPortal('/p/demo-project/reports/104', api)

    expect(wrapper.find('.content-panel h2').text()).toBe('需求描述')

    await router.push('/p/demo-project/reports/103')
    await settle()
    expect(wrapper.find('.content-panel h2').text()).toBe('问题描述')
  })

  it('ISSUE-005 详情页加载并展示截图，附带可访问的替代文本', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    const panel = wrapper.find('.screenshot-panel')
    expect(panel.exists()).toBe(true)
    expect(panel.text()).toContain('截图')
    const image = panel.find('img')
    expect(image.exists()).toBe(true)
    expect(image.attributes('alt')).toBe('问题截图：扫码上料后工单状态未刷新')
    expect(image.attributes('src')).toMatch(/^blob:/)
    expect(panel.text()).toContain('在新窗口查看大图')
  })

  it('ISSUE-005 需求详情截图替代文本使用“需求截图”', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper } = await mountPortal('/p/demo-project/reports/104', api)

    expect(wrapper.find('.screenshot-panel img').attributes('alt')).toBe('需求截图：希望支持按班次汇总不良品数量')
  })

  it('ISSUE-005 截图加载失败时显示提示并可重试', async () => {
    const getReportScreenshot = vi
      .fn<() => Promise<Blob>>()
      .mockRejectedValueOnce(new PortalApiError('network', 'offline'))
      .mockResolvedValueOnce(new Blob(['<svg/>'], { type: 'image/svg+xml' }))
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', createDetailApi({ getReportScreenshot }))

    const panel = wrapper.find('.screenshot-panel')
    expect(panel.text()).toContain('无法连接 OS 系统，请检查网络后重试。')
    expect(panel.find('img').exists()).toBe(false)

    const retry = panel.findAll('button').find((button) => button.text() === '重试')
    expect(retry).toBeDefined()
    await retry!.trigger('click')
    await settle()

    expect(getReportScreenshot).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.screenshot-panel img').exists()).toBe(true)
    expect(wrapper.find('.screenshot-panel').text()).not.toContain('无法连接 OS 系统')
  })

  it('ISSUE-005 截图接口返回未授权时退出当前会话并提示登录失效', async () => {
    const { wrapper } = await mountPortal(
      '/p/demo-project/reports/103',
      createDetailApi({
        getReportScreenshot: vi.fn(async () => {
          throw new PortalApiError('unauthorized', 'expired', { status: 401, code: 'session_expired' })
        }),
      }),
    )

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(wrapper.text()).toContain(SESSION_EXPIRED_MESSAGE)
  })
})
