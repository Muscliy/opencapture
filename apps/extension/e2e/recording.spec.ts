// SPDX-License-Identifier: AGPL-3.0-or-later
import { test, expect } from './fixtures';

const server = 'https://recording.example.test';
let pageErrors: string[] = [];

test.beforeEach(async ({ context, serviceWorker }) => {
  pageErrors = [];
  context.on('page', page => page.on('pageerror', error => pageErrors.push(error.message)));
  await context.addInitScript(() => {
    if (typeof chrome === 'undefined' || !chrome.permissions || !navigator.mediaDevices) return;
    chrome.permissions.contains = async () => true;
    chrome.permissions.request = async () => true;
    // Synthetic pixels only; exercise the browser's real MediaRecorder encoder.
    Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 360;
      canvas.getContext('2d')!.fillStyle = '#1263b2';
      canvas.getContext('2d')!.fillRect(0, 0, 640, 360);
      const stream = canvas.captureStream(15);
      let frame = 0;
      const draw = () => {
        if (stream.getVideoTracks()[0]!.readyState === 'ended') return;
        canvas.getContext('2d')!.fillStyle = frame++ % 2 ? '#1263b2' : '#1675d1';
        canvas.getContext('2d')!.fillRect(0, 0, 640, 360);
        requestAnimationFrame(draw);
      };
      draw();
      return stream;
    }, configurable: true });
  });
  await serviceWorker.evaluate(async server => {
    await chrome.storage.local.set({ bugtagsSettings: { server, projectCode: 'synthetic', reporterName: '合成填报人' } });
    await chrome.storage.session.set({ bugtagsToken: 'synthetic-only', bugtagsReportType: 'bug' });
  }, server);
  await context.route(`${server}/**`, route => route.fulfill({ json: {
    assignees: [{ id: 1, name: '合成负责人' }], default_assignee_id: 1,
    capabilities: { report_attachments: { max_files: 5, max_bytes: 50 * 1024 * 1024 } },
  } }));
});
test.afterEach(() => { expect(pageErrors).toEqual([]); });

