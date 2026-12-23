export type PortalApiMode = 'mock' | 'remote'

export type ReportType = 'bug' | 'request'

export type ReportStatus = 'todo' | 'reopened' | 'in_progress' | 'pending_acceptance' | 'closed'

export type AcceptanceStatus = 'not_ready' | 'pending' | 'passed' | 'failed'

export interface PortalProject {
  code: string
  name: string
}

export interface PortalSessionResult {
  project: PortalProject
  expiresAt: string | null
}

export interface PortalReportSummary {
  id: number
  report_type: ReportType
  title: string
  reporter_name: string
  status: ReportStatus
  acceptance_status: AcceptanceStatus
  assignee_name: string | null
  created_at: string
  updated_at: string
}

export interface PortalAttachment { id: number; name: string; size: number; media_type: string | null }

export interface PortalReportDetail extends PortalReportSummary {
  attachments?: PortalAttachment[]
  description: string
  resolution: string | null
  accepted_by_name: string | null
  accepted_at: string | null
  can_reopen?: boolean
  reopened_reason?: string | null
  reopened_at?: string | null
}

export interface PortalTutorialSeriesSummary {
  id: number
  title: string
  summary: string
  public: boolean
}

export interface PortalTutorialSummary extends PortalTutorialSeriesSummary {
  series: Pick<PortalTutorialSeriesSummary, 'id' | 'title'> | null
}

export const TUTORIAL_MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'] as const

export interface PortalTutorialStep {
  id: number
  title: string
  body: string
  media_name: string | null
  media_type: typeof TUTORIAL_MEDIA_TYPES[number] | null
  images: { id: number; name: string }[]
}

export interface PortalTutorial extends PortalTutorialSummary {
  steps: PortalTutorialStep[]
}

export interface PortalTutorialChapters {
  tutorials: PortalTutorialSummary[]
  has_more: boolean
}

export interface PortalTutorialPage extends PortalTutorialChapters {
  series: PortalTutorialSeriesSummary[]
}

export interface PortalTutorialSeries extends PortalTutorialChapters {
  series: PortalTutorialSeriesSummary
}

export interface PortalDemoProject {
  projectCode: string
  projectName: string
  accessKey: string
}

export interface PortalApi {
  readonly mode: PortalApiMode
  /** 仅本地模拟模式提供，用于提示演示入口；真实接口不包含此字段。 */
  readonly demoProjects?: readonly PortalDemoProject[]
  /** 首次使用项目共用密钥登录，由服务端建立项目绑定的会话（真实模式优先 HttpOnly Cookie）。 */
  login(projectCode: string, accessKey: string): Promise<PortalSessionResult>
  /** 使用当前设备已有会话恢复本项目登录；没有有效会话时返回未授权错误。 */
  restoreSession(projectCode: string): Promise<PortalSessionResult>
  /** 注销当前项目的登录会话。 */
  logout(projectCode: string): Promise<void>
  listReports(projectCode: string): Promise<PortalReportSummary[]>
  getReport(projectCode: string, reportId: number): Promise<PortalReportDetail>
  getReportAttachment?(projectCode: string, reportId: number, attachmentId: number): Promise<Blob>
  listTutorials?(projectCode: string, query: string, page: number): Promise<PortalTutorialPage>
  getTutorialSeries?(projectCode: string, id: number, page: number): Promise<PortalTutorialSeries>
  getTutorial?(projectCode: string, id: number): Promise<PortalTutorial>
  getTutorialMedia?(projectCode: string, tutorialId: number, stepId: number, imageId?: number): Promise<Blob>
  getReportScreenshot(projectCode: string, reportId: number): Promise<Blob>
  reopenReport?(projectCode: string, reportId: number, reason: string): Promise<PortalReportDetail>
  acceptReport(projectCode: string, reportId: number, acceptorName: string): Promise<PortalReportDetail>
}

export const ACCEPTOR_NAME_MAX_LENGTH = 120

export const REOPEN_REASON_MAX_LENGTH = 1000
