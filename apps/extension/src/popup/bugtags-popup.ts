// SPDX-License-Identifier: AGPL-3.0-or-later
import { serverOrigin } from '../editor/bugtags-api';
const form = document.querySelector('form')!;
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const status = document.querySelector('output')!;
void Promise.all([chrome.storage.local.get('bugtagsSettings'), chrome.storage.session.get('bugtagsToken')]).then(([local, session]) => {
  const settings = local.bugtagsSettings;
  if (settings) for (const key of ['server', 'projectCode', 'projectName', 'reporterName']) field(key).value = settings[key] || '';
  document.querySelector('details')!.open = !settings || location.hash === '#settings';
  (document.querySelector('#authorization') as HTMLDetailsElement).open = !session.bugtagsToken;
});
form.addEventListener('submit', event => {
  event.preventDefault();
  void (async () => {
    try {
      const settings = { server: serverOrigin(field('server').value.trim()), projectCode: field('projectCode').value.trim(), projectName: field('projectName').value.trim(), reporterName: field('reporterName').value.trim() };
      await chrome.storage.local.set({ bugtagsSettings: settings });
      if (field('token').value.trim()) await chrome.storage.session.set({ bugtagsToken: field('token').value.trim() });
      field('token').value = '';
      (document.querySelector('#authorization') as HTMLDetailsElement).open = false;
      status.textContent = '设置已保存';
    } catch { status.textContent = '请检查服务器地址，远程服务器须使用 HTTPS'; }
  })();
});
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-type]')) button.addEventListener('click', () => {
  void (async () => {
    await chrome.storage.session.set({ bugtagsReportType: button.dataset.type });
    await chrome.runtime.sendMessage({ action: 'ping' });
    const response = chrome.runtime.sendMessage({ action: 'captureSelectedArea', detached: false });
    const early = await Promise.race([response, new Promise<null>(resolve => setTimeout(() => resolve(null), 180))]);
    if (early && !early.ok) { status.textContent = '此页面无法截图，请切换到普通网页后重试'; return; }
    window.close();
  })().catch(() => { status.textContent = '截图启动失败，请重试'; });
});
