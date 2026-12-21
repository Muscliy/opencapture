import { test, expect } from './fixtures';

const server = 'https://attachments.example.test';

test('selects two files, retries throttled submission, and closes the editor', async ({ context, serviceWorker, extensionId }) => {
  await context.addInitScript(() => {
    if (typeof chrome !== 'undefined' && chrome.permissions) {
      chrome.permissions.contains = async () => true;
      chrome.permissions.request = async () => true;
    }
  });
  await serviceWorker.evaluate(async server => {
    await chrome.storage.local.set({ bugtagsSettings: { server, projectCode: 'synthetic', reporterName: '合成填报人' } });
    await chrome.storage.session.set({ bugtagsToken: 'synthetic-only', bugtagsReportType: 'bug' });
  }, server);
  const attachmentRefs: string[] = [];
  let screenshotCalls = 0, reportCalls = 0;
  await context.route(`${server}/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/assignees')) return route.fulfill({ json: { assignees: [{ id: 1, name: '合成负责人' }], default_assignee_id: 1, capabilities: { report_attachments: { max_files: 5, max_bytes: 50 * 1024 * 1024 } } } });
    if (url.pathname.endsWith('/screenshots')) {
      screenshotCalls++;
      return route.fulfill({ json: { screenshot_ref: 'a'.repeat(32) } });
    }
    if (url.pathname.endsWith('/attachments')) {
      expect(request.headers()['content-type']).toBe('application/octet-stream');
      expect(['日志.txt', 'data.csv']).toContain(decodeURIComponent(request.headers()['x-bugtags-filename']!));
      const reference = url.searchParams.get('attachment_ref')!;
      attachmentRefs.push(reference);
      return route.fulfill({ status: 201, json: { attachment_ref: reference } });
    }
    expect(request.postDataJSON().attachment_refs).toEqual(attachmentRefs);
    return ++reportCalls === 1 ? route.fulfill({ status: 429, headers: { 'Retry-After': '10' }, json: { error: 'upload_rate_limited', retry_after: 10 } }) : route.fulfill({ status: 201, json: { id: 81 } });
  });
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/editor.html`);
  await page.evaluate(() => {
    const canvas = document.querySelector('#canvas') as HTMLCanvasElement;
    canvas.width = 100; canvas.height = 100;
    canvas.getContext('2d')!.fillRect(0, 0, 10, 10);
    document.querySelector('#canvasStack')!.classList.remove('loading');
  });
  const files = page.locator('#reportAttachments');
  await expect(files).toBeEnabled();
  await files.setInputFiles([
    { name: '日志.txt', mimeType: 'text/plain', buffer: Buffer.from('synthetic log') },
    { name: 'data.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b') },
  ]);
  await expect(page.locator('#attachmentStatus')).toContainText('2 个文件');
  await page.locator('[name=description]').fill('附件上报');
  await page.locator('#submitReport').click();
  await expect(page.locator('#bugtagsStatus')).toContainText('10 秒');
  await page.locator('#submitReport').click();
  await expect.poll(() => page.isClosed(), { timeout: 20_000 }).toBe(true);
  expect(screenshotCalls).toBe(1);
  expect(attachmentRefs).toHaveLength(2);
  expect(reportCalls).toBe(2);
});
