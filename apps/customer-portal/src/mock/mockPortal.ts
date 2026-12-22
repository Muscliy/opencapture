import { PortalApiError } from '@/api/errors'
import {
  ACCEPTOR_NAME_MAX_LENGTH,
  type PortalApi,
  type PortalDemoProject,
  type PortalProject,
  type PortalReportDetail,
  type PortalReportSummary,
  type PortalSessionResult,
} from '@/api/types'

export const MOCK_STORAGE_KEY = 'bugtags.mock.portal.v1'
export const MOCK_SESSIONS_STORAGE_KEY = 'bugtags.mock.sessions.v1'
export const MOCK_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000

export const MOCK_DEMO_PROJECTS: readonly PortalDemoProject[] = [
  {
    projectCode: 'demo-project',
    projectName: '示例项目',
    accessKey: 'demo-portal-key',
  },
  {
    projectCode: 'demo-project-b',
    projectName: '示例项目 B',
    accessKey: 'demo-portal-key-b',
  },
]

interface MockProjectEntry {
  project: PortalProject
  reports: PortalReportDetail[]
}

export type MockStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface MockPortalOptions {
  latencyMs?: number
  storage?: MockStorage | null
  now?: () => Date
  sessionTtlMs?: number
}

function createSeedState(): MockProjectEntry[] {
  return [
    {
      project: { code: 'demo-project', name: '示例项目' },
      reports: [
        {
          id: 101,
          report_type: 'bug',
          title: '注塑机温度曲线偶发丢失',
          reporter_name: '陈工',
          status: 'todo',
          acceptance_status: 'not_ready',
          assignee_name: null,
          created_at: '2026-12-18T09:20:00Z',
          updated_at: '2026-12-18T09:20:00Z',
          description:
            '夜班生产时，注塑机温度曲线页面偶尔只显示前 10 分钟数据，刷新后仍未恢复。\n复现设备：3 号注塑机。',
          resolution: null,
          accepted_by_name: null,
          accepted_at: null,
        },
        {
          id: 102,
          report_type: 'bug',
          title: '模具保养记录导出缺少操作员列',
          reporter_name: '林工',
          status: 'in_progress',
          acceptance_status: 'not_ready',
          assignee_name: '王工',
          created_at: '2026-12-19T02:10:00Z',
          updated_at: '2026-12-20T06:30:00Z',
          description:
            '导出的模具保养记录 Excel 中没有操作员列，人工补录工作量较大。\n希望导出文件包含保养人、保养时间和备注。',
          resolution: null,
          accepted_by_name: null,
          accepted_at: null,
        },
        {
          id: 103,
          report_type: 'bug',
          title: '扫码上料后工单状态未刷新',
          reporter_name: '陈工',
          status: 'pending_acceptance',
          acceptance_status: 'pending',
          assignee_name: '李工',
          created_at: '2026-12-17T11:00:00Z',
          updated_at: '2026-12-21T03:15:00Z',
          description:
            '车间扫码上料成功后，工单看板仍停留在“待上料”状态，需要手动刷新页面。\n网络波动后重新连接时更容易出现。',
          resolution: '已修复工单状态刷新逻辑，并补充断网重连后的补偿刷新。',
          accepted_by_name: null,
          accepted_at: null,
        },
        {
          id: 104,
          report_type: 'request',
          title: '希望支持按班次汇总不良品数量',
          reporter_name: '林工',
          status: 'pending_acceptance',
          acceptance_status: 'pending',
          assignee_name: '赵工',
          created_at: '2026-12-15T08:00:00Z',
          updated_at: '2026-12-20T09:40:00Z',
          description:
            '质量管理例会上需要按白班、夜班分别查看不良品数量与主要缺陷类型。\n希望报表页可以直接筛选并导出。',
          resolution: '已新增班次维度汇总视图，并在报表页提供导出。',
          accepted_by_name: null,
          accepted_at: null,
        },
        {
          id: 105,
          report_type: 'bug',
          title: '登录页提示文案错别字',
          reporter_name: '周工',
          status: 'closed',
          acceptance_status: 'passed',
          assignee_name: '王工',
          created_at: '2026-12-14T03:00:00Z',
          updated_at: '2026-12-16T07:45:00Z',
          description: '登录页密码错误提示中的“请重新输入”写成了“请重新输入入”。',
          resolution: '已更正文案并检查同页面其他提示文字。',
          accepted_by_name: '陈工',
          accepted_at: '2026-12-16T07:45:00Z',
        },
        {
          id: 106,
          report_type: 'request',
          title: '增加移动端消息提醒',
          reporter_name: '周工',
          status: 'todo',
          acceptance_status: 'failed',
          assignee_name: '李工',
          created_at: '2026-12-12T05:00:00Z',
          updated_at: '2026-12-18T08:20:00Z',
          description: '希望在手机浏览器中也能收到工单变更提醒，避免错过异常处理。',
          resolution: '首版仅支持站内提醒，未达到验收要求，已重新排期处理。',
          accepted_by_name: null,
          accepted_at: null,
        },
      ],
    },
    {
      project: { code: 'demo-project-b', name: '示例项目 B' },
      reports: [
        {
          id: 201,
          report_type: 'bug',
          title: '设备点检表保存后图片模糊',
          reporter_name: '吴工',
          status: 'in_progress',
          acceptance_status: 'not_ready',
          assignee_name: '钱工',
          created_at: '2026-12-19T07:30:00Z',
          updated_at: '2026-12-20T02:10:00Z',
          description: '设备点检表上传的现场照片在保存后被压缩，细节无法辨认。',
          resolution: null,
          accepted_by_name: null,
          accepted_at: null,
        },
        {
          id: 202,
          report_type: 'request',
          title: '点检异常时自动通知班组长',
          reporter_name: '吴工',
          status: 'pending_acceptance',
          acceptance_status: 'pending',
          assignee_name: '孙工',
          created_at: '2026-12-18T01:00:00Z',
          updated_at: '2026-12-21T01:20:00Z',
          description: '点检发现异常项时，希望系统自动通知对应班组长。',
          resolution: '已支持在点检异常提交后自动通知班组长。',
          accepted_by_name: null,
          accepted_at: null,
        },
      ],
    },
  ]
}

