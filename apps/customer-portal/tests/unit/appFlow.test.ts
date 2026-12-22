import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SESSION_EXPIRED_MESSAGE } from '@/api/errorMessages'
import { PortalApiError } from '@/api/errors'
import type { PortalApi, PortalApiMode, PortalProject, PortalReportDetail, PortalReportSummary } from '@/api/types'
import { createMockPortal } from '@/mock/mockPortal'
import { cleanupWrappers, mountPortal, settle, REMOTE_CONFIG } from './testUtils'

const FIXED_NOW = new Date('2026-12-21T06:00:00Z')

const PENDING_REPORT: PortalReportDetail = {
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

const CLOSED_REPORT: PortalReportDetail = {
  ...PENDING_REPORT,
  status: 'closed',
  acceptance_status: 'passed',
  accepted_by_name: '张三',
  accepted_at: FIXED_NOW.toISOString(),
  updated_at: FIXED_NOW.toISOString(),
}

const PROJECT: PortalProject = { code: 'demo-project', name: '示例项目' }
const SESSION = { project: PROJECT, expiresAt: '2027-01-01T00:00:00Z' }

function createStubApi(overrides: Partial<PortalApi> = {}): PortalApi {
  const mode: PortalApiMode = 'remote'
  return {
    mode,
    restoreSession: vi.fn(async () => SESSION),
    login: vi.fn(async () => SESSION),
    logout: vi.fn(async () => undefined),
    listReports: vi.fn(async (): Promise<PortalReportSummary[]> => []),
    getReport: vi.fn(async () => ({ ...PENDING_REPORT })),
    getReportScreenshot: vi.fn(async () => new Blob(['<svg/>'], { type: 'image/svg+xml' })),
    acceptReport: vi.fn(async () => ({ ...CLOSED_REPORT })),
    ...overrides,
  }
}

async function createLoggedInMockPortal(projectCode = 'demo-project', now?: () => Date): Promise<PortalApi> {
  const portal = createMockPortal({ latencyMs: 0, storage: null, ...(now ? { now } : {}) })
  await portal.login(projectCode, projectCode === 'demo-project' ? 'demo-portal-key' : 'demo-portal-key-b')
  return portal
}

type MountedWrapper = Awaited<ReturnType<typeof mountPortal>>['wrapper']

function buttonByText(wrapper: MountedWrapper, text: string) {
  const button = wrapper.findAll('button').find((item) => item.text().includes(text))
  if (!button) {
    throw new Error(`未找到按钮：${text}`)
  }
  return button
}

async function enterKey(wrapper: MountedWrapper, key: string): Promise<void> {
  await wrapper.find('#portal-access-key').setValue(key)
  await wrapper.find('.access-form').trigger('submit')
  await settle()
}

async function submitAcceptance(wrapper: MountedWrapper, acceptorName: string): Promise<void> {
  await wrapper.find('#acceptor-name').setValue(acceptorName)
  await wrapper.find('.dialog-body').trigger('submit')
  await settle()
}

beforeEach(() => {
  cleanupWrappers()
})

afterEach(() => {
  cleanupWrappers()
})

describe('门户访问入口', () => {
  it('门户首页仅提供手填项目代号，无演示项目回退或预填', async () => {
    const api = createMockPortal({ latencyMs: 0, storage: null })
    const { wrapper } = await mountPortal('/', api)

    expect(wrapper.find('#portal-project-code').exists()).toBe(true)
    expect((wrapper.get('#portal-project-code').element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).toContain('本地模拟模式')
    expect(wrapper.find('.demo-links').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('本地模拟入口')
    expect(wrapper.text()).not.toContain('示例项目')
    expect(wrapper.text()).not.toContain('demo-project')
    expect(wrapper.text()).not.toContain('yabo')
  })

  it('真实服务模式不显示模拟标识与演示入口', async () => {
    const api = createStubApi()
    const { wrapper } = await mountPortal('/', api, REMOTE_CONFIG)

    expect(wrapper.find('#portal-project-code').exists()).toBe(true)
    expect((wrapper.get('#portal-project-code').element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).not.toContain('本地模拟模式')
    expect(wrapper.find('.demo-links').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('示例项目')
  })

  it('按手填代号查找项目，登录后在顶部栏展示服务端确认的项目', async () => {
    const code = '2a6cb87d94834d9bb1bca498daef6337'
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'session required', { status: 401, code: 'session_required' })
      }),
      login: vi.fn(async () => ({ ...SESSION, project: { code, name: '联调项目' } })),
    })
    const { wrapper, router } = await mountPortal('/', api, REMOTE_CONFIG)
    const form = wrapper.get('.project-entry')
    const input = wrapper.get('#portal-project-code')

    await form.trigger('submit')
    expect(wrapper.get('[role="alert"]').text()).toContain('请输入项目代号')
    expect(api.restoreSession).not.toHaveBeenCalled()

    await input.setValue(` ${code} `)
    await form.trigger('submit')
    await settle()
    expect(router.currentRoute.value.params.projectCode).toBe(code)
    expect(api.restoreSession).toHaveBeenCalledWith(code)
    await enterKey(wrapper, 'project-access-key')
    expect(api.login).toHaveBeenCalledWith(code, 'project-access-key')
    expect(wrapper.get('.portal-sidebar .brand__sub').text()).toBe(`联调项目 · ${code}`)
  })

  it('密钥入口可返回更换项目，根页不预填也不回退演示项目', async () => {
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'session required', { status: 401, code: 'session_required' })
      }),
    })
    const { wrapper, router } = await mountPortal('/', api, REMOTE_CONFIG)

    await wrapper.get('#portal-project-code').setValue('yabo')
    await wrapper.get('.project-entry').trigger('submit')
    await settle()
    expect(router.currentRoute.value.params.projectCode).toBe('yabo')
    expect(wrapper.find('#portal-access-key').exists()).toBe(true)

    const changeProject = wrapper.findAll('a').find((link) => link.text().includes('更换项目'))
    expect(changeProject).toBeDefined()
    await changeProject!.trigger('click')
    await settle()
    expect(router.currentRoute.value.name).toBe('missing-link')
    expect((wrapper.get('#portal-project-code').element as HTMLInputElement).value).toBe('')
    expect(wrapper.find('.demo-links').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('示例项目')
  })

  it('首次进入无会话时展示密钥入口，校验通过后进入首页且不保存密钥', async () => {
    const api = createMockPortal({ latencyMs: 0, storage: null })
    const { wrapper } = await mountPortal('/p/demo-project', api)

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('登录已失效')
    expect(wrapper.text()).toContain('本地模拟密钥')
    expect(wrapper.text()).toContain('demo-portal-key')
    expect(wrapper.find('#portal-access-key').attributes('type')).toBe('password')

    await wrapper.find('.key-input__toggle').trigger('click')
    expect(wrapper.find('#portal-access-key').attributes('type')).toBe('text')

    await enterKey(wrapper, '   ')
    expect(wrapper.text()).toContain('请输入访问密钥')

    await enterKey(wrapper, 'wrong-key')
    expect(wrapper.text()).toContain('访问密钥无效或已失效，请重新输入。')
    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.length).toBe(0)

    await enterKey(wrapper, 'demo-portal-key')
    expect(wrapper.text()).toContain('项目门户')
    expect(wrapper.text()).toContain('示例项目 · demo-project')
    expect(wrapper.find('#portal-access-key').exists()).toBe(false)
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.length).toBe(0)
  })

  it('演示密钥“填入”按钮填充输入框', async () => {
    const api = createMockPortal({ latencyMs: 0, storage: null })
    const { wrapper } = await mountPortal('/p/demo-project', api)

    await buttonByText(wrapper, '填入').trigger('click')
    const input = wrapper.find('#portal-access-key').element as HTMLInputElement
    expect(input.value).toBe('demo-portal-key')
  })

  it('项目密钥隔离：A 项目密钥无法登录 B 项目', async () => {
    const api = createMockPortal({ latencyMs: 0, storage: null })
    const { wrapper } = await mountPortal('/p/demo-project-b', api)

    await enterKey(wrapper, 'demo-portal-key')
    expect(wrapper.text()).toContain('访问密钥无效或已失效，请重新输入。')
    expect(wrapper.find('#portal-access-key').exists()).toBe(true)

    await enterKey(wrapper, 'demo-portal-key-b')
    expect(wrapper.text()).toContain('示例项目 B · demo-project-b')
    expect(wrapper.text()).toContain('共 2 条记录')
  })

  it('已有有效会话时直接恢复进入首页，不再要求输入密钥', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper } = await mountPortal('/p/demo-project', api)

    expect(wrapper.find('#portal-access-key').exists()).toBe(false)
    expect(wrapper.text()).toContain('项目门户')
  })

  it('恢复会话发现会话过期时回到密钥输入并提示', async () => {
    const expired = new PortalApiError('unauthorized', 'expired', { status: 401, code: 'session_expired' })
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        throw expired
      }),
    })
    const { wrapper } = await mountPortal('/p/demo-project', api)

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(wrapper.text()).toContain(SESSION_EXPIRED_MESSAGE)
  })

  it('加载项目数据时返回未授权会退出当前会话并提示登录失效', async () => {
    const api = createStubApi({
      listReports: vi.fn(async () => {
        throw new PortalApiError('unauthorized', 'revoked', { status: 401, code: 'session_revoked' })
      }),
    })
    const { wrapper } = await mountPortal('/p/demo-project', api)

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(wrapper.text()).toContain(SESSION_EXPIRED_MESSAGE)
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.length).toBe(0)
  })

  it('恢复会话遇到网络错误时显示错误面板并可重试', async () => {
    let attempts = 0
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        attempts += 1
        if (attempts === 1) {
          throw new PortalApiError('network', 'offline')
        }
        return SESSION
      }),
    })
    const { wrapper } = await mountPortal('/p/demo-project', api)

    expect(wrapper.text()).toContain('无法加载项目')
    expect(wrapper.text()).toContain('无法连接 OS 系统，请检查网络后重试。')

    await buttonByText(wrapper, '重试').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('项目门户')
    expect(attempts).toBe(2)
  })

  it('恢复会话遇到未知项目时回到密钥入口并提示链接有误', async () => {
    const api = createStubApi({
      restoreSession: vi.fn(async () => {
        throw new PortalApiError('not_found', 'missing', { status: 404, code: 'project_not_found' })
      }),
    })
    const { wrapper } = await mountPortal('/p/demo-project', api)

    expect(wrapper.find('#portal-access-key').exists()).toBe(true)
    expect(wrapper.text()).toContain('项目不存在或专属链接有误。')
  })
})

