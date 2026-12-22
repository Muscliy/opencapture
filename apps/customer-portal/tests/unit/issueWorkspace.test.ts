import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SESSION_EXPIRED_MESSAGE } from '@/api/errorMessages'
import { PortalApiError } from '@/api/errors'
import type { PortalApi, PortalReportDetail, PortalReportSummary } from '@/api/types'
import { createMockPortal } from '@/mock/mockPortal'
import { cleanupWrappers, mountPortal, settle } from './testUtils'

const SESSION = {
  project: { code: 'demo-project', name: '示例项目' },
  expiresAt: '2027-01-01T00:00:00Z',
}

async function createLoggedInMockPortal(now?: () => Date): Promise<PortalApi> {
  const portal = createMockPortal({ latencyMs: 0, storage: null, ...(now ? { now } : {}) })
  await portal.login('demo-project', 'demo-portal-key')
  return portal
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

function buttonByText(wrapper: Awaited<ReturnType<typeof mountPortal>>['wrapper'], text: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(text))
  if (!button) throw new Error(`未找到按钮：${text}`)
  return button
}

beforeEach(() => {
  cleanupWrappers()
})

afterEach(() => {
  cleanupWrappers()
})

describe('问题页桌面分栏', () => {
  it('桌面问题列表为紧凑编号/标题/状态行并保留状态筛选与未选中占位', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper } = await mountPortal('/p/demo-project/issues', api)

    expect(wrapper.find('.portal-main').classes()).toContain('portal-main--wide')
    expect(wrapper.find('.issue-workspace--list').exists()).toBe(true)
    expect(wrapper.find('.issue-list-pane .page-heading h1').text()).toBe('问题')
    expect(wrapper.find('.issue-placeholder').text()).toContain('选择一个问题查看详情')
    const rows = wrapper.findAll('.issue-row')
    expect(rows).toHaveLength(4)
    expect(rows.map((row) => row.text())).toEqual(
      expect.arrayContaining([
        expect.stringContaining('#101'),
        expect.stringContaining('#102'),
        expect.stringContaining('#103'),
        expect.stringContaining('#105'),
      ]),
    )
    const openRow = rows.find((row) => row.text().includes('#101'))
    expect(openRow?.text()).toContain('注塑机温度曲线偶发丢失')
    expect(openRow?.text()).toContain('打开')
    const pendingRow = rows.find((row) => row.text().includes('#103'))
    expect(pendingRow?.text()).toContain('扫码上料后工单状态未刷新')
    expect(pendingRow?.text()).toContain('已解决')
    expect(rows.every((row) => !row.text().includes('上报人'))).toBe(true)
    expect(wrapper.findAll('.issue-row--selected')).toHaveLength(0)
    expect(wrapper.get('.issue-row[href="/p/demo-project/reports/103"]').attributes('title')).toBe(
      '扫码上料后工单状态未刷新',
    )
  })

  it('桌面直接访问问题详情时同页显示左栏选中项与右栏既有详情，筛选与返回链接保留', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper } = await mountPortal('/p/demo-project/reports/103?status=pending_acceptance', api)

    expect(wrapper.find('.portal-main').classes()).toContain('portal-main--wide')
    expect(wrapper.find('.issue-workspace--detail').exists()).toBe(true)
    const selected = wrapper.findAll('.issue-row--selected')
    expect(selected).toHaveLength(1)
    expect(selected[0]!.text()).toContain('#103')
    expect(selected[0]!.text()).toContain('已解决')
    expect(selected[0]!.attributes('aria-current')).toBe('page')
    expect(wrapper.find('.issue-list-pane .page-heading h2').text()).toBe('问题')
    expect(wrapper.get('.issue-row').attributes('href')).toBe('/p/demo-project/reports/103?status=pending_acceptance')

    expect(wrapper.find('h1').text()).toBe('扫码上料后工单状态未刷新')
    expect(wrapper.find('.detail-header__badges').text()).toContain('已解决')
    expect(wrapper.find('.content-panel').text()).toContain('问题描述')
    expect(wrapper.find('.content-panel').text()).toContain('扫码上料成功后，工单看板仍停留在“待上料”状态')
    expect(wrapper.find('.screenshot-panel img').attributes('alt')).toBe(
      '问题截图：扫码上料后工单状态未刷新',
    )
    expect(buttonByText(wrapper, '验收并关闭').exists()).toBe(true)
    expect(wrapper.get('.back-link').attributes('href')).toBe(
      '/p/demo-project/issues?status=pending_acceptance',
    )
    expect(wrapper.get('.detail-header__badges').text()).toContain('当前状态')
    expect(wrapper.get('.detail-header__meta').text()).toContain('修复人：李工')
    expect(wrapper.find('.report-detail--workspace .detail-main .screenshot-panel').exists()).toBe(true)
    expect(wrapper.find('.report-detail--workspace .detail-aside .info-panel').exists()).toBe(true)
    expect(buttonByText(wrapper, '刷新状态').exists()).toBe(true)
  })

  it('需求详情保持单栏原布局，不渲染问题左栏', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper } = await mountPortal('/p/demo-project/reports/104', api)

    expect(wrapper.find('.issue-workspace--single').exists()).toBe(true)
    expect(wrapper.find('.issue-list-pane').exists()).toBe(false)
    expect(wrapper.find('.portal-main').classes()).not.toContain('portal-main--wide')
    expect(wrapper.find('h1').text()).toBe('希望支持按班次汇总不良品数量')
    expect(wrapper.find('.content-panel h2').text()).toBe('需求描述')
  })

  it('详情切换复用已加载左栏、更新选中高亮并保留浏览器历史', async () => {
    const summaries: PortalReportSummary[] = [
      {
        id: 101,
        report_type: 'bug',
        title: '问题一',
        reporter_name: '陈工',
        status: 'todo',
        acceptance_status: 'not_ready',
        assignee_name: null,
        created_at: '2026-12-18T09:20:00Z',
        updated_at: '2026-12-18T09:20:00Z',
      },
      {
        id: 102,
        report_type: 'bug',
        title: '问题二',
        reporter_name: '林工',
        status: 'in_progress',
        acceptance_status: 'not_ready',
        assignee_name: '王工',
        created_at: '2026-12-19T02:10:00Z',
        updated_at: '2026-12-20T06:30:00Z',
      },
    ]
    const details: PortalReportDetail[] = summaries.map((summary) => ({
      ...summary,
      description: `${summary.title}的描述`,
      resolution: summary.id === 101 ? null : '处理中',
      accepted_by_name: null,
      accepted_at: null,
    }))
    const listReports = vi.fn(async () => summaries.map((item) => ({ ...item })))
    const getReport = vi.fn(async (_projectCode: string, id: number) => {
      const detail = details.find((item) => item.id === id)
      if (!detail) throw new PortalApiError('not_found', 'missing', { status: 404, code: 'report_not_found' })
      return { ...detail }
    })
    const api = createStubApi({ listReports, getReport })
    const { wrapper, router } = await mountPortal('/p/demo-project/issues', api)

    expect(listReports).toHaveBeenCalledTimes(1)
    await wrapper.get('.issue-row[href="/p/demo-project/reports/101"]').trigger('click')
    await settle()
    expect(router.currentRoute.value.fullPath).toBe('/p/demo-project/reports/101')
    expect(wrapper.find('h1').text()).toBe('问题一')
    expect(wrapper.get('.issue-row--selected').text()).toContain('#101')
    expect(listReports).toHaveBeenCalledTimes(2)

    await wrapper.get('.issue-row[href="/p/demo-project/reports/102"]').trigger('click')
    await settle()
    expect(router.currentRoute.value.fullPath).toBe('/p/demo-project/reports/102')
    expect(wrapper.find('h1').text()).toBe('问题二')
    expect(wrapper.get('.issue-row--selected').text()).toContain('#102')
    expect(listReports).toHaveBeenCalledTimes(2)
    expect(getReport).toHaveBeenLastCalledWith('demo-project', 102)

    router.back()
    await settle()
    expect(router.currentRoute.value.fullPath).toBe('/p/demo-project/reports/101')
    expect(wrapper.find('h1').text()).toBe('问题一')
    expect(wrapper.get('.issue-row--selected').text()).toContain('#101')
    expect(listReports).toHaveBeenCalledTimes(2)
  })

  it('详情页左栏筛选只更新列表与查询、不关闭详情，并同步返回链接筛选', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper, router } = await mountPortal('/p/demo-project/reports/103', api)

    const closedTab = wrapper
      .findAll('.status-tabs .el-tabs__item')
      .find((tab) => tab.text().startsWith('已关闭'))
    expect(closedTab).toBeDefined()
    await closedTab!.trigger('click')
    await settle()

    expect(router.currentRoute.value.fullPath).toBe('/p/demo-project/reports/103?status=closed')
    expect(wrapper.find('h1').text()).toBe('扫码上料后工单状态未刷新')
    expect(wrapper.findAll('.issue-row')).toHaveLength(1)
    expect(wrapper.get('.issue-row').text()).toContain('登录页提示文案错别字')
    expect(wrapper.find('.issue-row--selected').exists()).toBe(false)
    expect(wrapper.get('.back-link').attributes('href')).toBe('/p/demo-project/issues?status=closed')
  })

  it('左栏按编号或标题定位，与状态筛选叠加并同步 URL、选中项与返回链接', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper, router } = await mountPortal('/p/demo-project/issues', api)

    const locator = wrapper.get('.issue-locator__input')
    expect(locator.attributes('aria-label')).toBe('按编号或标题定位问题')

    await locator.setValue('103')
    await settle()
    expect(router.currentRoute.value.query.q).toBe('103')
    expect(wrapper.findAll('.issue-row')).toHaveLength(1)
    expect(wrapper.get('.issue-row').text()).toContain('#103')
    expect(wrapper.find('.page-heading__meta').text()).toBe('共 1 条')
    expect(wrapper.findAll('.status-tabs .el-tabs__item').map((tab) => tab.text().replace(/\s+/g, ''))).toEqual([
      '全部1',
      '打开0', '重新打开0',
      '进行中0',
      '已解决1',
      '已关闭0',
    ])

    await locator.setValue('模具')
    await settle()
    expect(router.currentRoute.value.query.q).toBe('模具')
    expect(wrapper.findAll('.issue-row')).toHaveLength(1)
    expect(wrapper.get('.issue-row').text()).toContain('#102')
    expect(wrapper.get('.issue-row').text()).toContain('模具保养记录导出缺少操作员列')

    await locator.setValue('不存在')
    await settle()
    expect(wrapper.findAll('.issue-row')).toHaveLength(0)
    expect(wrapper.text()).toContain('未找到匹配的问题')
    expect(wrapper.text()).toContain('没有编号或标题匹配“不存在”的问题')
    await buttonByText(wrapper, '清除定位').trigger('click')
    await settle()
    expect(router.currentRoute.value.query.q).toBeUndefined()
    expect(wrapper.findAll('.issue-row')).toHaveLength(4)

    await locator.setValue('扫码')
    await settle()
    const pendingTab = wrapper
      .findAll('.status-tabs .el-tabs__item')
      .find((tab) => tab.text().startsWith('已解决'))
    await pendingTab!.trigger('click')
    await settle()
    expect(router.currentRoute.value.query).toMatchObject({ status: 'pending_acceptance', q: '扫码' })
    expect(wrapper.findAll('.issue-row')).toHaveLength(1)
    const detailLink = wrapper.get('.issue-row')
    await detailLink.trigger('click')
    await settle()
    expect(router.currentRoute.value.fullPath).toBe(
      '/p/demo-project/reports/103?status=pending_acceptance&q=%E6%89%AB%E7%A0%81',
    )
    expect(wrapper.find('.issue-row--selected').text()).toContain('#103')
    expect(wrapper.get('.back-link').attributes('href')).toBe(
      '/p/demo-project/issues?status=pending_acceptance&q=%E6%89%AB%E7%A0%81',
    )
  })

  it('右栏验收通过后更新左侧选中项状态并保留选中高亮', async () => {
    const api = await createLoggedInMockPortal(() => new Date('2026-12-21T06:00:00Z'))
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    expect(wrapper.get('.issue-row--selected').text()).toContain('已解决')
    await buttonByText(wrapper, '验收并关闭').trigger('click')
    await wrapper.find('#acceptor-name').setValue('张三')
    await wrapper.find('.dialog-body').trigger('submit')
    await settle()

    expect(wrapper.text()).toContain('验收通过，记录已关闭')
    const selected = wrapper.get('.issue-row--selected')
    expect(selected.text()).toContain('#103')
    expect(selected.text()).toContain('已关闭')
    expect(selected.attributes('aria-current')).toBe('page')
    expect(selected.text()).not.toContain('已解决')
  })

  it('验收关单后同步左栏状态计数，筛选切到已关闭时仍高亮当前记录，待验收筛选下移出该行', async () => {
    const api = await createLoggedInMockPortal(() => new Date('2026-12-21T06:00:00Z'))
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    const tabTexts = () =>
      wrapper.findAll('.status-tabs .el-tabs__item').map((tab) => tab.text().replace(/\s+/g, ''))
    expect(tabTexts()).toEqual(['全部4', '打开1', '重新打开0', '进行中1', '已解决1', '已关闭1'])
    await buttonByText(wrapper, '验收并关闭').trigger('click')
    await wrapper.find('#acceptor-name').setValue('张三')
    await wrapper.find('.dialog-body').trigger('submit')
    await settle()
    expect(tabTexts()).toEqual(['全部4', '打开1', '重新打开0', '进行中1', '已解决0', '已关闭2'])
    expect(wrapper.get('.issue-row--selected').text()).toContain('已关闭')

    const pendingTab = wrapper
      .findAll('.status-tabs .el-tabs__item')
      .find((tab) => tab.text().startsWith('已解决'))
    await pendingTab!.trigger('click')
    await settle()
    expect(wrapper.findAll('.issue-row')).toHaveLength(0)
    expect(wrapper.text()).toContain('暂无已解决问题')
    expect(wrapper.find('h1').text()).toBe('扫码上料后工单状态未刷新')
    expect(wrapper.findAll('button').some((button) => button.text() === '验收通过')).toBe(false)

    const closedTab = wrapper
      .findAll('.status-tabs .el-tabs__item')
      .find((tab) => tab.text().startsWith('已关闭'))
    await closedTab!.trigger('click')
    await settle()
    expect(wrapper.findAll('.issue-row')).toHaveLength(2)
    expect(wrapper.get('.issue-row--selected').text()).toContain('#103')
    expect(wrapper.get('.issue-row--selected').text()).toContain('已关闭')
    expect(wrapper.get('.back-link').attributes('href')).toBe('/p/demo-project/issues?status=closed')
  })

  it('问题列表加载遇到未授权时退出会话并回到密钥入口', async () => {
    const api = createStubApi({
      listReports: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'revoked', { status: 401, code: 'session_revoked' })
      }),
    })
    const { wrapper } = await mountPortal('/p/demo-project/issues', api)

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(wrapper.text()).toContain(SESSION_EXPIRED_MESSAGE)
  })

  it('直达问题详情遇到未授权时退出会话并回到密钥入口', async () => {
    const api = createStubApi({
      getReport: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'revoked', { status: 401, code: 'session_revoked' })
      }),
    })
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(wrapper.text()).toContain(SESSION_EXPIRED_MESSAGE)
    expect(wrapper.find('.issue-row').exists()).toBe(false)
  })
})
