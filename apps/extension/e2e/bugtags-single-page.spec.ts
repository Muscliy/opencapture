import { test, expect } from './fixtures';
test('visible single-page description, required feedback, busy guard and idempotent retry', async ({ context, extensionId, serviceWorker }) => {
  await serviceWorker.evaluate(async () => {
    await chrome.storage.local.set({bugtagsSettings:{server:'https://single.example.test',projectCode:'test',reporterName:'测试'}});
    await chrome.storage.session.set({bugtagsToken:'synthetic-test-only',bugtagsReportType:'request'});
  });
  const source = await context.newPage();
  await source.goto('http://localhost:8934/ruler-3000.html');
  await source.bringToFront();
  const sourceId = await serviceWorker.evaluate(async () => (await chrome.tabs.query({active:true,currentWindow:true}))[0]!.id!);
  const [page] = await Promise.all([context.waitForEvent('page'), serviceWorker.evaluate(async ({sourceId,extensionId}) => { await chrome.tabs.create({url:`chrome-extension://${extensionId}/editor.html`, openerTabId:sourceId}); }, {sourceId,extensionId})]);
  await page.evaluate(()=>{const canvas=document.querySelector('#canvas') as HTMLCanvasElement;canvas.width=100;canvas.height=100;canvas.getContext('2d')!.fillRect(0,0,10,10);document.querySelector('#canvasStack')!.classList.remove('loading');(window as unknown as {permissions:number}).permissions=0;chrome.permissions.request=async()=>{(window as unknown as {permissions:number}).permissions++;return true};});
  const button=page.locator('#submitReport');
  await expect(button).toBeEnabled();
  await expect(page.getByRole('textbox',{name:'描述',exact:true})).toBeVisible();
  await expect(page.locator('[name=description]')).toHaveAttribute('placeholder','请输入描述');
  await expect(page.locator('#bugtags button[type="submit"]')).toHaveCount(1);
  expect(await button.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(22, 117, 209)');
  expect(await button.evaluate(el=>getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
  const bounds=await button.boundingBox();const inputBounds=await page.locator('[name=description]').boundingBox();
  expect(bounds!.x).toBe(inputBounds!.x);expect(bounds!.width).toBe(inputBounds!.width);
  await page.locator('#bugtags').screenshot({path:test.info().outputPath('description-and-submit.png')});
  await page.locator('[name=description]').focus();await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  expect(await button.evaluate(el=>getComputedStyle(el).outlineWidth)).toBe('3px');
  await button.hover();expect(await button.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(18, 99, 178)');
  expect(await button.evaluate(el=>getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
  await page.locator('[name=description]').fill('   ');await button.click();
  await expect(page.locator('#bugtagsStatus')).toHaveText('请填写描述');
  expect(await page.evaluate(()=>(window as unknown as {permissions:number}).permissions)).toBe(0);
  let uploads=0,reports=0;let release:()=>void=()=>{};
  await context.route('https://single.example.test/**',async route=>{
    if(route.request().url().endsWith('/screenshots')){uploads++;await route.fulfill({status:201,json:{screenshot_ref:'c'.repeat(32)}});return;}
    reports++;
    const payload=route.request().postDataJSON();expect(payload.report_type).toBe('request');expect(payload.description).toBe('合成描述');expect(payload).not.toHaveProperty('project_name');
    if(reports===1){await new Promise<void>(resolve=>{release=resolve});await route.fulfill({status:503,json:{error:'storage_unavailable'}});}else await route.fulfill({status:200,json:{id:42}});
  });
  await page.locator('[name=description]').fill('合成描述');await button.click();
  await expect.poll(()=>reports).toBe(1);
  await expect(button).toBeDisabled();await expect(button).toHaveText('正在上报…');
  expect(await button.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(160, 207, 255)');
  await expect(page.locator('[name=description]')).toBeDisabled();
  await page.evaluate(()=>{const form=document.querySelector('#bugtags') as HTMLFormElement;form.requestSubmit();form.requestSubmit();});
  expect(uploads).toBe(1);expect(reports).toBe(1);
  release();await expect(page.locator('#bugtagsStatus')).toContainText('503');
  await expect(button).toBeEnabled();await expect(page.locator('[name=description]')).toHaveValue('合成描述');
  await button.click();await expect.poll(()=>page.isClosed(),{timeout:20000}).toBe(true);
  expect(uploads).toBe(1);expect(reports).toBe(2);
  expect(await serviceWorker.evaluate(async id => (await chrome.tabs.get(id)).active, sourceId)).toBe(true);
});
test('closing an editor without submitting sends no upload',async({context,extensionId})=>{
  let requests=0;context.on('request',request=>{if(request.url().includes('/customer_bugtags/'))requests++});
  const page=await context.newPage();await page.goto(`chrome-extension://${extensionId}/editor.html`);
  await expect(page.locator('[name=description]')).toBeVisible();await page.locator('[name=description]').fill('取消此合成上报');await page.close();expect(requests).toBe(0);
});
