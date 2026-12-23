import { TUTORIAL_MEDIA_TYPES, type PortalTutorial, type PortalTutorialPage, type PortalTutorialSummary, type PortalTutorialSeries, type PortalTutorialSeriesSummary } from './types'
import type {
  AcceptanceStatus,
  PortalProject,
  PortalAttachment,
  PortalReportDetail,
  PortalReportSummary,
  ReportStatus,
  ReportType,
} from './types'

export class ResponseFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ResponseFormatError'
  }
}

const REPORT_TYPES: readonly ReportType[] = ['bug', 'request']
const REPORT_STATUSES: readonly ReportStatus[] = ['todo', 'reopened', 'in_progress', 'pending_acceptance', 'closed']
const ACCEPTANCE_STATUSES: readonly AcceptanceStatus[] = ['not_ready', 'pending', 'passed', 'failed']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function expectRecord(value: unknown, field: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new ResponseFormatError(`${field} 应为对象`)
  }
  return value
}

function expectString(source: Record<string, unknown>, field: string): string {
  const value = source[field]
  if (typeof value !== 'string') {
    throw new ResponseFormatError(`${field} 应为字符串`)
  }
  return value
}

function expectNonEmptyString(source: Record<string, unknown>, field: string): string {
  const value = expectString(source, field)
  if (!value.trim()) {
    throw new ResponseFormatError(`${field} 不应为空`)
  }
  return value
}

function expectNullableString(source: Record<string, unknown>, field: string): string | null {
  const value = source[field]
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value !== 'string') {
    throw new ResponseFormatError(`${field} 应为字符串或 null`)
  }
  return value
}

function expectEnum<T extends string>(
  source: Record<string, unknown>,
  field: string,
  allowed: readonly T[],
): T {
  const value = source[field]
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new ResponseFormatError(`${field} 取值不在约定范围内`)
  }
  return value as T
}

function expectIsoDate(source: Record<string, unknown>, field: string): string {
  const value = expectNonEmptyString(source, field)
  if (Number.isNaN(Date.parse(value))) {
    throw new ResponseFormatError(`${field} 应为可取解析的时间`)
  }
  return value
}

function expectNullableIsoDate(source: Record<string, unknown>, field: string): string | null {
  if (source[field] === null || source[field] === undefined) {
    return null
  }
  return expectIsoDate(source, field)
}

function expectPositiveInteger(source: Record<string, unknown>, field: string): number {
  const value = source[field]
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new ResponseFormatError(`${field} 应为正整数`)
  }
  return value
}

function parseProject(project: unknown): PortalProject {
  const record = expectRecord(project, 'project')
  return {
    code: expectNonEmptyString(record, 'code'),
    name: expectNonEmptyString(record, 'name'),
  }
}

export function parseProjectEnvelope(payload: unknown): PortalProject {
  const envelope = expectRecord(payload, '响应')
  return parseProject(envelope.project)
}

export function parseSessionEnvelope(payload: unknown): { project: PortalProject; expiresAt: string | null } {
  const envelope = expectRecord(payload, '响应')
  const project = parseProject(envelope.project)
  if (envelope.session === undefined || envelope.session === null) {
    return { project, expiresAt: null }
  }
  const session = expectRecord(envelope.session, 'session')
  return { project, expiresAt: expectNullableIsoDate(session, 'expires_at') }
}

export function parseReportSummary(value: unknown): PortalReportSummary {
  const report = expectRecord(value, 'report')
  return {
    id: expectPositiveInteger(report, 'id'),
    report_type: expectEnum(report, 'report_type', REPORT_TYPES),
    title: expectNonEmptyString(report, 'title'),
    reporter_name: expectNonEmptyString(report, 'reporter_name'),
    status: expectEnum(report, 'status', REPORT_STATUSES),
    acceptance_status: expectEnum(report, 'acceptance_status', ACCEPTANCE_STATUSES),
    assignee_name: expectNullableString(report, 'assignee_name'),
    created_at: expectIsoDate(report, 'created_at'),
    updated_at: expectIsoDate(report, 'updated_at'),
  }
}

export function parseReportListEnvelope(payload: unknown): PortalReportSummary[] {
  const envelope = expectRecord(payload, '响应')
  if (!Array.isArray(envelope.reports)) {
    throw new ResponseFormatError('reports 应为数组')
  }
  return envelope.reports.map(parseReportSummary)
}

