import {test,expect} from './fixtures';
test('always-visible entry packages the full Vue portal and ignores the old website URL',async({context,extensionId,serviceWorker})=>{
 await serviceWorker.evaluate(async()=>{await chrome.storage.local.set({bugtagsSettings:{portalUrl:'https://legacy.invalid/customer'}})});
 const external:string[]=[],errors:string[]=[];
 context.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())});
 const popup=await context.newPage();await popup.goto(`chrome-extension://${extensionId}/popup.html`);
 const entry=popup.getByRole('button',{name:'进入门户',exact:true});await expect(entry).toBeVisible();
 const [portal]=await Promise.all([context.waitForEvent('page'),entry.click()]);portal.on('pageerror',e=>errors.push(e.message));await portal.waitForLoadState();
 await expect(portal).toHaveURL(`chrome-extension://${extensionId}/portal/index.html#/`);
 expect(await portal.evaluate(async()=>Boolean((await chrome.tabs.getCurrent())?.active))).toBe(true);
 await expect(portal.getByRole('heading',{name:'配置服务器地址',exact:true})).toBeVisible();await expect(portal.locator('iframe')).toHaveCount(0);expect(external).toEqual([]);
 await portal.evaluate(()=>{chrome.runtime.openOptionsPage=async()=>{throw new Error('Old Options mechanism unavailable')};(window as unknown as {permissionCalls:unknown[]}).permissionCalls=[];chrome.permissions.request=async request=>{(window as unknown as {permissionCalls:unknown[]}).permissionCalls.push(request);return false};});
 const [options]=await Promise.all([context.waitForEvent('page'),portal.getByRole('button',{name:'打开扩展设置',exact:true}).click()]);await options.waitForLoadState();await expect(options).toHaveURL(`chrome-extension://${extensionId}/options.html`);await expect(options.locator('[name=portalUrl]')).toHaveValue('https://legacy.invalid/customer');
 for(const[name,value]of Object.entries({server:'https://api.example.test',projectCode:'synthetic',reporterName:'测试'}))await options.locator(`[name=${name}]`).fill(value);
 await options.getByRole('button',{name:'保存',exact:true}).click();await expect(portal.getByRole('heading',{name:'授权访问服务器',exact:true})).toBeVisible();expect(await portal.evaluate(()=>(window as unknown as {permissionCalls:unknown[]}).permissionCalls)).toEqual([]);expect(external).toEqual([]);
 await portal.getByRole('button',{name:'授权访问服务器',exact:true}).click();expect(await portal.evaluate(()=>(window as unknown as {permissionCalls:unknown[]}).permissionCalls)).toEqual([{origins:['https://api.example.test/*']}]);expect(external).toEqual([]);expect(errors).toEqual([]);
});

for (const projectCode of ['', '../invalid']) {
 test(`entry keeps the project form for missing or invalid project configuration: ${projectCode}`,async({context,extensionId,serviceWorker})=>{
  await serviceWorker.evaluate(async code=>{await chrome.storage.local.set({bugtagsSettings:{server:'https://portal-entry.example.test',projectCode:code}});},projectCode);
  await context.addInitScript(()=>{chrome.permissions.contains=async()=>true;});
  const external:string[]=[];
  context.on('request',request=>{if(/^https?:/.test(request.url()))external.push(request.url());});
  const popup=await context.newPage();await popup.goto(`chrome-extension://${extensionId}/popup.html`);
  const [portal]=await Promise.all([context.waitForEvent('page'),popup.getByRole('button',{name:'进入门户',exact:true}).click()]);
  await expect(portal).toHaveURL(`chrome-extension://${extensionId}/portal/index.html#/`);
  await expect(portal.getByRole('heading',{name:'进入项目门户',exact:true})).toBeVisible();
  await expect(portal.locator('#portal-project-code')).toHaveValue('');
  expect(external).toEqual([]);
 });
}
