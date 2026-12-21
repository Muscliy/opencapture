// Regression: ISSUE-003 — stale access-key error remains while correcting the input
// Found by /qa on 2026-12-21
// Report: .gstack/qa-reports/run-20261221T053346Z/qa-report-127.0.0.1-2026-12-21.md
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PortalApiError } from '@/api/errors'
import type { PortalApi } from '@/api/types'
import { cleanupWrappers, mountPortal, REMOTE_CONFIG, settle } from './testUtils'

function createApi(): PortalApi {
  const project = { code: 'demo-project', name: '示例项目' }
  return {
    mode: 'remote',
    restoreSession: vi.fn(async () => {
      throw new PortalApiError('unauthorized', 'session required', { status: 401, code: 'session_required' })
    }),
    login: vi.fn(async (projectCode, accessKey) => {
      if (accessKey !== 'right-key') {
        throw new PortalApiError('unauthorized', 'invalid key', { status: 401, code: 'invalid_project_key' })
      }
      return { project: { code: projectCode, name: project.name }, expiresAt: '2027-01-01T00:00:00Z' }
    }),
    logout: vi.fn(async () => undefined),
    listReports: vi.fn(async () => []),
    getReport: vi.fn(async () => {
      throw new Error('unused')
    }),
    getReportScreenshot: vi.fn(async () => new Blob()),
    acceptReport: vi.fn(async () => {
      throw new Error('unused')
    }),
  }
}

describe('AccessView regression', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  afterEach(() => {
    cleanupWrappers()
  })

  it('ISSUE-003 输入新密钥时立即清除上一次的密钥错误提示且不落盘密钥', async () => {
    const { wrapper } = await mountPortal('/p/demo-project', createApi(), REMOTE_CONFIG)

    await wrapper.find('#portal-access-key').setValue('wrong-key')
    await wrapper.find('.access-form').trigger('submit')
    await settle()
    expect(wrapper.find('#portal-access-error').text()).toContain('访问密钥无效或已失效，请重新输入。')

    await wrapper.find('#portal-access-key').setValue('right-key')
    expect(wrapper.find('#portal-access-error').exists()).toBe(false)

    await wrapper.find('.access-form').trigger('submit')
    await settle()
    expect(wrapper.text()).toContain('项目门户')
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.length).toBe(0)
    expect(wrapper.text()).not.toContain('right-key')
  })
})
