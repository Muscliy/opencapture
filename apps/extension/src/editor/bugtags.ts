// SPDX-License-Identifier: AGPL-3.0-or-later
import { serverOrigin, submitReport, type ScreenshotRetry, type ReportSettings } from './bugtags-api';
export function installBugtags(capture: () => Promise<{ png: Uint8Array; width: number; height: number }>): void {
  const retry: ScreenshotRetry = {};
  const form = document.getElementById('bugtags') as HTMLFormElement;
  const status = document.getElementById('bugtagsStatus')!;
  const confirmation = document.getElementById('reportConfirmation')!;
  const description = form.elements.namedItem('description') as HTMLTextAreaElement;
  let settings: ReportSettings | undefined, token = '', reportType = 'bug';
  void Promise.all([chrome.storage.local.get('bugtagsSettings'), chrome.storage.session.get(['bugtagsToken', 'bugtagsReportType'])]).then(([local, session]) => {
    settings = local.bugtagsSettings;
    token = session.bugtagsToken || '';
    reportType = session.bugtagsReportType === 'request' ? 'request' : 'bug';
  });
  document.getElementById('openBugtagsSettings')!.addEventListener('click', () => { void chrome.tabs.create({ url: chrome.runtime.getURL('popup.html#settings') }); });
  document.getElementById('continueReport')!.addEventListener('click', async () => {
    const [local, session] = await Promise.all([chrome.storage.local.get('bugtagsSettings'), chrome.storage.session.get('bugtagsToken')]);
    settings = local.bugtagsSettings; token = session.bugtagsToken || '';
    if (!settings?.server || !settings.projectCode || !settings.projectName || !settings.reporterName || !token) {
      status.textContent = '请先完成设置与授权';
      document.getElementById('openBugtagsSettings')!.hidden = false;
      return;
    }
    confirmation.hidden = false;
    description.focus();
  });
  document.getElementById('cancelReport')!.addEventListener('click', () => { confirmation.hidden = true; status.textContent = ''; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!settings || !token) return;
    const button = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
    button.disabled = true;
    let origin: string;
    try { origin = serverOrigin(settings.server); }
    catch { status.textContent = '服务器地址无效，请检查设置'; button.disabled = false; return; }
    const permission = chrome.permissions.request({ origins: [`${origin}/*`] });
    void (async () => {
      try {
        if (!await permission) throw new Error('需要允许连接上报服务');
        const image = await capture();
        const id = await submitReport(settings!, token, reportType, description.value, image.png, image.width, image.height, fetch, retry);
        status.textContent = `已提交 #${id}`;
        description.value = '';
        confirmation.hidden = true;
      } catch (error) { status.textContent = error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '上报失败，请检查服务器连接与授权后重试'; }
      finally { button.disabled = false; }
    })();
  });
}