function isStoredEntry(value: unknown): value is MockProjectEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  if (typeof entry.project !== 'object' || entry.project === null) return false
  const project = entry.project as Record<string, unknown>
  if (typeof project.code !== 'string' || typeof project.name !== 'string') return false
  if (!Array.isArray(entry.reports)) return false
  return entry.reports.every(
    (report) => typeof report === 'object' && report !== null && typeof (report as Record<string, unknown>).id === 'number',
  )
}

function loadState(storage: MockStorage | null): MockProjectEntry[] {
  if (!storage) return createSeedState()
  try {
    const raw = storage.getItem(MOCK_STORAGE_KEY)
    if (!raw) return createSeedState()
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length > 0 && parsed.every(isStoredEntry)) {
      return parsed
    }
  } catch {
    // 读取或解析模拟数据失败时回退到初始种子数据。
  }
  return createSeedState()
}

function getDefaultStorage(): MockStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export interface MockSessionRecord {
  sessionId: string
  projectCode: string
  expiresAt: string
  revoked: boolean
}

type MockSessionState = Record<string, MockSessionRecord>

const PROJECT_ACCESS_KEYS: Readonly<Record<string, string>> = Object.fromEntries(
  MOCK_DEMO_PROJECTS.map((item) => [item.projectCode, item.accessKey]),
)

function isSessionRecord(value: unknown): value is MockSessionRecord {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.sessionId === 'string' &&
    typeof record.projectCode === 'string' &&
    typeof record.expiresAt === 'string' &&
    typeof record.revoked === 'boolean'
  )
}

