import { test, expect } from './fixtures';
test('mouse and keyboard open the packaged settings tab, save settings and retain authorization',async({context,extensionId})=>{
  const popup=await context.newPage();await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.evaluate(()=>{chrome.runtime.openOptionsPage=async()=>{throw new Error('Could not create an options page')};});
  await expect(popup.getByRole('button',{name:'问题截图'})).toBeVisible();await expect(popup.getByRole('button',{name:'需求截图'})).toBeVisible();await expect(popup.locator('form,details,input,select')).toHaveCount(0);
  await expect(popup.getByText('基于 OpenCapture · AGPL-3.0-or-later')).toBeVisible();
  const [options]=await Promise.all([context.waitForEvent('page'),popup.getByRole('button',{name:'设置',exact:true}).click()]);
  await options.waitForLoadState();await expect(options).toHaveURL(`chrome-extension://${extensionId}/options.html`);
  expect(await options.evaluate(async()=>(await chrome.tabs.getCurrent())!.active)).toBe(true);
  const manifest=await options.evaluate(()=>chrome.runtime.getManifest());expect(manifest.options_ui).toEqual({page:'options.html',open_in_tab:true});
  await expect(options.locator('[name=captureMode]')).toHaveValue('visible');await expect(options.locator('#authorization')).toHaveAttribute('open','');
  for(const [name,value] of Object.entries({server:'https://example.test',projectCode:'old-project',reporterName:'原操作员',token:'temporary-test-only'}))await options.locator(`[name=${name}]`).fill(value);
  await options.getByRole('button',{name:'保存',exact:true}).click();await expect(options.locator('output')).toHaveText('设置已保存');await options.close();
  await popup.bringToFront();await popup.getByRole('button',{name:'设置',exact:true}).focus();
  const [reopened]=await Promise.all([context.waitForEvent('page'),popup.keyboard.press('Enter')]);await reopened.waitForLoadState();
  await expect(reopened).toHaveURL(`chrome-extension://${extensionId}/options.html`);await expect(reopened.locator('[name=projectCode]')).toHaveValue('old-project');await expect(reopened.locator('[name=reporterName]')).toHaveValue('原操作员');await expect(reopened.locator('[name=token]')).toHaveValue('');await expect(reopened.locator('#authorization')).not.toHaveAttribute('open','');
  for(const type of ['bug','request']){await popup.evaluate(()=>{chrome.runtime.sendMessage=async message=>{(window as unknown as {last:unknown}).last=message;return {ok:false}}});await popup.locator(`[data-type=${type}]`).click();await expect.poll(()=>popup.evaluate(async()=>(await chrome.storage.session.get('bugtagsReportType')).bugtagsReportType)).toBe(type);expect(await popup.evaluate(()=>(window as unknown as {last:unknown}).last)).toEqual({action:'captureVisible',detached:true});}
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
  await page.evaluate(()=>{ (window as unknown as {calls:number}).calls=0; chrome.tabs.create=async()=>({id:999} as chrome.tabs.Tab);chrome.runtime.sendMessage=async()=>{(window as unknown as {calls:number}).calls++;return {ok:true}};window.close=()=>{}; });
  for (const missing of ['server','projectCode','reporterName','token']) {
    await page.evaluate(async key=>{ const settings:Record<string,string>={server:'https://example.test',projectCode:'project',reporterName:'操作员'}; delete settings[key];await chrome.storage.local.set({bugtagsSettings:settings});await chrome.storage.session.set({bugtagsToken:key==='token'?'':'test-token'}); },missing);
    for (const type of ['bug','request']) {await page.locator(`[data-type=${type}]`).click();await expect(page.locator('output')).toContainText('请先填写有效的');expect(await page.evaluate(()=>(window as unknown as {calls:number}).calls)).toBe(0);}
  }
  await page.evaluate(async()=>{await chrome.storage.local.set({bugtagsSettings:{server:'http://insecure.example',projectCode:'project',reporterName:'操作员'}});await chrome.storage.session.set({bugtagsToken:'test-token'});});
  for(const type of ['bug','request']){await page.locator(`[data-type=${type}]`).click();await expect(page.locator('output')).toContainText('服务器');}
  expect(await page.evaluate(()=>(window as unknown as {calls:number}).calls)).toBe(0);
});
test('missing configuration guides directly to registered Options without capture',async({context,extensionId})=>{
  const popup=await context.newPage();await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.evaluate(()=>{(window as unknown as {calls:number}).calls=0;chrome.runtime.sendMessage=async()=>{(window as unknown as {calls:number}).calls++;return {ok:true}}});
  const [options]=await Promise.all([context.waitForEvent('page'),popup.getByRole('button',{name:'问题截图',exact:true}).click()]);await options.waitForLoadState();
  await expect(options).toHaveURL(`chrome-extension://${extensionId}/options.html`);expect(await popup.evaluate(()=>(window as unknown as {calls:number}).calls)).toBe(0);
  await expect(options.locator('[name=server]')).toHaveValue('');
});
test('settings open failures stay visible in popup and editor without unhandled rejection',async({context,extensionId})=>{
  const errors:string[]=[];
  const popup=await context.newPage();popup.on('pageerror',error=>errors.push(error.message));await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await popup.evaluate(()=>{chrome.tabs.create=async()=>{throw new Error('tab unavailable')};});
  await popup.getByRole('button',{name:'设置',exact:true}).click();await expect(popup.locator('output')).toHaveText('无法打开设置，请重新加载扩展后重试');
  await popup.getByRole('button',{name:'问题截图',exact:true}).click();await expect(popup.locator('output')).toHaveText('无法打开设置，请重新加载扩展后重试');
  const editor=await context.newPage();editor.on('pageerror',error=>errors.push(error.message));await editor.goto(`chrome-extension://${extensionId}/editor.html`);await editor.locator('[name=description]').fill('合成描述');await editor.locator('#submitReport').click();await expect(editor.locator('#openBugtagsSettings')).toBeVisible();
  await editor.evaluate(()=>{chrome.tabs.create=async()=>{throw new Error('tab unavailable')};});await editor.locator('#openBugtagsSettings').click();await expect(editor.locator('#bugtagsStatus')).toHaveText('无法打开设置，请重新加载扩展后重试');expect(errors).toEqual([]);
});
