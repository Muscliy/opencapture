// SPDX-License-Identifier: AGPL-3.0-or-later
import { installBugtags } from '../editor/bugtags';
import { installRecording } from './recording-controls';

const reportType = new URLSearchParams(location.search).get('type') === 'request' ? 'request' : 'bug';
document.querySelector('h1')!.textContent = reportType === 'request' ? '需求录屏' : '问题录屏';
const media = installRecording();
installBugtags(media.capture, async () => {
  const tab = await chrome.tabs.getCurrent();
  if (tab?.id !== undefined) await chrome.tabs.remove(tab.id);
}, { media, reportType });
