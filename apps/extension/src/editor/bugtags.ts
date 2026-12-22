import { projectTarget, projectTokenKey, readProjectToken, type ProjectSettings } from '../chrome/project-settings';
import { openSettings } from '../chrome/open-settings';
import { installAssignees } from './assignees';
import { installPriority } from './priority';
import { installVoice } from './voice-controls';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { ReportHttpError, serverOrigin, submitReport, type ScreenshotRetry, type AttachmentLimits } from './bugtags-api';
interface ReportMedia {
  files(): readonly File[];
  ready(): boolean;
  reset(): void;
  subscribe(listener: () => void): void;
  setBusy(value: boolean): void;
  setLimits(value: AttachmentLimits | undefined): void;
}
export function installBugtags(capture: () => Promise<{ png: Uint8Array; width: number; height: number }>, closeEditor: () => Promise<void>, options: { media?: ReportMedia; reportType?: 'bug' | 'request' } = {}): void {
  const retry: ScreenshotRetry = {};
  const form = document.getElementById('bugtags') as HTMLFormElement;
  const status = document.getElementById('bugtagsStatus')!;
  const description = form.elements.namedItem('description') as HTMLTextAreaElement;
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const settingsLink = document.getElementById('openBugtagsSettings')!;
  const priority = installPriority(form);
  const fileInput = form.elements.namedItem('attachments') as HTMLInputElement;
  const attachmentStatus = document.getElementById('attachmentStatus')!;
  const media = options.media;
  const voice = installVoice(form);
  let initialized = false;
  let settingsVersion = 0;
  let settings: ProjectSettings | undefined, originalProject: ProjectSettings | undefined;
  let projectChanged = false, token = '', reportType = 'bug', busy = false;
  let fileLimits: AttachmentLimits | undefined;
  const selectedFiles = () => [...(media?.files() ?? []), ...voice.files(), ...Array.from(fileInput.files ?? [])];
  const refreshFiles = () => {
    fileInput.disabled = busy || !fileLimits || (!!media && !media.ready());
    button.disabled = !initialized || projectChanged || busy || !voice.ready() || (!!media && !media.ready());
    const files = selectedFiles();
    voice.setCapacity(files.length < (fileLimits?.max_files ?? 0));
    attachmentStatus.textContent = files.length ? `${files.length} 个文件 · ${Math.round(files.reduce((total, file) => total + file.size, 0) / 1024)} KB` : fileLimits ? `最多 ${fileLimits.max_files} 个，每个 ${Math.floor(fileLimits.max_bytes / 1024 / 1024)} MB` : '服务暂未确认附件支持';
  };
  const assignees = installAssignees(form, supported => priority.capability(supported), limits => { fileLimits = limits; voice.setLimits(limits); media?.setLimits(limits); refreshFiles(); });
  media?.subscribe(refreshFiles);
  voice.subscribe(refreshFiles);
  fileInput.addEventListener("change", refreshFiles);
  const loadSettings = async () => {
    const version = ++settingsVersion;
    // Invalidate old candidates immediately, before asynchronous storage reads.
    settings = undefined; token = '';
    fileInput.value = "";
    media?.reset();
    voice.reset();
    priority.reset();
    assignees.reset();
    const { bugtagsSettings } = await chrome.storage.local.get('bugtagsSettings');
    const current = bugtagsSettings as ProjectSettings | undefined;
    const currentToken = await readProjectToken(current);
    if (version !== settingsVersion) return;
    if (originalProject && (originalProject.profileId || current?.profileId) &&
      (!current || projectTarget(originalProject) !== projectTarget(current))) {
      projectChanged = true;
    }
    originalProject ??= current;
    if (projectChanged) {
      status.textContent = '项目已切换，请从插件重新打开上报';
      refreshFiles();
      return;
    }
    settings = current;
    token = currentToken;
    assignees.reset(settings, token);
    assignees.load();
  };
  button.disabled = true;
  void Promise.all([loadSettings(), chrome.storage.session.get('bugtagsReportType')]).then(([, session]) => {
    reportType = options.reportType ?? (session.bugtagsReportType === 'request' ? 'request' : 'bug');
    initialized = true;
    refreshFiles();
  }).catch(() => { status.textContent = '读取设置失败，请重新打开编辑器'; });
  chrome.storage.onChanged.addListener((changes) => {
    const profileId = (settings ?? originalProject)?.profileId;
    if (changes.bugtagsSettings || (!profileId && changes.bugtagsToken) ||
      (profileId && changes[projectTokenKey(profileId)])) void loadSettings().catch(() => { status.textContent = '读取设置失败，请重新打开编辑器'; });
  });
  settingsLink.addEventListener('click', event => { event.preventDefault(); void openSettings(message => { status.textContent = message; }); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (busy || projectChanged) return;
    if (!voice.ready()) { status.textContent = '请先停止录音'; return; }
    if (media && !media.ready()) { status.textContent = '请先完成录屏'; return; }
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
    const files = selectedFiles();
    if (media && files.length && !fileLimits) {
      status.textContent = '服务尚未确认附件支持，请刷新经办人后重试'; return;
    }
    if (files.length && (!fileLimits || files.length > fileLimits.max_files || files.some(file => file.size === 0 || file.size > fileLimits!.max_bytes))) {
      status.textContent = '附件数量或大小超出限制，请重新选择'; return;
    }
    const version = settingsVersion;
    busy = true;
    media?.setBusy(true);
    voice.setBusy(true);
    button.disabled = true;
    button.textContent = '正在上报…';
    form.setAttribute('aria-busy', 'true');
    description.disabled = true;
    assignees.setBusy(true);
    priority.setBusy(true);
    refreshFiles();
    status.textContent = '正在上传截图及附件并上报…';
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
        const id = await submitReport(submittedSettings, submittedToken, reportType, text, image.png, image.width, image.height, scopedFetch, retry, assigneeId, submittedPriority, files);
        if (version !== settingsVersion) throw new Error('项目或授权已改变，请确认原项目的提交结果');
        status.textContent = `已提交 #${id}`;
        submitted = true;
        media?.reset();
        voice.reset();
        description.value = '';
        fileInput.value = "";
        try { await closeEditor(); }
        catch { status.textContent = `已提交 #${id}，请手动关闭窗口`; }
      } catch (error) {
        if (version === settingsVersion && error instanceof ReportHttpError && ['invalid_assignee', 'invalid_assignee_id'].includes(error.code ?? '')) assignees.rejectSelection();
        status.textContent = error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '上报失败，请检查服务器连接与授权后重试';
      }
      finally { if (!submitted) { busy = false; media?.setBusy(false); voice.setBusy(false); button.disabled = false; button.textContent = '上报'; description.disabled = false; assignees.setBusy(false); priority.setBusy(false); refreshFiles(); form.removeAttribute('aria-busy'); } }
    })();
  });
}
