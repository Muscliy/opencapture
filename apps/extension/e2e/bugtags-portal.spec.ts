import {test,expect} from './fixtures';
test('optional portal setting persists, validates, clears and opens only on deliberate action',async({context,extensionId,serviceWorker})=>{
 await serviceWorker.evaluate(async()=>{await chrome.storage.local.set({bugtagsSettings:{server:'https://example.test',projectCode:'old-code',reporterName:'原操作员'}});await chrome.storage.session.set({bugtagsToken:'synthetic-only'});});
 const popup=await context.newPage();await popup.goto(`chrome-extension://${extensionId}/popup.html`);
 const portal=popup.getByRole('button',{name:'进入门户',exact:true});await expect(portal).toBeHidden();
 const [options]=await Promise.all([context.waitForEvent('page'),popup.getByRole('button',{name:'设置',exact:true}).click()]);await options.waitForLoadState();
 const input=options.getByRole('textbox',{name:'门户链接',exact:true});await expect(input).toHaveValue('');
 let accesses=0;await context.route('http://127.0.0.1:18903/**',async route=>{accesses++;await route.fulfill({contentType:'text/html',body:'<title>Synthetic portal</title><h1>Synthetic portal</h1>'});});
 const save=async(value:string)=>{await input.fill(value);await options.getByRole('button',{name:'保存',exact:true}).click();await expect.poll(()=>options.evaluate(async()=>(await chrome.storage.local.get('bugtagsSettings')).bugtagsSettings.portalUrl)).toBe(value);};
 for(const url of ['https://example.test/customer','http://localhost:18903/portal','http://127.0.0.1:18903/portal?from=manual#section']){await save(url);await options.reload();await expect(input).toHaveValue(url);}
 expect(accesses).toBe(0);await expect(portal).toBeVisible();
 const box=(await portal.boundingBox())!,capture=(await popup.getByRole('button',{name:'需求截图'}).boundingBox())!,footer=(await popup.locator('footer').boundingBox())!;
 expect(box.y).toBeGreaterThan(capture.y+capture.height);expect(box.y+box.height).toBeLessThan(footer.y);
 expect(await portal.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgb(15, 102, 100)');expect(await portal.evaluate(el=>getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
 await popup.bringToFront();await portal.focus();
 const [opened]=await Promise.all([context.waitForEvent('page'),popup.keyboard.press('Enter')]);await opened.waitForLoadState();
 await expect(opened).toHaveURL('http://127.0.0.1:18903/portal?from=manual#section');await expect(opened.locator('h1')).toHaveText('Synthetic portal');expect(accesses).toBe(1);await opened.close();
 await input.fill('javascript:alert(1)');await options.getByRole('button',{name:'保存',exact:true}).click();await expect(options.locator('output')).toHaveText('门户链接须为有效的绝对 HTTP(S) 地址，或留空');
 await save('');await options.reload();await expect(input).toHaveValue('');await expect(portal).toBeHidden();
 await expect(options.locator('[name=projectCode]')).toHaveValue('old-code');await expect(options.locator('[name=reporterName]')).toHaveValue('原操作员');await expect(options.locator('[name=token]')).toHaveValue('');
 await serviceWorker.evaluate(async()=>{const {bugtagsSettings}=await chrome.storage.local.get('bugtagsSettings');await chrome.storage.local.set({bugtagsSettings:{...bugtagsSettings,portalUrl:'ftp://invalid.example'}});});await expect(portal).toBeHidden();
 expect(accesses).toBe(1);
});
