import { identityLabel, projectDisplayName, readProjectToken } from '../chrome/project-settings';
import { openPortal } from '../chrome/open-portal';
import { openSettings } from '../chrome/open-settings';
import { captureAction } from './capture-mode';
import { POPUP_PRESENCE_PORT_NAME } from '../background/target-tab';
import { missingCaptureField } from './capture-config';
import { takeDetachedFailure } from '../chrome/detached-failure';
// SPDX-License-Identifier: AGPL-3.0-or-later
chrome.runtime.connect({ name: POPUP_PRESENCE_PORT_NAME });
const status = document.querySelector('output')!;
const activeProject = document.getElementById('activeProject')!;
async function showProject() {
  const { bugtagsSettings } = await chrome.storage.local.get('bugtagsSettings');
  activeProject.hidden = !bugtagsSettings?.projectCode;
  activeProject.textContent = bugtagsSettings?.projectCode
    ? `${projectDisplayName(bugtagsSettings)}${bugtagsSettings.identity ? ` · ${identityLabel(bugtagsSettings.identity)}` : ''}` : '';
}
void showProject().catch(() => {});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.bugtagsSettings) void showProject().catch(() => {});
});
document.getElementById('settings')!.addEventListener('click', () => { void openSettings(message => { status.textContent = message; }); });
document.getElementById('enterPortal')!.addEventListener('click', () => { void openPortal(message => { status.textContent = message; }); });
void takeDetachedFailure().then(failure => { if (failure) status.textContent = '截图失败，请切换到普通网页或缩短页面后重试'; });
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-type], [data-record-type]')) button.addEventListener('click', () => {
  void (async () => {
    const local = await chrome.storage.local.get(['bugtagsSettings', 'bugtagsCaptureMode']);
    const missing = missingCaptureField(local.bugtagsSettings, await readProjectToken(local.bugtagsSettings));
    if (missing) {
      const labels: Record<string,string> = {server:'服务器地址',projectCode:'项目代号',reporterName:'操作员',token:'项目密钥'};
      status.textContent = `请先填写有效的${labels[missing]}`;
      await openSettings(message => { status.textContent = message; });
      return;
    }
    if (button.dataset.recordType) {
      await chrome.tabs.create({ url: chrome.runtime.getURL(`recorder.html?type=${button.dataset.recordType}`), active: true });
      window.close();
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