function loadSessions(storage: MockStorage | null): MockSessionState {
  if (!storage) return {}
  try {
    const raw = storage.getItem(MOCK_SESSIONS_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const result: MockSessionState = {}
    for (const [projectCode, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (isSessionRecord(value)) {
        result[projectCode] = value
      }
    }
    return result
  } catch {
    return {}
  }
}

function createMockSessionId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `mock-${crypto.randomUUID()}`
    }
  } catch {
    // 回退到时间与随机数组合的不透明标识。
  }
  return `mock-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function toSummary(report: PortalReportDetail): PortalReportSummary {
  return {
    id: report.id,
    report_type: report.report_type,
    title: report.title,
    reporter_name: report.reporter_name,
    status: report.status,
    acceptance_status: report.acceptance_status,
    assignee_name: report.assignee_name,
    created_at: report.created_at,
    updated_at: report.updated_at,
  }
}

function cloneReport(report: PortalReportDetail): PortalReportDetail {
  return { ...report }
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function truncateText(text: string, maxLength: number): string {
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text
}

function buildMockScreenshotSvg(report: PortalReportDetail, project: PortalProject): string {
  const typeLabel = report.report_type === 'bug' ? '问题' : '需求'
  const title = escapeXml(truncateText(report.title, 26))
  const descriptionLines = report.description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2)
    .map((line) => escapeXml(truncateText(line, 25)))
  const descriptionSvg = descriptionLines
    .map(
      (line, index) =>
        `<text x="72" y="${318 + index * 32}" font-size="17" fill="#475569">${line}</text>`,
    )
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <rect width="960" height="540" fill="#eef2f7"/>
  <rect x="24" y="24" width="912" height="492" rx="18" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
  <path d="M24 72V42a18 18 0 0 1 18-18h876a18 18 0 0 1 18 18v30Z" fill="#f1f5f9"/>
  <circle cx="58" cy="49" r="6" fill="#fca5a5"/>
  <circle cx="78" cy="49" r="6" fill="#fcd34d"/>
  <circle cx="98" cy="49" r="6" fill="#86efac"/>
  <rect x="620" y="36" width="300" height="26" rx="13" fill="#fef3c7" stroke="#fcd34d"/>
  <text x="770" y="54" font-size="14" font-weight="700" fill="#b45309" text-anchor="middle">本地模拟截图 · 未连接 OS 系统</text>
  <text x="72" y="142" font-size="30" font-weight="700" fill="#0f172a">${title}</text>
  <text x="72" y="176" font-size="16" fill="#64748b">${escapeXml(project.name)} · ${typeLabel} #${report.id} · 上报人 ${escapeXml(report.reporter_name)}</text>
  <line x1="72" y1="202" x2="888" y2="202" stroke="#e2e8f0" stroke-width="2"/>
  <rect x="72" y="232" width="74" height="28" rx="14" fill="#eff6ff" stroke="#bfdbfe"/>
  <text x="109" y="251" font-size="14" font-weight="700" fill="#2563eb" text-anchor="middle">${typeLabel}</text>
  ${descriptionSvg}
  <rect x="600" y="232" width="288" height="216" rx="14" fill="#f8fafc" stroke="#e2e8f0" stroke-width="2"/>
  <text x="624" y="268" font-size="15" font-weight="700" fill="#64748b">示意内容</text>
  <rect x="624" y="292" width="112" height="128" rx="8" fill="#dbeafe"/>
  <rect x="752" y="336" width="112" height="84" rx="8" fill="#dcfce7"/>
  <path d="M624 392L686 356L748 374L812 326L864 346" fill="none" stroke="#2563eb" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="686" cy="356" r="6" fill="#2563eb"/>
  <circle cx="748" cy="374" r="6" fill="#2563eb"/>
  <circle cx="812" cy="326" r="6" fill="#2563eb"/>
  <text x="72" y="488" font-size="14" fill="#94a3b8">此图像由本地模拟模式生成，不代表真实上报截图。</text>
</svg>`
}