describe('门户首页、列表与流程说明', () => {
  it('首页展示问题、需求、流程说明入口与待验收提醒', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper } = await mountPortal('/p/demo-project', api)

    expect(wrapper.text()).toContain('项目门户')
    expect(wrapper.text()).toContain('共 6 条记录')
    expect(wrapper.text()).toContain('2 条记录等待验收')
    const cards = wrapper.findAll('.entry-card')
    expect(cards).toHaveLength(4)
    expect(cards[0]?.text()).toContain('问题')
    expect(cards[0]?.text()).toContain('共 4 条记录')
    expect(cards[1]?.text()).toContain('需求')
    expect(cards[1]?.text()).toContain('共 2 条记录')
    expect(cards[2]?.text()).toContain('流程说明')
    expect(cards[3]?.text()).toContain('使用教程')
  })

  it('问题与需求列表按类型筛选并可切换导航', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper } = await mountPortal('/p/demo-project', api)

    await wrapper.find('.entry-card--bug').trigger('click')
    await settle()
    expect(wrapper.find('h1').text()).toBe('问题')
    expect(wrapper.find('.issue-placeholder').text()).toContain('选择一个问题查看详情')
    const issueRows = wrapper.findAll('.issue-row')
    expect(issueRows).toHaveLength(4)
    expect(wrapper.find('.page-heading__meta').text()).toBe('共 4 条')
    const openRow = issueRows.find((row) => row.text().includes('#101'))
    expect(openRow?.text()).toContain('注塑机温度曲线偶发丢失')
    expect(openRow?.text()).toContain('打开')
    const pendingRow = issueRows.find((row) => row.text().includes('#103'))
    expect(pendingRow?.text()).toContain('扫码上料后工单状态未刷新')
    expect(pendingRow?.text()).toContain('已解决')
    expect(pendingRow?.text()).not.toContain('上报人')
    const detailLink = wrapper
      .findAll('.issue-row')
      .find((link) => link.text().includes('扫码上料后工单状态未刷新'))
    expect(detailLink?.element.tagName).toBe('A')
    expect(detailLink?.attributes('href')).toBe('/p/demo-project/reports/103')
    expect(wrapper.text()).not.toContain('希望支持按班次汇总不良品数量')

    const requestsLink = wrapper.findAll('.portal-nav__link').find((link) => link.text() === '需求')
    expect(requestsLink).toBeDefined()
    await requestsLink!.trigger('click')
    await settle()
    expect(wrapper.find('h1').text()).toBe('需求')
    expect(wrapper.findAll('.report-table__row')).toHaveLength(2)
    expect(wrapper.text()).toContain('希望支持按班次汇总不良品数量')
    expect(wrapper.text()).not.toContain('注塑机温度曲线偶发丢失')

    const flowLink = wrapper.findAll('.portal-nav__link').find((link) => link.text() === '流程说明')
    expect(flowLink).toBeDefined()
    await flowLink!.trigger('click')
    await settle()
    expect(wrapper.find('h1').text()).toBe('流程说明')
    expect(wrapper.text()).toContain('验收关单')
    expect(wrapper.text()).toContain('自动关单')
    expect(wrapper.text()).toContain('员工继续在 OS 系统管理任务')
  })

  it('空列表展示空状态', async () => {
    const api = createStubApi({ listReports: vi.fn(async () => []) })
    const { wrapper } = await mountPortal('/p/demo-project/issues', api)
    expect(wrapper.text()).toContain('暂无问题')
    expect(wrapper.text()).toContain('当前项目还没有已提交的问题。')
  })

  it('管理后台侧边栏展示项目标识、导航和退出，移动端可开合', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper, router } = await mountPortal('/p/demo-project', api)

    expect(wrapper.find('.portal-sidebar').exists()).toBe(true)
    expect(wrapper.find('.portal-project .brand__sub').text()).toBe('示例项目 · demo-project')
    expect(wrapper.findAll('.portal-nav__link').map((link) => link.text())).toEqual(['首页', '问题', '需求', '使用教程', '流程说明'])
    expect(wrapper.find('button[aria-label="退出当前项目访问"]').exists()).toBe(true)
    const issuesItem = wrapper.findAll('.portal-nav__link').find((link) => link.text() === '问题')
    expect(issuesItem?.attributes('tabindex')).toBe('0')
    await issuesItem!.trigger('keydown', { key: 'Enter' })
    await settle()
    expect(router.currentRoute.value.name).toBe('portal-issues')

    const menuButton = wrapper.get('.portal-topbar__menu')
    expect(menuButton.attributes('aria-expanded')).toBe('false')
    await menuButton.trigger('click')
    expect(wrapper.get('.portal-sidebar').classes()).toContain('is-open')
    expect(menuButton.attributes('aria-expanded')).toBe('true')

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()
    expect(wrapper.get('.portal-sidebar').classes()).not.toContain('is-open')

    await menuButton.trigger('click')
    expect(wrapper.find('.portal-sidebar-backdrop').exists()).toBe(true)
    await wrapper.get('.portal-sidebar-backdrop').trigger('click')
    expect(wrapper.get('.portal-sidebar').classes()).not.toContain('is-open')
  })

  it('问题列表按处理状态 Tabs 筛选并展示可靠数量，需求列表无 Tabs', async () => {
    const reports: PortalReportSummary[] = [
      { ...PENDING_REPORT, id: 1, title: '待处理问题', status: 'todo', acceptance_status: 'not_ready', assignee_name: null },
      { ...PENDING_REPORT, id: 2, title: '处理中问题', status: 'in_progress', acceptance_status: 'not_ready' },
      { ...PENDING_REPORT, id: 3, title: '待验收问题', status: 'pending_acceptance', acceptance_status: 'failed' },
      { ...PENDING_REPORT, id: 4, title: '已关闭问题', status: 'closed', acceptance_status: 'passed' },
      { ...PENDING_REPORT, id: 5, report_type: 'request', title: '一个需求', status: 'todo', acceptance_status: 'not_ready' },
    ]
    const listReports = vi.fn(async () => reports.map((report) => ({ ...report })))
    const api = createStubApi({ listReports })
    const { wrapper, router } = await mountPortal('/p/demo-project/issues', api)

    expect(wrapper.get('.portal-main').classes()).toContain('portal-main--wide')
    expect(wrapper.find('.status-tabs').exists()).toBe(true)
    expect(wrapper.findAll('.status-tabs .el-tabs__item').map((tab) => tab.text().replace(/\s+/g, ''))).toEqual([
      '全部4',
      '打开1', '重新打开0',
      '进行中1',
      '已解决1',
      '已关闭1',
    ])
    expect(wrapper.findAll('.issue-row')).toHaveLength(4)

    const pendingTab = wrapper.findAll('.status-tabs .el-tabs__item').find((tab) => tab.text().startsWith('已解决'))
    expect(pendingTab).toBeDefined()
    await pendingTab!.trigger('click')
    await settle()
    expect(router.currentRoute.value.query.status).toBe('pending_acceptance')
    expect(wrapper.findAll('.issue-row')).toHaveLength(1)
    expect(wrapper.find('.issue-row').text()).toContain('待验收问题')
    expect(wrapper.find('.issue-row').text()).toContain('已解决')

    const allTab = wrapper.findAll('.status-tabs .el-tabs__item').find((tab) => tab.text().startsWith('全部'))
    await allTab!.trigger('click')
    await settle()
    expect(router.currentRoute.value.query.status).toBeUndefined()
    expect(wrapper.findAll('.issue-row')).toHaveLength(4)
    expect(listReports).toHaveBeenCalledTimes(1)

    const requests = await mountPortal('/p/demo-project/requests', api)
    expect(requests.wrapper.get('.portal-main').classes()).not.toContain('portal-main--wide')
    expect(requests.wrapper.find('.status-tabs').exists()).toBe(false)
    expect(requests.wrapper.findAll('.report-table__row')).toHaveLength(1)
    expect(requests.wrapper.find('.report-table__row').text()).toContain('一个需求')
  })

  it('问题筛选进入明细后返回保留 Tab，筛选无结果时展示空态', async () => {
    const reports: PortalReportSummary[] = [
      {
        id: 3,
        report_type: 'bug',
        title: '待验收问题',
        reporter_name: '陈工',
        status: 'pending_acceptance',
        acceptance_status: 'pending',
        assignee_name: '李工',
        created_at: '2026-12-17T11:00:00Z',
        updated_at: '2026-12-21T03:15:00Z',
      },
      {
        id: 4,
        report_type: 'bug',
        title: '已关闭问题',
        reporter_name: '周工',
        status: 'closed',
        acceptance_status: 'passed',
        assignee_name: '王工',
        created_at: '2026-12-14T03:00:00Z',
        updated_at: '2026-12-16T07:45:00Z',
      },
    ]
    const api = createStubApi({
      listReports: vi.fn(async () => reports.map((report) => ({ ...report }))),
      getReport: vi.fn(async () => ({ ...PENDING_REPORT, id: 3, title: '待验收问题' })),
    })
    const { wrapper, router } = await mountPortal('/p/demo-project/issues?status=pending_acceptance', api)

    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('已解决')
    expect(wrapper.findAll('.issue-row')).toHaveLength(1)
    const titleLink = wrapper.get('.issue-row')
    expect(titleLink.attributes('href')).toBe('/p/demo-project/reports/3?status=pending_acceptance')
    await titleLink.trigger('click')
    await settle()
    expect(router.currentRoute.value.name).toBe('portal-report-detail')
    expect(router.currentRoute.value.query.status).toBe('pending_acceptance')
    expect(wrapper.get('.back-link').attributes('href')).toBe('/p/demo-project/issues?status=pending_acceptance')
    await wrapper.get('.back-link').trigger('click')
    await settle()
    expect(router.currentRoute.value.name).toBe('portal-issues')
    expect(router.currentRoute.value.query.status).toBe('pending_acceptance')
    expect(wrapper.findAll('.issue-row')).toHaveLength(1)
    expect(wrapper.find('.el-tabs__item.is-active').text()).toContain('已解决')

    const progressTab = wrapper.findAll('.status-tabs .el-tabs__item').find((tab) => tab.text().startsWith('进行中'))
    await progressTab!.trigger('click')
    await settle()
    expect(router.currentRoute.value.query.status).toBe('in_progress')
    expect(wrapper.findAll('.issue-row')).toHaveLength(0)
    expect(wrapper.text()).toContain('暂无进行中问题')
    expect(wrapper.text()).toContain('当前项目没有进行中的问题。')
  })

  it('列表加载失败展示错误并可重试', async () => {
    const listReports = vi
      .fn<() => Promise<PortalReportSummary[]>>()
      .mockRejectedValueOnce(new PortalApiError('network', 'offline'))
      .mockResolvedValueOnce([
        {
          id: 7,
          report_type: 'bug',
          title: '恢复后的记录',
          reporter_name: '陈工',
          status: 'todo',
          acceptance_status: 'not_ready',
          assignee_name: null,
          created_at: '2026-12-18T09:20:00Z',
          updated_at: '2026-12-18T09:20:00Z',
        },
      ])
    const api = createStubApi({ listReports })
    const { wrapper } = await mountPortal('/p/demo-project/issues', api)

    expect(wrapper.text()).toContain('无法连接 OS 系统，请检查网络后重试。')
    await buttonByText(wrapper, '重试').trigger('click')
    await settle()
    expect(wrapper.text()).toContain('恢复后的记录')
    expect(wrapper.findAll('.issue-row')).toHaveLength(1)
  })
})

