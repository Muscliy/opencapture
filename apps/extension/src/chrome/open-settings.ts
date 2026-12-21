// SPDX-License-Identifier: AGPL-3.0-or-later
/** Open the packaged form directly, including when Chrome has stale Options metadata. */
export async function openSettings(showError: (message: string) => void): Promise<boolean> {
  try {
    await chrome.tabs.create({ url: chrome.runtime.getURL('options.html'), active: true });
    return true;
  } catch {
    showError('无法打开设置，请重新加载扩展后重试');
    return false;
  }
}
