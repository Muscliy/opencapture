// SPDX-License-Identifier: AGPL-3.0-or-later
/** The legacy portal website URL is deliberately not used by this entry. */
export async function openPortal(showError: (message: string) => void): Promise<boolean> {
  try {
    const { bugtagsSettings } = await chrome.storage.local.get('bugtagsSettings');
    const code = typeof bugtagsSettings?.projectCode === 'string' ? bugtagsSettings.projectCode.trim() : '';
    const route = /^[a-zA-Z0-9_-]{1,128}$/.test(code) ? `#/p/${encodeURIComponent(code)}` : '';
    await chrome.tabs.create({ url: chrome.runtime.getURL('portal/index.html') + route, active: true });
    return true;
  } catch {
    showError('无法打开门户，请重新加载扩展后重试');
    return false;
  }
}
