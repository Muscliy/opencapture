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

test('portal shows public series, chapter order, and direct search results', async ({
  context, extensionId, serviceWorker,
}) => {
  const server = 'https://series.example.test';
  const endpoint = `${server}/customer_bugtags/portal/v1/projects/guide`;
  await serviceWorker.evaluate(server => chrome.storage.local.set({
    bugtagsSettings: { server, projectCode: 'guide', reporterName: '示例' },
  }), server);
  await context.addInitScript(() => {
    if (typeof chrome !== 'undefined' && chrome.permissions) chrome.permissions.contains = async () => true;
  });

  const series = { id: 7, title: '模具系统入门', summary: '从建档到巡检', public: true };
  const first = { id: 3, title: '建档', summary: '', public: true, series: { id: series.id, title: series.title } };
  const second = { ...first, id: 5, title: '巡检' };
  const standalone = { id: 6, title: '项目验收', summary: '', public: false, series: null };
  await context.route(`${endpoint}/**`, async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/session')) {
      await route.fulfill({ json: { project: { code: 'guide', name: '示例项目' }, session: { expires_at: '2099-01-01T00:00:00Z' } } });
    } else if (url.pathname.endsWith('/tutorials')) {
      await route.fulfill({ json: url.searchParams.get('q') === '巡检'
        ? { series: [series], tutorials: [second], has_more: false }
        : { series: [series], tutorials: [standalone], has_more: false } });
    } else if (url.pathname.endsWith('/tutorials/series/7')) {
      await route.fulfill({ json: { series, tutorials: [first, second], has_more: false } });
    } else if (url.pathname.endsWith('/tutorials/5')) {
      await route.fulfill({ json: { tutorial: { ...second, steps: [{ id: 19, title: '查看记录', body: '', media_name: null, media_type: null }] } } });
    } else {
      await route.fulfill({ json: { reports: [] } });
    }
  });

  const page = await context.newPage();
  await page.setViewportSize({ width: 450, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/portal/index.html#/p/guide/tutorials`);
  await expect(page.getByRole('region', { name: '独立教程' }).getByRole('link', { name: '项目验收' })).toBeVisible();
  await page.getByRole('link', { name: /模具系统入门 公共/ }).click();
  const chapters = page.getByRole('region', { name: '系列目录' });
  await expect(chapters.getByRole('link')).toHaveText(['建档', '巡检']);
  await chapters.getByRole('link', { name: '巡检' }).click();
  await expect(page.getByRole('heading', { name: '查看记录' })).toBeVisible();
  await page.getByRole('link', { name: '返回系列目录' }).click();
  await expect(chapters.getByRole('link', { name: '建档' })).toBeVisible();
  await page.getByRole('link', { name: '返回教程列表' }).click();
  await page.getByRole('searchbox', { name: '搜索教程' }).fill('巡检');
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  await page.getByRole('link', { name: /巡检.*系列 · 模具系统入门/ }).click();
  await expect(page.getByRole('heading', { name: '巡检', exact: true })).toBeVisible();
});
