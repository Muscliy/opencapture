import {test,expect} from './fixtures';
test('repository-built full portal uses packaged resources for login, two lists, details, screenshots and acceptance',async({context,extensionId,serviceWorker})=>{
 const origin='https://portal-repository.example.test',code='synthetic-project';
 await serviceWorker.evaluate(async ({server,projectCode})=>{await chrome.storage.local.set({bugtagsSettings:{server,portalUrl:'https://legacy.invalid',projectCode,reporterName:'合成截图填报人'}});await chrome.storage.session.set({bugtagsToken:'capture-only-synthetic'});},{server:origin,projectCode:code});
 await context.addInitScript(()=>{if(typeof chrome!=='undefined'&&chrome.permissions)chrome.permissions.contains=async()=>true;});
 const popup=await context.newPage();await popup.goto(`chrome-extension://${extensionId}/popup.html`);
 const [options]=await Promise.all([context.waitForEvent('page'),popup.getByRole('button',{name:'设置',exact:true}).click()]);await expect(options).toHaveURL(`chrome-extension://${extensionId}/options.html`);await expect(options.locator('[name=server]')).toHaveValue(origin);await expect(options.locator('[name=token]')).toHaveValue('');
 const png=Buffer.from(await popup.evaluate(async()=>{const canvas=new OffscreenCanvas(32,32);const ctx=canvas.getContext('2d')!;ctx.fillStyle='#409eff';ctx.fillRect(0,0,32,32);return Array.from(new Uint8Array(await(await canvas.convertToBlob({type:'image/png'})).arrayBuffer()));}));
 const project={code,name:'合成仓内项目'};let loggedIn=false,acceptances=0;const methods:string[]=[],errors:string[]=[],badAssets:string[]=[];
 const reports=[{id:701,report_type:'bug',title:'合成仓内问题',reporter_name:'合成填报人',status:'pending_acceptance',acceptance_status:'pending',assignee_name:'合成开发人员',created_at:'2026-12-17T11:00:00Z',updated_at:'2026-12-21T03:15:00Z',description:'合成问题描述',resolution:'合成处理结果',accepted_by_name:null as string|null,accepted_at:null as string|null},{id:702,report_type:'request',title:'合成仓内需求',reporter_name:'合成填报人',status:'pending_acceptance',acceptance_status:'pending',assignee_name:'合成开发人员',created_at:'2026-12-17T11:00:00Z',updated_at:'2026-12-21T03:15:00Z',description:'合成需求描述',resolution:'合成需求处理结果',accepted_by_name:null as string|null,accepted_at:null as string|null}];
 await context.route(`${origin}/customer_bugtags/portal/v1/**`,async route=>{
  const request=route.request(),path=new URL(request.url()).pathname,method=request.method();methods.push(`${method} ${path}`);expect(request.headers().authorization).toBeUndefined();
  expect(path.startsWith(`/customer_bugtags/portal/v1/projects/${code}/`)).toBe(true);
  if(path.endsWith('/session')){
   if(method==='POST'){expect(request.postDataJSON()).toEqual({access_key:'synthetic-portal-key'});loggedIn=true;await route.fulfill({json:{project,session:{expires_at:'2099-01-01T00:00:00Z'}}});}
   else if(method==='DELETE'){loggedIn=false;await route.fulfill({status:204});}
   else await route.fulfill(loggedIn?{json:{project,session:{expires_at:'2099-01-01T00:00:00Z'}}}:{status:401,json:{error:'session_required'}});
   return;
  }
  expect(loggedIn).toBe(true);
  if(path.endsWith('/reports')){await route.fulfill({json:{reports}});return;}
  const id=Number(path.match(/\/reports\/(\d+)/)?.[1]),report=reports.find(r=>r.id===id);expect(report).toBeDefined();
  if(path.endsWith('/screenshot')){await route.fulfill({contentType:'image/png',body:png});return;}
  if(path.endsWith('/acceptance')){expect(request.postDataJSON()).toEqual({acceptor_name:'合成验收人'});Object.assign(report!,{status:'closed',acceptance_status:'passed',accepted_by_name:'合成验收人',accepted_at:'2026-12-21T06:00:00Z'});acceptances++;}
  await route.fulfill({json:{report}});
 });
 context.on('response',response=>{if(response.url().startsWith(`chrome-extension://${extensionId}/portal/`)&&response.status()>=400)badAssets.push(response.url());});
 let [page]=await Promise.all([context.waitForEvent('page'),popup.getByRole('button',{name:'进入门户',exact:true}).click()]);page.on('pageerror',error=>errors.push(error.message));await expect(page).toHaveURL(`chrome-extension://${extensionId}/portal/index.html#/p/${code}`);await expect(page.locator('#portal-project-code')).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'输入项目访问密钥',exact:true})).toBeVisible();await page.locator('#portal-access-key').fill('synthetic-portal-key');await page.getByRole('button',{name:'进入门户',exact:true}).click();await expect(page.getByRole('heading',{name:'项目门户',exact:true})).toBeVisible();
 await page.close();
 const [reopened]=await Promise.all([context.waitForEvent('page'),popup.getByRole('button',{name:'进入门户',exact:true}).click()]);
 await expect(reopened).toHaveURL(`chrome-extension://${extensionId}/portal/index.html#/p/${code}`);
 await expect(reopened.getByRole('heading',{name:'项目门户',exact:true})).toBeVisible();
 expect(methods.filter(method=>method.startsWith('POST '))).toHaveLength(1);
 page=reopened;page.on('pageerror',error=>errors.push(error.message));
 const base=`chrome-extension://${extensionId}/portal/index.html#/p/${code}`;
 for(const report of reports){await page.goto(`${base}/${report.report_type==='bug'?'issues':'requests'}`);await page.locator(`a[href*="/reports/${report.id}"]`).first().click();await expect(page.getByRole('heading',{name:report.title,exact:true})).toBeVisible();const image=page.locator('.screenshot-panel__image');await expect(image).toBeVisible();await expect.poll(()=>image.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBe(32);await page.getByRole('button',{name:'验收通过',exact:true}).click();await page.locator('#acceptor-name').fill('合成验收人');await page.getByRole('button',{name:'确认验收通过',exact:true}).click();await expect(page.getByRole('heading',{name:'验收通过，记录已关闭',exact:true})).toBeVisible();}
 await page.reload();await expect(page.getByRole('heading',{name:'合成仓内需求',exact:true})).toBeVisible();await expect(page.locator('.acceptance-result')).toContainText('合成验收人');await page.getByRole('button',{name:'退出当前项目访问',exact:true}).click();await expect(page.getByRole('heading',{name:'输入项目访问密钥',exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:'输入项目访问密钥',exact:true})).toBeVisible();
 expect(acceptances).toBe(2);expect(methods.some(path=>path.startsWith('DELETE '))).toBe(true);expect(errors).toEqual([]);expect(badAssets).toEqual([]);await expect(page.locator('iframe')).toHaveCount(0);
});
