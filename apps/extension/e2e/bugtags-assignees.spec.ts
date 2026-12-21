import {test,expect} from './fixtures';
const server='https://assignee.example.test';
const owner={id:11,name:'合成负责人'},developer={id:22,name:'合成开发人员'};
async function setup(context:import('@playwright/test').BrowserContext,worker:import('@playwright/test').Worker,type='bug'){
 await context.addInitScript(()=>{if(typeof chrome!=='undefined'&&chrome.permissions){chrome.permissions.contains=async()=>true;chrome.permissions.request=async()=>true;}});
 await worker.evaluate(async({server,type})=>{await chrome.storage.local.set({bugtagsSettings:{server,projectCode:'alpha',reporterName:'合成填报人'}});await chrome.storage.session.set({bugtagsToken:'synthetic-only',bugtagsReportType:type});},{server,type});
}
async function editor(context:import('@playwright/test').BrowserContext,id:string){
 const page=await context.newPage();await page.goto(`chrome-extension://${id}/editor.html`);
  // These cases exercise assignment/JSON/retry semantics. Native large-image
  // encoding and pixel coordinates have their own sidebar/capture regressions.
  await page.evaluate(()=>{const c=document.querySelector('#canvas') as HTMLCanvasElement;c.width=100;c.height=100;c.getContext('2d')!.fillRect(0,0,10,10);document.querySelector('#canvasStack')!.classList.remove('loading');});
 return page;
}
for(const type of ['bug','request'])for(const manual of [false,true])test(`${type} ${manual?'explicit developer':'default owner'} keeps reporter and retry payload`,async({context,serviceWorker,extensionId})=>{
 await setup(context,serviceWorker,type);let uploads=0;const bodies:Record<string,unknown>[]=[];
 await context.route(`${server}/**`,async route=>{
  if(route.request().url().endsWith('/assignees')){expect(route.request().headers().authorization).toBe('Bearer synthetic-only');await route.fulfill({json:{assignees:[developer,owner],default_assignee_id:11}});return;}
  if(route.request().url().endsWith('/screenshots')){uploads++;await route.fulfill({json:{screenshot_ref:'e'.repeat(32)}});return;}
  bodies.push(route.request().postDataJSON());await route.fulfill(bodies.length===1?{status:503,json:{error:'storage_unavailable'}}:{json:{id:41}});
 });
 const page=await editor(context,extensionId);await expect(page.locator('[name=assignee] option').first()).toHaveText('项目负责人：合成负责人（默认）');
 await expect(page.locator('[name=assignee]')).toHaveValue('');if(manual)await page.locator('[name=assignee]').selectOption('22');
 await page.locator('[name=description]').fill('合成描述');await page.locator('#submitReport').click();await expect(page.locator('#bugtagsStatus')).toContainText('503');
 await expect(page.locator('[name=assignee]')).toHaveValue(manual?'22':'');await page.locator('#submitReport').click();await expect(page.locator('#bugtagsStatus')).toHaveText('已提交 #41');
 expect(uploads).toBe(1);expect(bodies).toHaveLength(2);expect(bodies[0]).toEqual(bodies[1]);expect(bodies[0]).toMatchObject({report_type:type,reporter_name:'合成填报人',description:'合成描述'});
 if(manual)expect(bodies[0]!.assignee_id).toBe(22);else expect(bodies[0]).not.toHaveProperty('assignee_id');
});
test('422 refreshes candidates and requires an explicit new choice, never silently defaults',async({context,serviceWorker,extensionId})=>{
 await setup(context,serviceWorker);let invalid=false,reports=0;
 await context.route(`${server}/**`,async route=>{
  if(route.request().url().endsWith('/assignees')){await route.fulfill({json:{assignees:invalid?[owner]:[developer,owner],default_assignee_id:11}});return;}
  if(route.request().url().endsWith('/screenshots')){await route.fulfill({json:{screenshot_ref:'f'.repeat(32)}});return;}
  reports++;if(!invalid){invalid=true;await route.fulfill({status:422,json:{error:'invalid_assignee'}});}else{expect(route.request().postDataJSON()).not.toHaveProperty('assignee_id');await route.fulfill({json:{id:42}});}
 });
 const page=await editor(context,extensionId);await expect(page.locator('[name=assignee]')).toBeEnabled();await page.locator('[name=assignee]').selectOption('22');await page.locator('[name=description]').fill('合成描述');await page.locator('#submitReport').click();
 await expect(page.locator('#bugtagsStatus')).toHaveText('经办人已不可用，请重新选择');await expect(page.locator('[name=assignee]')).toHaveValue('invalid');await page.locator('#submitReport').click();await expect(page.locator('#bugtagsStatus')).toContainText('重新加载并选择');expect(reports).toBe(1);
 await page.locator('[name=assignee]').selectOption('');await page.locator('#submitReport').click();await expect(page.locator('#bugtagsStatus')).toHaveText('已提交 #42');expect(reports).toBe(2);
});
test('project, server and authorization changes clear selection and discard stale candidates',async({context,serviceWorker,extensionId})=>{
 await setup(context,serviceWorker);let release:()=>void=()=>{},pending=false;
 await context.route(`${server}/**/assignees`,async route=>{
  if(route.request().url().includes('/alpha/')){pending=true;await new Promise<void>(resolve=>{release=resolve});await route.fulfill({json:{assignees:[developer,owner],default_assignee_id:11}});}
  else await route.fulfill({json:{assignees:[{id:33,name:'乙项目负责人'}],default_assignee_id:33}});
 });
 const page=await editor(context,extensionId);await expect.poll(()=>pending).toBe(true);
 await serviceWorker.evaluate(async()=>{await chrome.storage.local.set({bugtagsSettings:{server:'https://assignee.example.test',projectCode:'beta',reporterName:'合成填报人'}});});
 await expect(page.locator('[name=assignee] option').first()).toHaveText('项目负责人：乙项目负责人（默认）');const late=page.waitForResponse(r=>r.url().includes('/alpha/assignees'));release();await(await late).finished();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));await expect(page.locator('[name=assignee] option[value="22"]')).toHaveCount(0);
 await page.locator('[name=assignee]').selectOption('33');await serviceWorker.evaluate(async()=>{await chrome.storage.session.set({bugtagsToken:'changed-synthetic'});});await expect(page.locator('[name=assignee]')).toHaveValue('');
 await page.locator('[name=assignee]').selectOption('33');await serviceWorker.evaluate(async()=>{await chrome.storage.local.set({bugtagsSettings:{server:'https://new.example.test',projectCode:'beta',reporterName:'合成填报人'}});});await expect(page.locator('[name=assignee]')).toHaveValue('');await expect(page.locator('[name=assignee] option[value="33"]')).toHaveCount(0);
});
for(const status of [404,401,500])test(`candidate ${status} allows only unselected default`,async({context,serviceWorker,extensionId})=>{
 await setup(context,serviceWorker);let reports=0;
 await context.route(`${server}/**`,async route=>{if(route.request().url().endsWith('/assignees'))await route.fulfill({status,json:{error:'unavailable'}});else if(route.request().url().endsWith('/screenshots'))await route.fulfill({json:{screenshot_ref:'a'.repeat(32)}});else{reports++;expect(route.request().postDataJSON()).not.toHaveProperty('assignee_id');await route.fulfill({json:{id:43}});}});
 const page=await editor(context,extensionId);await expect(page.locator('#assigneeStatus')).toContainText(status===404?'暂不支持':status===401?'项目或授权无效':'加载失败');await page.locator('[name=description]').fill('合成描述');await page.locator('#submitReport').click();await expect(page.locator('#bugtagsStatus')).toHaveText('已提交 #43');expect(reports).toBe(1);
});
test('empty candidates have no guessed owner and denied loading makes no API request',async({context,serviceWorker,extensionId})=>{
 await setup(context,serviceWorker);await context.route(`${server}/**/assignees`,route=>route.fulfill({json:{assignees:[],default_assignee_id:null}}));
 const page=await editor(context,extensionId);await expect(page.locator('[name=assignee] option')).toHaveText(['项目负责人（默认）']);await expect(page.locator('#assigneeStatus')).toContainText('暂无可选开发人员');
 await page.evaluate(()=>{chrome.permissions.contains=async()=>false;chrome.permissions.request=async()=>false;});let calls=0;page.on('request',()=>calls++);await serviceWorker.evaluate(async()=>{await chrome.storage.session.set({bugtagsToken:'another-synthetic'});});await expect(page.locator('#assigneeStatus')).toContainText('未加载');await page.locator('#reloadAssignees').click();await expect(page.locator('#assigneeStatus')).toContainText('未加载');expect(calls).toBe(0);
});
test('project_not_found is a project authorization warning rather than old-interface detection',async({context,serviceWorker,extensionId})=>{
 await setup(context,serviceWorker);await context.route(`${server}/**/assignees`,route=>route.fulfill({status:404,json:{error:'project_not_found'}}));const page=await editor(context,extensionId);await expect(page.locator('#assigneeStatus')).toContainText('项目或授权无效');await expect(page.locator('#assigneeStatus')).not.toContainText('暂不支持');
});
test('failed candidate refresh never silently replaces an explicit selection with default',async({context,serviceWorker,extensionId})=>{
 await setup(context,serviceWorker);let fail=false,reports=0;await context.route(`${server}/**`,route=>{if(route.request().url().endsWith('/assignees'))return fail?route.fulfill({status:500,json:{error:'unavailable'}}):route.fulfill({json:{assignees:[owner,developer],default_assignee_id:11}});reports++;return route.fulfill({json:{id:1}});});const page=await editor(context,extensionId);await expect(page.locator('[name=assignee]')).toBeEnabled();await page.locator('[name=assignee]').selectOption('22');fail=true;await page.locator('#reloadAssignees').click();await expect(page.locator('#assigneeStatus')).toContainText('重新选择后上报');await page.locator('[name=description]').fill('不误派');await page.locator('#submitReport').click();await expect(page.locator('#bugtagsStatus')).toContainText('重新加载并选择');expect(reports).toBe(0);
});
test('configuration change during upload prevents the old selection from creating a report',async({context,serviceWorker,extensionId})=>{
 await setup(context,serviceWorker);let release:()=>void=()=>{},uploading=false,reports=0;
 await context.route(`${server}/**`,async route=>{if(route.request().url().endsWith('/assignees')){await route.fulfill({json:{assignees:[owner,developer],default_assignee_id:11}});return;}if(route.request().url().endsWith('/screenshots')){uploading=true;await new Promise<void>(resolve=>{release=resolve});await route.fulfill({json:{screenshot_ref:'e'.repeat(32)}});return;}reports++;await route.fulfill({json:{id:99}});});
 const page=await editor(context,extensionId);await expect(page.locator('[name=assignee]')).toBeEnabled();await page.locator('[name=assignee]').selectOption('22');await page.locator('[name=description]').fill('配置切换保护');await page.locator('#submitReport').click();await expect.poll(()=>uploading).toBe(true);
 await serviceWorker.evaluate(async()=>{await chrome.storage.local.set({bugtagsSettings:{server:'https://assignee.example.test',projectCode:'new-project',reporterName:'合成填报人'}});});await expect(page.locator('[name=assignee]')).toHaveValue('');release();await expect(page.locator('#bugtagsStatus')).toContainText('项目或授权已改变');expect(reports).toBe(0);await expect(page.locator('[name=description]')).toHaveValue('配置切换保护');
});
