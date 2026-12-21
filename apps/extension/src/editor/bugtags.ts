import { openSettings } from '../chrome/open-settings';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { serverOrigin, submitReport, type ScreenshotRetry, type ReportSettings } from './bugtags-api';
export function installBugtags(capture: () => Promise<{ png: Uint8Array; width: number; height: number }>): void {
  const retry: ScreenshotRetry = {};
  const form = document.getElementById('bugtags') as HTMLFormElement;
  const status = document.getElementById('bugtagsStatus')!;
  const description = form.elements.namedItem('description') as HTMLTextAreaElement;
  const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const settingsLink = document.getElementById('openBugtagsSettings')!;
  let settings: ReportSettings | undefined, token = '', reportType = 'bug', busy = false;
  const loadSettings = async () => {
    const [local, session] = await Promise.all([chrome.storage.local.get('bugtagsSettings'), chrome.storage.session.get('bugtagsToken')]);
    settings = local.bugtagsSettings;
    token = session.bugtagsToken || '';
  };
  button.disabled = true;
  void Promise.all([loadSettings(), chrome.storage.session.get('bugtagsReportType')]).then(([, session]) => {
    reportType = session.bugtagsReportType === 'request' ? 'request' : 'bug';
    button.disabled = false;
  }).catch(() => { status.textContent = '读取设置失败，请重新打开编辑器'; });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.bugtagsSettings || changes.bugtagsToken) void loadSettings();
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
    busy = true;
    button.disabled = true;
    button.textContent = '正在上报…';
    form.setAttribute('aria-busy', 'true');
    description.disabled = true;
    status.textContent = '正在上传截图并上报…';
    const permission = chrome.permissions.request({ origins: [`${origin}/*`] });
    void (async () => {
      try {
        if (!await permission) throw new Error('需要允许连接上报服务');
        const image = await capture();
        const id = await submitReport(submittedSettings, submittedToken, reportType, text, image.png, image.width, image.height, fetch, retry);
        status.textContent = `已提交 #${id}`;
        description.value = '';
      } catch (error) { status.textContent = error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '上报失败，请检查服务器连接与授权后重试'; }
      finally { busy = false; button.disabled = false; button.textContent = '上报'; description.disabled = false; form.removeAttribute('aria-busy'); }
    })();
  });
}
