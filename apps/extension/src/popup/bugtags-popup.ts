import { portalUrl } from '../chrome/portal-url';
import { openSettings } from '../chrome/open-settings';
import { captureAction } from './capture-mode';
import { POPUP_PRESENCE_PORT_NAME } from '../background/target-tab';
import { missingCaptureField } from './capture-config';
import { takeDetachedFailure } from '../chrome/detached-failure';
// SPDX-License-Identifier: AGPL-3.0-or-later
chrome.runtime.connect({ name: POPUP_PRESENCE_PORT_NAME });
const status = document.querySelector('output')!;
document.getElementById('settings')!.addEventListener('click', () => { void openSettings(message => { status.textContent = message; }); });
const portalButton = document.getElementById('enterPortal') as HTMLButtonElement;
const updatePortal = async () => {
  try {
    const stored = await chrome.storage.local.get('bugtagsSettings');
    portalButton.hidden = !portalUrl(stored.bugtagsSettings?.portalUrl);
  } catch { portalButton.hidden = true; status.textContent = '无法读取门户链接，请重新打开插件'; }
};
void updatePortal();
chrome.storage.onChanged.addListener(changes => { if (changes.bugtagsSettings) void updatePortal(); });
portalButton.addEventListener('click', () => {
  void (async () => {
    try {
      const stored = await chrome.storage.local.get('bugtagsSettings');
      const url = portalUrl(stored.bugtagsSettings?.portalUrl);
      if (!url) { portalButton.hidden = true; return; }
      await chrome.tabs.create({url, active:true});
    }
    catch { status.textContent = '无法打开门户，请重试'; }
  })();
});
void takeDetachedFailure().then(failure => { if (failure) status.textContent = '截图失败，请切换到普通网页或缩短页面后重试'; });
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-type]')) button.addEventListener('click', () => {
  void (async () => {
    const [local, session] = await Promise.all([chrome.storage.local.get(['bugtagsSettings', 'bugtagsCaptureMode']), chrome.storage.session.get('bugtagsToken')]);
    const missing = missingCaptureField(local.bugtagsSettings, session.bugtagsToken);
    if (missing) {
      const labels: Record<string,string> = {server:'服务器地址',projectCode:'项目代号',reporterName:'操作员',token:'项目密钥'};
      status.textContent = `请先填写有效的${labels[missing]}`;
      await openSettings(message => { status.textContent = message; });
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