export function createMockPortal(options: MockPortalOptions = {}): PortalApi {
  const latencyMs = options.latencyMs ?? 180
  const storage = options.storage === undefined ? getDefaultStorage() : options.storage
  const now = options.now ?? (() => new Date())
  const sessionTtlMs = options.sessionTtlMs ?? MOCK_SESSION_TTL_MS
  const state = loadState(storage)
  let memorySessions: MockSessionState = loadSessions(storage)
  let storageWriteFailed = false

  function persist(): void {
    if (!storage) return
    try {
      storage.setItem(MOCK_STORAGE_KEY, JSON.stringify(state))
    } catch {
      // 存储不可用时仅保留当前页面内存状态。
    }
  }

  function delay(): Promise<void> {
    if (latencyMs <= 0) return Promise.resolve()
    return new Promise((resolve) => {
      setTimeout(resolve, latencyMs)
    })
  }

  function readSessions(): MockSessionState {
    return storage && !storageWriteFailed ? loadSessions(storage) : memorySessions
  }

  function writeSessions(next: MockSessionState): void {
    memorySessions = next
    if (!storage) return
    try {
      storage.setItem(MOCK_SESSIONS_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // 存储不可用时仅保留当前页面内存中的模拟会话。
      storageWriteFailed = true
    }
  }

  function removeSession(projectCode: string, sessions: MockSessionState): MockSessionState {
    if (!Object.prototype.hasOwnProperty.call(sessions, projectCode)) return sessions
    const next: MockSessionState = { ...sessions }
    delete next[projectCode]
    return next
  }

  function findProject(projectCode: string): MockProjectEntry | undefined {
    return state.find((candidate) => candidate.project.code === projectCode)
  }

  function resolveSession(projectCode: string): { entry: MockProjectEntry; record: MockSessionRecord } {
    const sessions = readSessions()
    const record = sessions[projectCode]
    if (!record) {
      throw new PortalApiError('unauthorized', 'Mock project session is required', {
        status: 401,
        code: 'session_required',
      })
    }
    if (record.revoked) {
      writeSessions(removeSession(projectCode, sessions))
      throw new PortalApiError('unauthorized', 'Mock project session was revoked', {
        status: 401,
        code: 'session_revoked',
      })
    }
    const expiresAt = Date.parse(record.expiresAt)
    if (!Number.isFinite(expiresAt) || expiresAt <= now().getTime()) {
      writeSessions(removeSession(projectCode, sessions))
      throw new PortalApiError('unauthorized', 'Mock project session expired', {
        status: 401,
        code: 'session_expired',
      })
    }
    if (record.projectCode !== projectCode) {
      writeSessions(removeSession(projectCode, sessions))
      throw new PortalApiError('unauthorized', 'Mock project session is bound to another project', {
        status: 401,
        code: 'session_invalid',
      })
    }
    const entry = findProject(projectCode)
    if (!entry) {
      writeSessions(removeSession(projectCode, sessions))
      throw new PortalApiError('unauthorized', 'Mock project is unavailable', {
        status: 401,
        code: 'session_invalid',
      })
    }
    return { entry, record }
  }

  function loginProject(projectCode: string, accessKey: string): MockProjectEntry {
    const entry = findProject(projectCode)
    if (!entry) {
      throw new PortalApiError('not_found', `Mock project not found: ${projectCode}`, {
        status: 404,
        code: 'project_not_found',
      })
    }
    const expectedKey = PROJECT_ACCESS_KEYS[projectCode]
    if (!expectedKey || expectedKey !== accessKey) {
      throw new PortalApiError('unauthorized', 'Mock project key is invalid', {
        status: 401,
        code: 'invalid_project_key',
      })
    }
    return entry
  }

  return {
    mode: 'mock',
    demoProjects: MOCK_DEMO_PROJECTS,
    async login(projectCode: string, accessKey: string): Promise<PortalSessionResult> {
      await delay()
      const entry = loginProject(projectCode, accessKey)
      const expiresAt = new Date(now().getTime() + sessionTtlMs).toISOString()
      const sessions = readSessions()
      writeSessions({
        ...sessions,
        [projectCode]: {
          sessionId: createMockSessionId(),
          projectCode,
          expiresAt,
          revoked: false,
        },
      })
      return { project: { ...entry.project }, expiresAt }
    },
    async restoreSession(projectCode: string): Promise<PortalSessionResult> {
      await delay()
      const { entry, record } = resolveSession(projectCode)
      return { project: { ...entry.project }, expiresAt: record.expiresAt }
    },
    async logout(projectCode: string): Promise<void> {
      await delay()
      const sessions = readSessions()
      if (Object.prototype.hasOwnProperty.call(sessions, projectCode)) {
        writeSessions(removeSession(projectCode, sessions))
      }
    },
    async listReports(projectCode: string): Promise<PortalReportSummary[]> {
      await delay()
      const entry = resolveSession(projectCode).entry
      return [...entry.reports]
        .sort((left, right) => Date.parse(right.updated_at) - Date.parse(left.updated_at))
        .map(toSummary)
    },
    async getReport(projectCode: string, reportId: number): Promise<PortalReportDetail> {
      await delay()
      const entry = resolveSession(projectCode).entry
      const report = entry.reports.find((candidate) => candidate.id === reportId)
      if (!report) {
        throw new PortalApiError('not_found', `Mock report not found: ${reportId}`, {
          status: 404,
          code: 'report_not_found',
        })
      }
      return cloneReport(report)
    },
    async getReportScreenshot(projectCode: string, reportId: number): Promise<Blob> {
      await delay()
      const entry = resolveSession(projectCode).entry
      const report = entry.reports.find((candidate) => candidate.id === reportId)
      if (!report) {
        throw new PortalApiError('not_found', `Mock report not found: ${reportId}`, {
          status: 404,
          code: 'report_not_found',
        })
      }
      return new Blob([buildMockScreenshotSvg(report, entry.project)], { type: 'image/svg+xml' })
    },
    async reopenReport(projectCode, reportId, rawReason) {
      await delay()
      const entry = resolveSession(projectCode).entry
      const report = entry.reports.find(candidate => candidate.id === reportId)
      if (!report) throw new PortalApiError('not_found', 'Mock report not found', { status: 404 })
      const reason = rawReason.trim()
      if (!reason || reason.length > 1000) {
        throw new PortalApiError('validation', 'Invalid reopen reason', { status: 422, code: 'invalid_reason' })
      }
      if (report.status !== 'pending_acceptance' && report.status !== 'closed') {
        throw new PortalApiError('conflict', 'Report is not resolved or closed', { status: 409, code: 'reopen_not_available' })
      }
      const timestamp = now().toISOString()
      const updated: PortalReportDetail = {
        ...report, status: 'reopened', acceptance_status: 'not_ready',
        accepted_at: null, accepted_by_name: null, resolution: null,
        can_reopen: false, reopened_reason: reason, reopened_at: timestamp, updated_at: timestamp,
      }
      entry.reports = entry.reports.map(candidate => candidate.id === reportId ? updated : candidate)
      persist()
      return cloneReport(updated)
    },
    async acceptReport(
      projectCode: string,
      reportId: number,
      acceptorName: string,
    ): Promise<PortalReportDetail> {
      await delay()
      const entry = resolveSession(projectCode).entry
      const report = entry.reports.find((candidate) => candidate.id === reportId)
      if (!report) {
        throw new PortalApiError('not_found', `Mock report not found: ${reportId}`, {
          status: 404,
          code: 'report_not_found',
        })
      }
      const name = acceptorName.trim()
      if (!name || name.length > ACCEPTOR_NAME_MAX_LENGTH || name.includes('\0')) {
        throw new PortalApiError('validation', 'Invalid acceptor name', {
          status: 422,
          code: 'invalid_acceptor_name',
        })
      }
      if (report.status !== 'pending_acceptance' || report.acceptance_status !== 'pending') {
        throw new PortalApiError('conflict', 'Report is not pending acceptance', {
          status: 409,
          code: 'acceptance_not_available',
        })
      }
      const timestamp = now().toISOString()
      const updated: PortalReportDetail = {
        ...report,
        status: 'closed',
        acceptance_status: 'passed',
        accepted_by_name: name,
        accepted_at: timestamp,
        updated_at: timestamp,
      }
      entry.reports = entry.reports.map((candidate) => (candidate.id === report.id ? updated : candidate))
      persist()
      return cloneReport(updated)
    },
  }
}