function parseAttachment(value: unknown): PortalAttachment {
  const item = expectRecord(value, 'attachment')
  const size = expectPositiveInteger(item, 'size')
  if (size > 50 * 1024 * 1024) throw new ResponseFormatError('附件超出大小限制')
  return { id: expectPositiveInteger(item, 'id'), name: expectNonEmptyString(item, 'name'), size, media_type: expectNullableString(item, 'media_type') }
}

export function parseReportDetail(value: unknown): PortalReportDetail {
  const report = expectRecord(value, 'report')
  if (report.attachments !== undefined && (!Array.isArray(report.attachments) || report.attachments.length > 5)) throw new ResponseFormatError('附件列表格式无效')
  return {
    ...parseReportSummary(report),
    ...(typeof report.can_reopen === 'boolean' ? { can_reopen: report.can_reopen } : {}),
    ...(report.reopened_reason !== undefined ? { reopened_reason: expectNullableString(report, 'reopened_reason') } : {}),
    ...(report.reopened_at !== undefined ? { reopened_at: expectNullableIsoDate(report, 'reopened_at') } : {}),
    ...(Array.isArray(report.attachments) ? { attachments: report.attachments.map(parseAttachment) } : {}),
    description: expectString(report, 'description'),
    resolution: expectNullableString(report, 'resolution'),
    accepted_by_name: expectNullableString(report, 'accepted_by_name'),
    accepted_at: expectNullableIsoDate(report, 'accepted_at'),
  }
}

export function parseReportEnvelope(payload: unknown): PortalReportDetail {
  const envelope = expectRecord(payload, '响应')
  if (envelope.report === undefined) {
    throw new ResponseFormatError('缺少 report 字段')
  }
  return parseReportDetail(envelope.report)
}


function parseSeriesSummary(value: unknown): PortalTutorialSeriesSummary {
  const item = expectRecord(value, 'tutorial summary')
  return {
    id: expectPositiveInteger(item, 'id'),
    title: expectNonEmptyString(item, 'title'),
    summary: expectString(item, 'summary'),
    public: item.public === true,
  }
}

function parseTutorialSummary(value: unknown): PortalTutorialSummary {
  const item = expectRecord(value, 'tutorial')
  const series = item.series == null ? null : expectRecord(item.series, 'parent series')
  return {
    ...parseSeriesSummary(item),
    series: series && { id: expectPositiveInteger(series, 'id'), title: expectNonEmptyString(series, 'title') },
  }
}

function parseChapters(envelope: Record<string, unknown>) {
  if (!Array.isArray(envelope.tutorials) || typeof envelope.has_more !== 'boolean') {
    throw new ResponseFormatError('Invalid tutorial page')
  }
  return { tutorials: envelope.tutorials.map(parseTutorialSummary), has_more: envelope.has_more }
}

export function parseTutorialPage(value: unknown): PortalTutorialPage {
  const envelope = expectRecord(value, 'tutorial page')
  if (envelope.series !== undefined && !Array.isArray(envelope.series)) {
    throw new ResponseFormatError('Invalid tutorial series list')
  }
  return { ...parseChapters(envelope), series: envelope.series?.map(parseSeriesSummary) ?? [] }
}

export function parseTutorialSeries(value: unknown): PortalTutorialSeries {
  const envelope = expectRecord(value, 'tutorial series')
  return { ...parseChapters(envelope), series: parseSeriesSummary(envelope.series) }
}

export function parseTutorialEnvelope(value: unknown): PortalTutorial {
  const item = expectRecord(expectRecord(value, 'tutorial envelope').tutorial, 'tutorial')
  if (!Array.isArray(item.steps)) throw new ResponseFormatError('Invalid tutorial steps')
  return {
    ...parseTutorialSummary(item),
    steps: item.steps.map(raw => {
      const step = expectRecord(raw, 'tutorial step')
      if (step.images !== undefined && !Array.isArray(step.images)) {
        throw new ResponseFormatError('Invalid tutorial images')
      }
      return {
        id: expectPositiveInteger(step, 'id'),
        title: expectNonEmptyString(step, 'title'),
        body: expectString(step, 'body'),
        media_name: expectNullableString(step, 'media_name'),
        images: step.images?.map(value => {
          const image = expectRecord(value, 'tutorial image')
          return { id: expectPositiveInteger(image, 'id'), name: expectNonEmptyString(image, 'name') }
        }) ?? [],
        media_type: step.media_type === null ? null : expectEnum(step, 'media_type', TUTORIAL_MEDIA_TYPES),
      }
    }),
  }
}
