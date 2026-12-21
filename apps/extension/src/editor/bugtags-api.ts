// SPDX-License-Identifier: AGPL-3.0-or-later
export interface ReportSettings {
  server: string;
  projectCode: string;
  reporterName: string;
}
export function serverOrigin(value: string): string {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error("请填写服务地址，不含路径或凭据");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) throw new Error("服务地址须使用 HTTPS");
  return url.origin;
}
export interface ScreenshotRetry {
  identity?: string; png?: Uint8Array; reference?: string;
  attachments?: { file: File; reference: string; uploaded: boolean }[];
}
export interface AttachmentLimits { max_files: number; max_bytes: number }
export const MAX_ATTACHMENT_FILES = 5;
export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;
export function attachmentLimits(value: unknown): AttachmentLimits | undefined {
  if (!value || typeof value !== 'object' || !('max_files' in value) || !('max_bytes' in value)) return;
  const { max_files, max_bytes } = value;
  if (typeof max_files === 'number' && Number.isSafeInteger(max_files) && max_files > 0 && typeof max_bytes === 'number' && Number.isSafeInteger(max_bytes) && max_bytes > 0) {
    return { max_files: Math.min(max_files, MAX_ATTACHMENT_FILES), max_bytes: Math.min(max_bytes, MAX_ATTACHMENT_BYTES) };
  }
}
export const REPORT_PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'] as const;
export type ReportPriority = typeof REPORT_PRIORITIES[number];
export function isReportPriority(value: unknown): value is ReportPriority {
  return typeof value === 'string' && REPORT_PRIORITIES.some(priority => priority === value);
}
export class ReportHttpError extends Error {
  constructor(public readonly status: number, public readonly code: string | undefined, retryAfter?: string | null) {
    const messages: Record<string,string> = {invalid_assignee:'经办人已不可用，请重新选择',invalid_assignee_id:'经办人格式无效，请重新选择',invalid_priority:'优先级无效，请重新选择',screenshot_already_submitted:'该截图已提交其他报文，请保留原选择重试或重新截图',invalid_report:'服务不接受此上报内容，请检查优先级支持情况',invalid_attachment:'附件名称无效',too_many_attachments:'附件数量超出限制',invalid_attachment_refs:'附件未上传或已失效，请重新上报',attachment_too_large:'附件大小超出限制',attachment_conflict:'附件冲突，请重新选择',screenshot_unavailable:'截图会话已失效或正在提交，请稍后重试'};
    super(status === 429 ? `上报过于频繁${retryAfter && /^\d+$/.test(retryAfter) ? `，请等待 ${retryAfter} 秒` : '，请稍后重试'}` : messages[code ?? ''] ?? `上报失败（HTTP ${status}），请检查配置后重试`);
  }
}
async function checkResponse(response: Response): Promise<void> {
  if (response.ok) return;
  const payload: unknown = await response.json().catch(() => null);
  const code = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string' ? payload.error : undefined;
  const seconds = payload && typeof payload === "object" && "retry_after" in payload && typeof payload.retry_after === "number" && Number.isSafeInteger(payload.retry_after) && payload.retry_after > 0
    ? String(payload.retry_after) : response.headers.get("Retry-After");
  throw new ReportHttpError(response.status, code, seconds);
}
export interface Assignee { id: number; name: string }
export interface AssigneeList { assignees: Assignee[]; default_assignee_id: number | null; capabilities?: { report_priority?: unknown; report_attachments?: unknown } }
export async function loadAssignees(settings: ReportSettings, token: string, request: typeof fetch = fetch): Promise<AssigneeList> {
  const url = `${serverOrigin(settings.server)}/customer_bugtags/v1/projects/${encodeURIComponent(settings.projectCode)}/assignees`;
  const response = await request(url, { headers: { Authorization: `Bearer ${token}` }, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(30000) });
  await checkResponse(response);
  const list = await response.json();
  if (!Array.isArray(list.assignees) || !list.assignees.every((person: Assignee) => person && Number.isSafeInteger(person.id) && person.id > 0 && typeof person.name === 'string' && person.name.trim()) || new Set(list.assignees.map((person: Assignee) => person.id)).size !== list.assignees.length || !(list.default_assignee_id === null || list.assignees.some((person: Assignee) => person.id === list.default_assignee_id))) throw new Error('经办人响应格式错误');
  return list as AssigneeList;
}
export async function submitReport(settings: ReportSettings, token: string, type: string, description: string, png: Uint8Array, width: number, height: number, request: typeof fetch = fetch, retry: ScreenshotRetry = {}, assigneeId?: number, priority?: ReportPriority, files: readonly File[] = []): Promise<number> {
  const origin = serverOrigin(settings.server);
  if (!settings.projectCode.trim() || !settings.reporterName.trim() || !token.trim() || !description.trim()) throw new Error("请填写配置与描述");
  if (Array.from(settings.reporterName.trim()).length > 256 || Array.from(description.trim()).length > 5000) throw new Error("项目、姓名或描述超出长度限制");
  if (!["bug", "request"].includes(type)) throw new Error("请选择问题或需求");
  if (assigneeId !== undefined && (!Number.isSafeInteger(assigneeId) || assigneeId < 1)) throw new Error('请重新选择有效经办人');
  if (priority !== undefined && !isReportPriority(priority)) throw new Error('请重新选择有效优先级');
  if (png.length > 8 * 1024 * 1024 || width > 8192 || height > 8192 || width * height > 20000000 || width < 1 || height < 1) throw new Error("截图超出上报限制，请先裁剪");
  if (files.length > MAX_ATTACHMENT_FILES || files.some(file => !file.size || file.size > MAX_ATTACHMENT_BYTES || new TextEncoder().encode(file.name).length > 255)) throw new Error('每次最多上传 5 个附件，单个不超过 50 MB，文件不能为空');
  const base = `${origin}/customer_bugtags/v1/projects/${encodeURIComponent(settings.projectCode)}`;
  const headers = { Authorization: `Bearer ${token}` };
  const send = async (url: string, body: BodyInit, contentType: string, extraHeaders: Record<string, string> = {}) => {
    const response = await request(url, { method: "POST", headers: { ...headers, "Content-Type": contentType, ...extraHeaders }, body, credentials: "omit", redirect: "error", signal: AbortSignal.timeout(contentType === "application/octet-stream" ? 120000 : 30000) });
    await checkResponse(response);
    return response.json();
  };
  const identity = JSON.stringify([origin, settings.projectCode, token]);
  if (retry.identity !== identity || !retry.png || retry.png.length !== png.length || !png.every((byte, index) => byte === retry.png![index])) {
    delete retry.reference;
    delete retry.attachments;
    retry.identity = identity;
    retry.png = new Uint8Array(png);
  }
  if (retry.attachments && (files.length !== retry.attachments.length || files.some((file, index) => file !== retry.attachments![index]!.file))) {
    delete retry.reference;
    delete retry.attachments;
  }
  retry.attachments ??= files.map(file => ({ file, reference: crypto.randomUUID().replaceAll('-', ''), uploaded: false }));
  if (!retry.reference) {
    const screenshot = await send(`${base}/screenshots`, new Blob([new Uint8Array(png)], { type: "image/png" }), "image/png");
    if (!/^[a-f0-9]{32}$/.test(screenshot.screenshot_ref)) throw new Error("截图响应格式错误");
    retry.reference = screenshot.screenshot_ref;
  }
  for (const attachment of retry.attachments) {
    if (attachment.uploaded) continue;
    const query = new URLSearchParams({ attachment_ref: attachment.reference });
    const receipt = await send(`${base}/screenshots/${retry.reference}/attachments?${query}`, attachment.file, 'application/octet-stream', { 'X-Bugtags-Filename': encodeURIComponent(attachment.file.name) });
    if (receipt.attachment_ref !== attachment.reference) throw new Error('附件上传回执不一致，请重试');
    attachment.uploaded = true;
  }
  const report = await send(`${base}/reports`, JSON.stringify({ reporter_name: settings.reporterName.trim(), report_type: type, description: description.trim(), screenshot_ref: retry.reference, ...(assigneeId === undefined ? {} : { assignee_id: assigneeId }), ...(priority === undefined ? {} : { priority }), ...(files.length ? { attachment_refs: retry.attachments.map(attachment => attachment.reference) } : {}) }), "application/json");
  if (!Number.isSafeInteger(report.id) || report.id < 1) throw new Error("报告响应格式错误");
  if (priority !== undefined && (!isReportPriority(report.priority) || report.accepted_priority !== priority)) throw new Error('优先级回执不一致，请保留原选择重试');
  delete retry.reference;
  delete retry.attachments;
  return report.id;
}
