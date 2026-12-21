import { captureMode, captureAction } from './capture-mode';
import { POPUP_PRESENCE_PORT_NAME } from '../background/target-tab';
import { missingCaptureField } from './capture-config';
import { takeDetachedFailure } from '../chrome/detached-failure';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { serverOrigin } from '../editor/bugtags-api';
chrome.runtime.connect({ name: POPUP_PRESENCE_PORT_NAME });
const form = document.querySelector('form')!;
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const status = document.querySelector('output')!;
void Promise.all([chrome.storage.local.get(['bugtagsSettings', 'bugtagsCaptureMode']), chrome.storage.session.get('bugtagsToken')]).then(([local, session]) => {
  field('captureMode').value = captureMode(local.bugtagsCaptureMode);
  const settings = local.bugtagsSettings;
  if (settings) for (const key of ['server', 'projectCode', 'reporterName']) field(key).value = settings[key] || '';
  document.querySelector('details')!.open = location.hash === '#settings';
  (document.querySelector('#authorization') as HTMLDetailsElement).open = !session.bugtagsToken;
});
form.addEventListener('submit', event => {
  event.preventDefault();
  void (async () => {
    try {
      const settings = { server: serverOrigin(field('server').value.trim()), projectCode: field('projectCode').value.trim(), reporterName: field('reporterName').value.trim() };
      await chrome.storage.local.set({ bugtagsSettings: settings, bugtagsCaptureMode: captureMode(field('captureMode').value) });
      if (field('token').value.trim()) await chrome.storage.session.set({ bugtagsToken: field('token').value.trim() });
      field('token').value = '';
      (document.querySelector('#authorization') as HTMLDetailsElement).open = false;
      status.textContent = '设置已保存';
    } catch { status.textContent = '请检查服务器地址，远程服务器须使用 HTTPS'; }
  })();
});
void takeDetachedFailure().then(failure => { if (failure) status.textContent = '截图失败，请切换到普通网页或缩短页面后重试'; });
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-type]')) button.addEventListener('click', () => {
  void (async () => {
    const [local, session] = await Promise.all([chrome.storage.local.get(['bugtagsSettings', 'bugtagsCaptureMode']), chrome.storage.session.get('bugtagsToken')]);
    const missing = missingCaptureField(local.bugtagsSettings, session.bugtagsToken);
    if (missing) {
      document.querySelector('details')!.open = true;
      if (missing === 'token') (document.querySelector('#authorization') as HTMLDetailsElement).open = true;
      const labels: Record<string,string> = {server:'服务器地址',projectCode:'项目代号',reporterName:'操作员',token:'项目密钥'};
      status.textContent = `请先填写有效的${labels[missing]}`;
      field(missing).focus();
      return;
    }
    await chrome.storage.session.set({ bugtagsReportType: button.dataset.type });
    await chrome.runtime.sendMessage({ action: 'ping' });
    const response = chrome.runtime.sendMessage({ action: captureAction(local.bugtagsCaptureMode), detached: true });
    const early = await Promise.race([response, new Promise<null>(resolve => setTimeout(() => resolve(null), 180))]);
    if (early && !early.ok) { status.textContent = '此页面无法截图，请切换到普通网页后重试'; return; }
    window.close();
  })().catch(() => { status.textContent = '截图启动失败，请重试'; });
});
