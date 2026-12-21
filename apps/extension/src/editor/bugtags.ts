import { openSettings } from '../chrome/open-settings';
import { installAssignees } from './assignees';
import { installPriority } from './priority';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ReportHttpError, serverOrigin, submitReport, type ScreenshotRetry, type ReportSettings } from './bugtags-api';
export function installBugtags(capture: () => Promise<{ png: Uint8Array; width: number; height: number }>, closeEditor: () => Promise<void>): void {
  const retry: ScreenshotRetry = {};
  const form = document.getElementById('bugtags') as HTMLFormElement;
  const status = document.getElementById('bugtagsStatus')!;
  const description = form.elements.namedItem('description') as HTMLTextAreaElement;
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const settingsLink = document.getElementById('openBugtagsSettings')!;
  const priority = installPriority(form);
  const assignees = installAssignees(form, supported => priority.capability(supported));
  let settingsVersion = 0;
  let settings: ReportSettings | undefined, token = '', reportType = 'bug', busy = false;
  const loadSettings = async () => {
    const version = ++settingsVersion;
    // Invalidate old candidates immediately, before asynchronous storage reads.
    settings = undefined; token = '';
    priority.reset();
    assignees.reset();
    const [local, session] = await Promise.all([chrome.storage.local.get('bugtagsSettings'), chrome.storage.session.get('bugtagsToken')]);
    if (version !== settingsVersion) return;
    settings = local.bugtagsSettings;
    token = session.bugtagsToken || '';
    assignees.reset(settings, token);
    assignees.load();
  };
  button.disabled = true;
  void Promise.all([loadSettings(), chrome.storage.session.get('bugtagsReportType')]).then(([, session]) => {
    reportType = session.bugtagsReportType === 'request' ? 'request' : 'bug';
    button.disabled = false;
  }).catch(() => { status.textContent = '读取设置失败，请重新打开编辑器'; });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.bugtagsSettings || changes.bugtagsToken) void loadSettings().catch(() => { status.textContent = '读取设置失败，请重新打开编辑器'; });
  });
  settingsLink.addEventListener('click', event => { event.preventDefault(); void openSettings(message => { status.textContent = message; }); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    const text = description.value.trim();
    if (!text) { status.textContent = '请填写描述'; description.focus(); return; }
    if (!settings?.server || !settings.projectCode || !settings.reporterName || !token) {
      status.textContent = '请先完成设置与授权'; settingsLink.hidden = false; return;
    }
    let origin: string;
    try { origin = serverOrigin(settings.server); }
    catch { status.textContent = '服务器地址无效，请检查设置'; settingsLink.hidden = false; return; }
    const submittedSettings = { ...settings }, submittedToken = token;
    let assigneeId: number | undefined;
    let submittedPriority;
    try { assigneeId = assignees.value(); submittedPriority = priority.value(); }
    catch (error) { status.textContent = (error as Error).message; return; }
    const version = settingsVersion;
    busy = true;
    button.disabled = true;
    button.textContent = '正在上报…';
    form.setAttribute('aria-busy', 'true');
    description.disabled = true;
    assignees.setBusy(true);
    priority.setBusy(true);
    status.textContent = '正在上传截图并上报…';
    const permission = chrome.permissions.request({ origins: [`${origin}/*`] });
    void (async () => {
      let submitted = false;
      try {
        if (!await permission) throw new Error('需要允许连接上报服务');
        const image = await capture();
        const scopedFetch: typeof fetch = (input, init) => {
          if (version !== settingsVersion) return Promise.reject(new Error('项目或授权已改变，请检查后重新上报'));
          return fetch(input, init);
        };
        const id = await submitReport(submittedSettings, submittedToken, reportType, text, image.png, image.width, image.height, scopedFetch, retry, assigneeId, submittedPriority);
        if (version !== settingsVersion) throw new Error('项目或授权已改变，请确认原项目的提交结果');
        status.textContent = `已提交 #${id}`;
        submitted = true;
        description.value = '';
        try { await closeEditor(); }
        catch { status.textContent = `已提交 #${id}，请手动关闭窗口`; }
      } catch (error) {
        if (version === settingsVersion && error instanceof ReportHttpError && ['invalid_assignee', 'invalid_assignee_id'].includes(error.code ?? '')) assignees.rejectSelection();
        status.textContent = error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '上报失败，请检查服务器连接与授权后重试';
      }
      finally { if (!submitted) { busy = false; button.disabled = false; button.textContent = '上报'; description.disabled = false; assignees.setBusy(false); priority.setBusy(false); form.removeAttribute('aria-busy'); } }
    })();
  });
}