for (const type of ['bug', 'request']) test(`records and previews ${type}, uploads video only on submit, retries without duplicate attachments`, async ({ context, extensionId }) => {
  let screenshots = 0, attachments = 0, reports = 0;
  const references: string[] = [];
  await context.route(`${server}/**`, async (route, request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith('/assignees')) return route.fallback();
    if (url.pathname.endsWith('/screenshots')) {
      screenshots++;
      expect(request.postDataBuffer()!.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      return route.fulfill({ status: 201, json: { screenshot_ref: 'b'.repeat(32) } });
    }
    if (url.pathname.endsWith('/attachments')) {
      attachments++;
      expect(request.headers()['x-bugtags-filename']).toMatch(/^screen-recording-\d+\.webm$/);
      expect(request.postDataBuffer()!.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
      references.push(url.searchParams.get('attachment_ref')!);
      return route.fulfill({ status: 201, json: { attachment_ref: references[0] } });
    }
    reports++;
    expect(request.postDataJSON()).toMatchObject({ report_type: type, description: '合成录屏问题', attachment_refs: references });
    return reports === 1 ? route.fulfill({ status: 503, json: { error: 'storage_unavailable' } }) : route.fulfill({ status: 201, json: { id: 99 } });
  });
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/recorder.html?type=${type}`);
  await expect(page.locator('h1')).toHaveText(type === 'bug' ? '问题录屏' : '需求录屏');
  await expect(page.locator('#submitReport')).toBeDisabled();
  if (type === 'request') {
    await page.evaluate(() => Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
      const audio = new AudioContext();
      const destination = audio.createMediaStreamDestination();
      const oscillator = audio.createOscillator();
      oscillator.connect(destination); oscillator.start();
      // No speaker connection and no microphone access: synthetic audio only.
      return destination.stream;
    } }));
    await page.getByLabel('麦克风讲解').check();
  }
  await page.getByRole('button', { name: '开始录屏', exact: true }).click();
  await expect(page.locator('#recordingStatus')).toContainText('正在录制');
  await expect(page.locator('#submitReport')).toBeDisabled();
  await expect(page.locator('#recordingStatus')).toContainText('00:01');
  await page.getByRole('button', { name: '停止录制' }).click();
  await expect(page.locator('#recordingPreview')).toBeVisible();
  await expect(page.locator('#attachmentStatus')).toContainText('1 个文件');
  expect(screenshots + attachments + reports).toBe(0);
  await page.locator('#recordingPreview').evaluate(async (video: HTMLVideoElement) => {
    await video.play(); video.pause();
  });
  await page.screenshot({ path: `test-results/recording-${type}-desktop.png`, fullPage: true });
  await page.locator('[name=description]').fill('合成录屏问题');
  await page.locator('#submitReport').click();
  await expect(page.locator('#bugtagsStatus')).toContainText('上报失败');
  await expect(page.locator('#recordingPreview')).toBeVisible();
  await page.locator('#submitReport').click();
  await expect.poll(() => page.isClosed()).toBe(true);
  expect([screenshots, attachments, reports]).toEqual([1, 1, 2]);
});

test('opens recorder from popup, handles microphone denial, discards and re-records on a narrow screen', async ({ context, extensionId }) => {
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const [page] = await Promise.all([context.waitForEvent('page'), popup.getByRole('button', { name: '需求录屏' }).click()]);
  await page.waitForURL(/recorder.html\?type=request/);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => { throw new DOMException('Denied', 'NotAllowedError'); } }));
  await page.getByLabel('麦克风讲解').check();
  await page.locator('#startRecording').click();
  await expect(page.locator('#recordingStatus')).toContainText('未获得');
  await expect(page.locator('#submitReport')).toBeDisabled();
  await page.getByLabel('麦克风讲解').uncheck();
  await page.locator('#startRecording').click();
  await expect(page.locator('#stopRecording')).toBeVisible();
  await expect(page.locator('#recordingStatus')).toContainText('00:01');
  await page.locator('#stopRecording').click();
  await expect(page.locator('#discardRecording')).toBeVisible();
  await page.screenshot({ path: 'test-results/recording-mobile.png', fullPage: true });
  let writes = 0;
  context.on('request', request => { if (request.method() === 'POST') writes++; });
  await page.locator('#reportAttachments').setInputFiles(Array.from({ length: 5 }, (_, index) => ({ name: `extra-${index}.txt`, mimeType: 'text/plain', buffer: Buffer.from('synthetic') })));
  await page.locator('[name=description]').fill('录屏也应计入附件数量');
  await page.locator('#submitReport').click();
  await expect(page.locator('#bugtagsStatus')).toContainText('附件数量或大小超出限制');
  expect(writes).toBe(0);
  await page.locator('#discardRecording').click();
  await expect(page.locator('#recordingPreview')).toBeHidden();
  await expect(page.locator('#submitReport')).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('recording entry checks configuration before opening a recorder', async ({ context, serviceWorker, extensionId }) => {
  await serviceWorker.evaluate(async () => { await chrome.storage.session.remove('bugtagsToken'); });
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const [settings] = await Promise.all([context.waitForEvent('page'), popup.getByRole('button', { name: '问题录屏' }).click()]);
  await settings.waitForURL(/options.html$/);
  expect(context.pages().some(page => page.url().includes('recorder.html'))).toBe(false);
});

test('configuration changes stop recording and discard project-scoped media', async ({ context, serviceWorker, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/recorder.html`);
  await page.locator('#startRecording').click();
  await expect(page.locator('#stopRecording')).toBeVisible();
  await serviceWorker.evaluate(async () => { await chrome.storage.session.set({ bugtagsToken: 'changed-synthetic-only' }); });
  await expect(page.locator('#stopRecording')).toBeHidden();
  await expect(page.locator('#recordingPreview')).toBeHidden();
  await expect(page.locator('#submitReport')).toBeDisabled();
});