describe('记录详情与验收', () => {
  it('详情展示进度、修复人、处理结果与验收状态，填写姓名验收后按服务端状态关闭', async () => {
    const api = await createLoggedInMockPortal('demo-project', () => FIXED_NOW)
    const { wrapper, router } = await mountPortal('/p/demo-project/reports/103', api)

    expect(wrapper.find('h1').text()).toBe('扫码上料后工单状态未刷新')
    const headerBadges = wrapper.find('.detail-header__badges').text()
    expect(headerBadges).toContain('问题')
    expect(headerBadges).toContain('已解决')
    expect(wrapper.find('.timeline__step--current').text()).toContain('已解决')
    expect(wrapper.text()).toContain('李工')
    expect(wrapper.text()).toContain('已修复工单状态刷新逻辑，并补充断网重连后的补偿刷新。')
    expect(wrapper.text()).toContain('扫码上料成功后，工单看板仍停留在“待上料”状态')
    expect(wrapper.text()).toContain('验收通过后将自动关闭记录')

    await buttonByText(wrapper, '验收并关闭').trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    expect(wrapper.find('[role="dialog"]').text()).toContain('验收通过')

    await submitAcceptance(wrapper, '   ')
    expect(wrapper.find('#acceptance-dialog-error').text()).toContain('请填写验收人姓名')

    await submitAcceptance(wrapper, '张'.repeat(121))
    expect(wrapper.find('#acceptance-dialog-error').text()).toContain('验收人姓名不能超过 120 个字符')

    await submitAcceptance(wrapper, '  张三  ')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('验收通过，记录已关闭')
    expect(wrapper.text()).toContain('验收人：张三')
    expect(wrapper.find('.detail-header__badges').text()).toContain('已关闭')
    expect(wrapper.find('.detail-header__badges').text()).toContain('验收通过')
    expect(wrapper.find('.acceptance-result').text()).toContain('2026年12月21日 14:00')
    expect(wrapper.find('.inline-notice--success').text()).toContain('验收结果已提交，状态已更新')

    await router.push('/p/demo-project/issues')
    await settle()
    const rows = wrapper.findAll('.issue-row')
    const acceptedRow = rows.find((row) => row.text().includes('扫码上料后工单状态未刷新'))
    expect(acceptedRow).toBeDefined()
    expect(acceptedRow!.text()).toContain('已关闭')
  })

  it('点击验收通过后可按 Escape 关闭弹窗', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    await buttonByText(wrapper, '验收并关闭').trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('验收后界面以服务端返回状态为准', async () => {
    const api = createStubApi({
      acceptReport: vi.fn(async () => ({
        ...PENDING_REPORT,
        status: 'in_progress' as const,
        acceptance_status: 'not_ready' as const,
        accepted_by_name: null,
        accepted_at: null,
      })),
    })
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    await buttonByText(wrapper, '验收并关闭').trigger('click')
    await submitAcceptance(wrapper, '张三')

    expect(api.acceptReport).toHaveBeenCalledWith('demo-project', 103, '张三')
    expect(wrapper.find('.inline-notice--success').text()).toContain('验收结果已提交，当前状态：进行中')
    expect(wrapper.find('.detail-header__badges').text()).toContain('进行中')
    expect(wrapper.text()).not.toContain('验收通过，记录已关闭')
    expect(wrapper.find('.timeline__step--current').text()).toContain('进行中')
  })

  it('验收冲突时关闭弹窗、提示并刷新为服务端最新状态', async () => {
    const getReport = vi
      .fn<() => Promise<PortalReportDetail>>()
      .mockResolvedValueOnce({ ...PENDING_REPORT })
      .mockResolvedValueOnce({ ...CLOSED_REPORT })
    const api = createStubApi({
      getReport,
      acceptReport: vi.fn(async () => {
        throw new PortalApiError('conflict', 'not pending', { status: 409, code: 'acceptance_not_available' })
      }),
    })
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    await buttonByText(wrapper, '验收并关闭').trigger('click')
    await submitAcceptance(wrapper, '张三')

    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.find('.inline-notice--warning').text()).toContain('待验收状态')
    expect(getReport).toHaveBeenCalledTimes(2)
    expect(wrapper.find('.detail-header__badges').text()).toContain('已关闭')
    expect(wrapper.text()).toContain('验收人：张三')
  })

  it('验收请求失败时保留弹窗与姓名并显示错误', async () => {
    const api = createStubApi({
      acceptReport: vi.fn(async () => {
        throw new PortalApiError('validation', 'bad name', { status: 422, code: 'invalid_acceptor_name' })
      }),
    })
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    await buttonByText(wrapper, '验收并关闭').trigger('click')
    await submitAcceptance(wrapper, '张三')

    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    expect(wrapper.find('#acceptance-dialog-error').text()).toContain('验收人姓名不符合要求')
    const input = wrapper.find('#acceptor-name').element as HTMLInputElement
    expect(input.value).toBe('张三')
  })

  it('刷新状态展示服务端最新结果', async () => {
    const getReport = vi
      .fn<() => Promise<PortalReportDetail>>()
      .mockResolvedValueOnce({ ...PENDING_REPORT })
      .mockResolvedValueOnce({ ...CLOSED_REPORT })
    const api = createStubApi({ getReport })
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    expect(wrapper.find('.detail-header__badges').text()).toContain('已解决')
    await buttonByText(wrapper, '刷新状态').trigger('click')
    await settle()
    expect(wrapper.find('.detail-header__badges').text()).toContain('已关闭')
    expect(wrapper.text()).toContain('验收人：张三')
    expect(getReport).toHaveBeenCalledTimes(2)
  })

  it('刷新失败保留现有详情并显示错误提示', async () => {
    const getReport = vi
      .fn<() => Promise<PortalReportDetail>>()
      .mockResolvedValueOnce({ ...PENDING_REPORT })
      .mockRejectedValueOnce(new PortalApiError('network', 'offline'))
    const api = createStubApi({ getReport })
    const { wrapper } = await mountPortal('/p/demo-project/reports/103', api)

    await buttonByText(wrapper, '刷新状态').trigger('click')
    await settle()
    expect(wrapper.find('.inline-notice--danger').text()).toContain('无法连接 OS 系统')
    expect(wrapper.find('h1').text()).toBe('扫码上料后工单状态未刷新')
  })

  it('无效编号与不存在记录展示未找到状态', async () => {
    const api = await createLoggedInMockPortal()
    const { wrapper, router } = await mountPortal('/p/demo-project/reports/abc', api)

    expect(wrapper.text()).toContain('未找到该记录')
    await router.push('/p/demo-project/reports/999')
    await settle()
    expect(wrapper.text()).toContain('未找到该记录')
    expect(wrapper.text()).toContain('记录可能已被移除，或链接中的编号有误。')
  })
})
