import { portalUrl } from '../chrome/portal-url';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { captureMode } from '../popup/capture-mode';
import { serverOrigin } from '../editor/bugtags-api';
const form = document.querySelector('form')!;
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const status = document.querySelector('output')!;
void Promise.all([chrome.storage.local.get(['bugtagsSettings', 'bugtagsCaptureMode']), chrome.storage.session.get('bugtagsToken')]).then(([local, session]) => {
  field('captureMode').value = captureMode(local.bugtagsCaptureMode);
  const settings = local.bugtagsSettings;
  if (settings) for (const key of ['server', 'projectCode', 'reporterName', 'portalUrl']) field(key).value = settings[key] || '';
  (document.querySelector('#authorization') as HTMLDetailsElement).open = !session.bugtagsToken;
});
form.addEventListener('submit', event => {
  event.preventDefault();
  void (async () => {
    try {
      const portal = portalUrl(field('portalUrl').value);
      if (portal === null) { status.textContent = '门户链接须为有效的绝对 HTTP(S) 地址，或留空'; field('portalUrl').focus(); return; }
      const settings = { server: serverOrigin(field('server').value.trim()), projectCode: field('projectCode').value.trim(), reporterName: field('reporterName').value.trim(), portalUrl: portal };
      await chrome.storage.local.set({ bugtagsSettings: settings, bugtagsCaptureMode: captureMode(field('captureMode').value) });
      if (field('token').value.trim()) await chrome.storage.session.set({ bugtagsToken: field('token').value.trim() });
      field('token').value = '';
      (document.querySelector('#authorization') as HTMLDetailsElement).open = false;
      status.textContent = '设置已保存';
    } catch { status.textContent = '请检查服务器地址，远程服务器须使用 HTTPS'; }
  })();
});
