import { test, expect } from './fixtures';
test('legacy installations default to visible, persist all three modes and preserve configuration',async({context,extensionId,serviceWorker})=>{
  await serviceWorker.evaluate(async()=>{await chrome.storage.local.set({bugtagsSettings:{server:'https://example.test',projectCode:'old-project',reporterName:'原操作员',projectName:'旧名称'}});await chrome.storage.session.set({bugtagsToken:'synthetic-session-key'});});
  const page=await context.newPage();await page.goto(`chrome-extension://${extensionId}/options.html`);
  const popup=await context.newPage();await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(page.locator('[name=captureMode]')).toHaveValue('visible');
  expect(await page.locator('[name=captureMode] option').allTextContents()).toEqual(['整页','可见区域','自选区域（拖选）']);
  for(const [mode,action] of Object.entries({full:'captureFullPage',visible:'captureVisible',selected:'captureSelectedArea'})){
    await page.locator('[name=captureMode]').selectOption(mode);await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.locator('output')).toHaveText('设置已保存');
    await page.reload();
    await expect(page.locator('[name=captureMode]')).toHaveValue(mode);await expect(page.locator('[name=projectCode]')).toHaveValue('old-project');await expect(page.locator('[name=reporterName]')).toHaveValue('原操作员');await expect(page.locator('[name=token]')).toHaveValue('');
    expect(await page.evaluate(async () => {
      const { bugtagsSettings } = await chrome.storage.local.get('bugtagsSettings');
      const key = `bugtagsProjectToken:${bugtagsSettings.profileId}`;
      return (await chrome.storage.session.get(key))[key]?.token;
    })).toBe('synthetic-session-key');
    await popup.evaluate(()=>{chrome.runtime.sendMessage=async message=>{(window as unknown as {last:unknown}).last=message;return {ok:false}};});
    for(const type of ['bug','request']){await popup.locator(`[data-type=${type}]`).click();await expect.poll(()=>popup.evaluate(async()=>(await chrome.storage.session.get('bugtagsReportType')).bugtagsReportType)).toBe(type);expect(await popup.evaluate(()=>(window as unknown as {last:unknown}).last)).toEqual({action,detached:true});}
  }
});
test('cancelling real selection does not open an editor or upload',async({context,serviceWorker})=>{
  let uploads=0;context.on('request',request=>{if(request.url().includes('/customer_bugtags/'))uploads++;});
  const page=await context.newPage();await page.goto('http://localhost:8934/ruler-3000.html');await page.bringToFront();
  const pages=context.pages().length;
  const result=serviceWorker.evaluate(async()=>{
    // @ts-expect-error test-only hook using real popup handler
    return globalThis.__test.captureSelectedViaHandleRequest();
  });
  await page.waitForTimeout(250);await page.keyboard.press('Escape');
  expect(await result).toMatchObject({ok:true,cancelled:true});expect(context.pages()).toHaveLength(pages);expect(uploads).toBe(0);
});
