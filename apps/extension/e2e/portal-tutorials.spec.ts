import { test, expect } from './fixtures';

test('portal can search and view a published tutorial with image and video steps', async ({
  context, extensionId, serviceWorker,
}) => {
  const server = 'https://tutorials.example.test';
  const endpoint = `${server}/customer_bugtags/portal/v1/projects/guide`;
  await serviceWorker.evaluate(server => chrome.storage.local.set({
    bugtagsSettings: { server, projectCode: 'guide', reporterName: '示例' },
  }), server);
  await context.addInitScript(() => {
    if (typeof chrome !== 'undefined' && chrome.permissions) chrome.permissions.contains = async () => true;
  });

  const requests: string[] = [];
  const tutorial = { id: 1, title: '导出库存', summary: '如何生成报表' };
  await context.route(`${endpoint}/**`, async route => {
    const url = new URL(route.request().url());
    requests.push(url.toString());
    if (url.pathname.endsWith('/session')) {
      await route.fulfill({ json: { project: { code: 'guide', name: '教程项目' }, session: { expires_at: '2099-01-01T00:00:00Z' } } });
    } else if (url.pathname.endsWith('/tutorials')) {
      await route.fulfill({ json: { tutorials: url.searchParams.get('q') === '筛选条件' ? [tutorial] : [], has_more: false } });
    } else if (url.pathname.endsWith('/tutorials/1')) {
      await route.fulfill({ json: { tutorial: { ...tutorial, steps: [
        { id: 11, title: '填写筛选条件', body: '打开库存报表。', media_name: 'filter.png', media_type: 'image/png' },
        { id: 12, title: '导出结果', body: '选择导出格式。', media_name: 'export.mp4', media_type: 'video/mp4' },
      ] } } });
    } else if (url.pathname.endsWith('/11/media')) {
      await route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+YjfkAAAAASUVORK5CYII=', 'base64') });
    } else if (url.pathname.endsWith('/12/media')) {
      await route.fulfill({ contentType: 'video/mp4', body: Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex') });
    } else {
      await route.fulfill({ json: { reports: [] } });
    }
  });

  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/portal/index.html#/p/guide`);
  await page.getByRole('menuitem', { name: '使用教程' }).click();
  await expect(page.getByText('当前项目暂无已发布的教程。')).toBeVisible();
  await page.getByRole('searchbox', { name: '搜索教程' }).fill('筛选条件');
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  await page.getByRole('link', { name: /导出库存/ }).click();
  await expect(page.getByRole('heading', { name: '导出库存' })).toBeVisible();
  await expect(page.getByText('选择导出格式。')).toBeVisible();
  expect(requests.some(url => url.endsWith('/media'))).toBe(false);
  await page.getByRole('button', { name: '查看图片' }).click();
  const image = page.getByRole('img', { name: 'filter.png' });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
  await page.getByRole('button', { name: '查看视频' }).click();
  await expect(page.locator('video[controls]')).toHaveAttribute('src', /^blob:/);
  await page.getByRole('link', { name: '返回教程列表' }).click();
  await expect(page.getByRole('searchbox', { name: '搜索教程' })).toHaveValue('筛选条件');
  expect(requests.some(url => url.includes('/tutorials/1/steps/12/media'))).toBe(true);
});
