// SPDX-License-Identifier: AGPL-3.0-or-later
import { PROJECT_NOT_CONFIGURED_MESSAGE, restorePortalEntry } from './portal-entry-session';
/** The legacy portal website URL is deliberately not used by this entry. */
export async function openPortal(showError: (message: string) => void): Promise<boolean> {
  try {
    const { bugtagsSettings } = await chrome.storage.local.get('bugtagsSettings');
    const code = typeof bugtagsSettings?.projectCode === 'string' ? bugtagsSettings.projectCode.trim() : '';
    const route = /^[a-zA-Z0-9_-]{1,128}$/.test(code) ? `#/p/${encodeURIComponent(code)}` : '';
    if (route) {
      try { await restorePortalEntry(bugtagsSettings?.server, code, bugtagsSettings); }
      catch (error) {
        const message = error instanceof Error ? error.message : '';
        const known = message === PROJECT_NOT_CONFIGURED_MESSAGE
          || message.startsWith('服务器未允许') || message.startsWith('项目授权');
        showError(known ? message : '门户自动登录失败，请检查服务器连接后重试');
        return false;
      }
    }
    await chrome.tabs.create({ url: chrome.runtime.getURL('portal/index.html') + route, active: true });
    return true;
  } catch {
    showError('无法打开门户，请重新加载扩展后重试');
    return false;
  }
}
