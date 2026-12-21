// SPDX-License-Identifier: AGPL-3.0-or-later
/** The legacy portal website URL is deliberately not used by this entry. */
export async function openPortal(showError: (message: string) => void): Promise<boolean> {
  try {
    await chrome.tabs.create({ url: chrome.runtime.getURL('portal/index.html'), active: true });
    return true;
  } catch {
    showError('无法打开门户，请重新加载扩展后重试');
    return false;
  }
}
