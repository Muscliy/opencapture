import { test, expect } from './fixtures';

test('switches the saved identity, credentials and an already-open portal together', async ({
  context, extensionId, serviceWorker,
}) => {
  const customerServer = 'https://customer.example.test';
  const testerServer = 'https://tester.example.test';
  const customerToken = 'c'.repeat(43);
  const testerToken = 't'.repeat(43);
  const base = `chrome-extension://${extensionId}`;
  const sessions = new Set<string>();
  const authorizations: Array<[string, string, string]> = [];

  await context.addInitScript(() => {
    if (typeof chrome !== 'undefined' && chrome.permissions) {
      chrome.permissions.contains = async () => true;
      chrome.permissions.request = async () => true;
    }
  });
  for (const origin of [customerServer, testerServer]) {
    await context.route(`${origin}/customer_bugtags/portal/v1/**`, async route => {
      const request = route.request();
      const code = new URL(request.url()).pathname.split('/')[5]!;
      const session = {
        project: { code, name: `${code} 项目` },
        session: { expires_at: '2099-01-01T00:00:00Z' },
      };
      if (request.method() === 'POST') {
        const token = request.postDataJSON().access_key;
        authorizations.push([origin, code, token]);
        if (token !== (origin === customerServer ? customerToken : testerToken)) {
          await route.fulfill({ status: 401, json: { error: 'invalid_project_key' } });
          return;
        }
        sessions.add(origin);
      }
      if (request.url().endsWith('/session')) {
        await route.fulfill(sessions.has(origin)
          ? { json: session } : { status: 401, json: { error: 'session_required' } });
      } else {
        await route.fulfill({ json: { reports: [] } });
      }
    });
  }
  await serviceWorker.evaluate(async ({ server, token }) => {
    await chrome.storage.local.set({
      bugtagsSettings: { server, projectCode: 'customer', projectName: '雅博客户反馈', reporterName: '客户操作员' },
    });
    await chrome.storage.session.set({ bugtagsToken: token });
  }, { server: customerServer, token: customerToken });

  const options = await context.newPage();
  await options.goto(`${base}/options.html`);
  await expect(options.getByLabel('项目名称')).toHaveValue('雅博客户反馈');
  await expect(options.getByLabel('项目代号')).toHaveValue('customer');
  await expect(options.getByRole('button', { name: /雅博客户反馈.*使用中/ })).toBeVisible();
  await options.getByRole('button', { name: '保存', exact: true }).click();
  await expect(options.locator('output')).toHaveText('设置已保存');

  const popup = await context.newPage();
  await popup.goto(`${base}/popup.html`);
  await expect(popup.locator('#activeProject')).toHaveText('雅博客户反馈 · 客户');
  const [portal] = await Promise.all([
    context.waitForEvent('page'), popup.getByRole('button', { name: '进入门户' }).click(),
  ]);
  await expect(portal).toHaveURL(`${base}/portal/index.html#/p/customer`);
  await expect(portal.getByRole('heading', { name: '项目门户' })).toBeVisible();
  const oldEditor = await context.newPage();
  await oldEditor.goto(`${base}/editor.html`);
  await expect(oldEditor.locator('#submitReport')).toBeEnabled();
  await oldEditor.locator('[name=description]').fill('原项目草稿');

  await options.getByRole('button', { name: '添加项目' }).click();
  await expect(options.getByRole('heading', { name: '添加项目' })).toBeVisible();
  await expect(options.getByLabel('项目名称')).toBeFocused();
  await expect(options.getByRole('button', { name: /雅博客户反馈.*使用中/ })).toBeVisible();
  await options.getByLabel('项目名称').fill('雅博验收测试');
  await options.locator('[name=server]').fill(testerServer);
  await options.locator('[name=projectCode]').fill('testing');
  await options.locator('[name=reporterName]').fill('测试操作员');
  await options.locator('[name=identity]').selectOption('tester');
  await options.getByRole('button', { name: '保存', exact: true }).click();
  await expect(portal).toHaveURL(`${base}/portal/index.html#/p/testing`);
  await expect(portal.getByRole('heading', { name: '输入项目访问密钥' })).toBeVisible();
  await expect(popup.locator('#activeProject')).toHaveText('雅博验收测试 · 测试人员');
  await expect(oldEditor.locator('#submitReport')).toBeDisabled();
  await expect(oldEditor.locator('#bugtagsStatus')).toContainText('项目已切换');
  await expect(oldEditor.locator('[name=description]')).toHaveValue('原项目草稿');
  expect(authorizations).toEqual([[customerServer, 'customer', customerToken]]);

  await options.locator('[name=token]').fill(testerToken);
  await options.getByRole('button', { name: '保存', exact: true }).click();
  await expect(options.locator('output')).toHaveText('设置已保存');
  await expect(portal.getByRole('heading', { name: '项目门户' })).toBeVisible();

  const projectList = options.getByRole('list', { name: '已保存的项目' });
  const customer = projectList.getByRole('button', { name: /雅博客户反馈/ });
  const tester = projectList.getByRole('button', { name: /雅博验收测试/ });
  await expect(projectList.getByRole('button')).toHaveCount(2);
  await expect(customer).toBeVisible();
  await expect(tester).toBeVisible();
  await expect(tester).toHaveAttribute('aria-pressed', 'true');
  await customer.click();
  await expect(portal).toHaveURL(`${base}/portal/index.html#/p/customer`);
  await expect(portal.getByRole('heading', { name: '项目门户' })).toBeVisible();
  await expect(options.locator('[name=reporterName]')).toHaveValue('客户操作员');
  await expect(options.locator('[name=token]')).toHaveValue('');
  await expect(customer).toHaveAttribute('aria-pressed', 'true');
  await tester.click();
  await expect(portal).toHaveURL(`${base}/portal/index.html#/p/testing`);
  await expect(portal.getByRole('heading', { name: '项目门户' })).toBeVisible();
  await expect(options.locator('[name=reporterName]')).toHaveValue('测试操作员');
  await expect(options.getByLabel('项目名称')).toHaveValue('雅博验收测试');
  await options.getByLabel('项目名称').fill('研发验收');
  await options.getByRole('button', { name: '保存', exact: true }).click();
  await expect(popup.locator('#activeProject')).toHaveText('研发验收 · 测试人员');
  await expect(portal).toHaveURL(`${base}/portal/index.html#/p/testing`);
  await expect(projectList.getByRole('button', { name: /研发验收.*使用中/ })).toBeVisible();
  await options.setViewportSize({ width: 390, height: 844 });
  await expect(projectList.getByRole('button')).toHaveCount(2);
  await expect(options.getByLabel('项目名称')).toBeVisible();
  expect(await options.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(authorizations).toEqual([
    [customerServer, 'customer', customerToken],
    [testerServer, 'testing', testerToken],
  ]);

  let reportsSubmitted = 0;
  const reportBase = `${testerServer}/customer_bugtags/v1/projects/testing`;
  await context.route(`${reportBase}/screenshots`, async route => {
    expect(route.request().headers().authorization).toBe(`Bearer ${testerToken}`);
    await route.fulfill({ status: 201, json: { screenshot_ref: 'a'.repeat(32) } });
  });
  await context.route(`${reportBase}/reports`, async route => {
    expect(route.request().headers().authorization).toBe(`Bearer ${testerToken}`);
    const report = route.request().postDataJSON();
    expect(report).toMatchObject({ reporter_name: '测试操作员', description: '测试项目上报' });
    expect(report).not.toHaveProperty('project_name');
    reportsSubmitted++;
    await route.fulfill({ status: 201, json: { id: 81 } });
  });
  const newEditor = await context.newPage();
  await newEditor.goto(`${base}/editor.html`);
  await newEditor.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#canvas')!;
    canvas.width = canvas.height = 50;
    canvas.getContext('2d')!.fillRect(0, 0, 50, 50);
    document.querySelector('#canvasStack')!.classList.remove('loading');
  });
  await newEditor.locator('[name=description]').fill('测试项目上报');
  await newEditor.locator('#submitReport').click();
  await expect.poll(() => reportsSubmitted).toBe(1);

  const stored = await serviceWorker.evaluate(() => chrome.storage.local.get());
  expect(JSON.stringify(stored)).not.toContain(customerToken);
  expect(JSON.stringify(stored)).not.toContain(testerToken);
});
