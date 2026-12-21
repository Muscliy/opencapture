import { test, expect } from './fixtures';
test('Chinese minimal popup, first authorization, existing settings and correct capture types', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(page.locator('[data-type=bug]')).toHaveText('问题截图');
  await expect(page.locator('[data-type=request]')).toHaveText('需求截图');
  await expect(page.getByText('Sign in', { exact: true })).toHaveCount(0);
  await expect(page.locator('details').first()).not.toHaveAttribute('open', '');
  await page.locator('summary').first().click();
  await expect(page.locator('[name=captureMode]')).toHaveValue('visible');
  await expect(page.locator('#authorization')).toHaveAttribute('open', '');
  for (const [name, value] of Object.entries({ server:'https://example.test', projectCode:'existing-code', reporterName:'测试操作员', token:'temporary-test-only' })) await page.locator(`[name=${name}]`).fill(value);
  await page.getByRole('button', { name:'保存', exact:true }).click();
  await expect(page.locator('output')).toHaveText('设置已保存');
  await page.evaluate(async()=>{const stored=await chrome.storage.local.get('bugtagsSettings');await chrome.storage.local.set({bugtagsSettings:{...stored.bugtagsSettings,projectName:'旧名称仅兼容保留'}});});
  await page.reload();
  await page.locator('summary').first().click();
  await expect(page.locator('[name=projectCode]')).toHaveValue('existing-code');
  await expect(page.locator('[name=projectName]')).toHaveCount(0);
  await expect(page.locator('[name=token]')).toHaveValue('');
  await expect(page.locator('#authorization')).not.toHaveAttribute('open', '');
  for (const type of ['bug', 'request']) {
    await page.evaluate(() => { chrome.runtime.sendMessage = async message => { (window as unknown as { lastCapture: unknown }).lastCapture=message; return { ok:false }; }; });
    await page.locator(`[data-type=${type}]`).click();
    await expect.poll(() => page.evaluate(async () => (await chrome.storage.session.get('bugtagsReportType')).bugtagsReportType)).toBe(type);
    expect(await page.evaluate(() => (window as unknown as {lastCapture:unknown}).lastCapture)).toEqual({action:'captureVisible',detached:true});
  }
});
test('editor has no configuration fields and directs first use to settings', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/editor.html`);
  await expect(page).toHaveTitle('泰源合 Clipper');
  await expect(page.locator('[name=server],[name=projectCode],[name=reporterName],[name=token],[name=reportType]')).toHaveCount(0);
  await page.locator('[name=description]').fill('测试描述');
  await page.locator('#submitReport').click();
  await expect(page.locator('#bugtagsStatus')).toHaveText('请先完成设置与授权');
  await expect(page.locator('#openBugtagsSettings')).toBeVisible();
  await expect(page.locator('[name=description]')).toBeVisible();
  await expect(page.locator('#bugtags button')).toHaveCount(1);
});
test('both buttons block missing or invalid saved configuration before any capture', async ({ context, extensionId }) => {
  const page=await context.newPage();await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await page.evaluate(()=>{ (window as unknown as {calls:number}).calls=0; chrome.runtime.sendMessage=async()=>{(window as unknown as {calls:number}).calls++;return {ok:true}};window.close=()=>{}; });
  for (const missing of ['server','projectCode','reporterName','token']) {
    await page.evaluate(async key=>{ const settings:Record<string,string>={server:'https://example.test',projectCode:'project',reporterName:'操作员'}; delete settings[key];await chrome.storage.local.set({bugtagsSettings:settings});await chrome.storage.session.set({bugtagsToken:key==='token'?'':'test-token'}); },missing);
    for (const type of ['bug','request']) {await page.locator(`[data-type=${type}]`).click();await expect(page.locator('output')).toContainText('请先填写有效的');expect(await page.evaluate(()=>(window as unknown as {calls:number}).calls)).toBe(0);}
  }
  await page.evaluate(async()=>{await chrome.storage.local.set({bugtagsSettings:{server:'http://insecure.example',projectCode:'project',reporterName:'操作员'}});await chrome.storage.session.set({bugtagsToken:'test-token'});});
  for(const type of ['bug','request']){await page.locator(`[data-type=${type}]`).click();await expect(page.locator('output')).toContainText('服务器');}
  expect(await page.evaluate(()=>(window as unknown as {calls:number}).calls)).toBe(0);
});
