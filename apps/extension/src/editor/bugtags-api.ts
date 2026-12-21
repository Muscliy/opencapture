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
export interface ScreenshotRetry { identity?: string; png?: Uint8Array; reference?: string }
export const REPORT_PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'] as const;
export type ReportPriority = typeof REPORT_PRIORITIES[number];
export function isReportPriority(value: unknown): value is ReportPriority {
  return typeof value === 'string' && REPORT_PRIORITIES.some(priority => priority === value);
}
export class ReportHttpError extends Error {
  constructor(public readonly status: number, public readonly code: string | undefined) {
    const messages: Record<string,string> = {invalid_assignee:'经办人已不可用，请重新选择',invalid_assignee_id:'经办人格式无效，请重新选择',invalid_priority:'优先级无效，请重新选择',screenshot_already_submitted:'该截图已提交其他报文，请保留原选择重试或重新截图',invalid_report:'服务不接受此上报内容，请检查优先级支持情况'};
    super(messages[code ?? ''] ?? `上报失败（HTTP ${status}），请检查配置后重试`);
  }
}
async function checkResponse(response: Response): Promise<void> {
  if (response.ok) return;
  const payload: unknown = await response.json().catch(() => null);
  const code = payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string' ? payload.error : undefined;
  throw new ReportHttpError(response.status, code);
}
export interface Assignee { id: number; name: string }
export interface AssigneeList { assignees: Assignee[]; default_assignee_id: number | null; capabilities?: { report_priority?: unknown } }
export async function loadAssignees(settings: ReportSettings, token: string, request: typeof fetch = fetch): Promise<AssigneeList> {
  const url = `${serverOrigin(settings.server)}/customer_bugtags/v1/projects/${encodeURIComponent(settings.projectCode)}/assignees`;
  const response = await request(url, { headers: { Authorization: `Bearer ${token}` }, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(30000) });
  await checkResponse(response);
  const list = await response.json();
  if (!Array.isArray(list.assignees) || !list.assignees.every((person: Assignee) => person && Number.isSafeInteger(person.id) && person.id > 0 && typeof person.name === 'string' && person.name.trim()) || new Set(list.assignees.map((person: Assignee) => person.id)).size !== list.assignees.length || !(list.default_assignee_id === null || list.assignees.some((person: Assignee) => person.id === list.default_assignee_id))) throw new Error('经办人响应格式错误');
  return list as AssigneeList;
}
export async function submitReport(settings: ReportSettings, token: string, type: string, description: string, png: Uint8Array, width: number, height: number, request: typeof fetch = fetch, retry: ScreenshotRetry = {}, assigneeId?: number, priority?: ReportPriority): Promise<number> {
  const origin = serverOrigin(settings.server);
  if (!settings.projectCode.trim() || !settings.reporterName.trim() || !token.trim() || !description.trim()) throw new Error("请填写配置与描述");
  if (Array.from(settings.reporterName.trim()).length > 256 || Array.from(description.trim()).length > 5000) throw new Error("项目、姓名或描述超出长度限制");
  if (!["bug", "request"].includes(type)) throw new Error("请选择问题或需求");
  if (assigneeId !== undefined && (!Number.isSafeInteger(assigneeId) || assigneeId < 1)) throw new Error('请重新选择有效经办人');
  if (priority !== undefined && !isReportPriority(priority)) throw new Error('请重新选择有效优先级');
  if (png.length > 8 * 1024 * 1024 || width > 8192 || height > 8192 || width * height > 20000000 || width < 1 || height < 1) throw new Error("截图超出上报限制，请先裁剪");
  const base = `${origin}/customer_bugtags/v1/projects/${encodeURIComponent(settings.projectCode)}`;
  const headers = { Authorization: `Bearer ${token}` };
  const send = async (url: string, body: BodyInit, contentType: string) => {
    const response = await request(url, { method: "POST", headers: { ...headers, "Content-Type": contentType }, body, credentials: "omit", redirect: "error", signal: AbortSignal.timeout(30000) });
    await checkResponse(response);
    return response.json();
  };
  const identity = JSON.stringify([origin, settings.projectCode, token]);
  if (retry.identity !== identity || !retry.png || retry.png.length !== png.length || !png.every((byte, index) => byte === retry.png![index])) {
    delete retry.reference;
    retry.identity = identity;
    retry.png = new Uint8Array(png);
  }
  if (!retry.reference) {
    const screenshot = await send(`${base}/screenshots`, new Blob([new Uint8Array(png)], { type: "image/png" }), "image/png");
    if (!/^[a-f0-9]{32}$/.test(screenshot.screenshot_ref)) throw new Error("截图响应格式错误");
    retry.reference = screenshot.screenshot_ref;
  }
  const report = await send(`${base}/reports`, JSON.stringify({ reporter_name: settings.reporterName.trim(), report_type: type, description: description.trim(), screenshot_ref: retry.reference, ...(assigneeId === undefined ? {} : { assignee_id: assigneeId }), ...(priority === undefined ? {} : { priority }) }), "application/json");
  if (!Number.isSafeInteger(report.id) || report.id < 1) throw new Error("报告响应格式错误");
  if (priority !== undefined && (!isReportPriority(report.priority) || report.accepted_priority !== priority)) throw new Error('优先级回执不一致，请保留原选择重试');
  delete retry.reference;
  return report.id;
}
