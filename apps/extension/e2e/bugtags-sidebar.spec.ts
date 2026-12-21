import {test,expect} from './fixtures';
test('300px non-overlapping report column preserves native pixels through fit, zoom, scroll and narrow reflow',async({context,extensionId,serviceWorker})=>{
 await serviceWorker.evaluate(async()=>{await chrome.storage.local.set({bugtagsSettings:{server:'https://sidebar.example.test',projectCode:'synthetic',reporterName:'合成'}});await chrome.storage.session.set({bugtagsToken:'synthetic-only'});});
 const page=await context.newPage();await page.setViewportSize({width:1280,height:850});await page.goto(`chrome-extension://${extensionId}/editor.html`);
 await page.evaluate(()=>{const c=document.querySelector('#canvas') as HTMLCanvasElement;c.width=1600;c.height=3000;const ctx=c.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='#01fd1b';ctx.fillRect(0,2980,1600,20);document.querySelector('#canvasStack')!.classList.remove('loading');chrome.permissions.request=async()=>true;});
 async function noOverlap(side:boolean){
  const wrap=(await page.locator('#canvasWrap').boundingBox())!,panel=(await page.locator('#bugtags').boundingBox())!;
  if(side){expect(panel.width).toBe(300);expect(wrap.x+wrap.width).toBeLessThanOrEqual(panel.x+.5);}
  else expect(wrap.y+wrap.height).toBeLessThanOrEqual(panel.y+.5);
  expect(panel.x).toBeGreaterThanOrEqual(0);expect(panel.y+panel.height).toBeLessThanOrEqual((page.viewportSize()?.height??0)+1);
 }
 await noOverlap(true);
 async function draw(x:number,y:number,commit=true){
  await page.locator('#toolRect').click();const box=(await page.locator('#canvas').boundingBox())!;const scale=box.width/1600;
  await page.mouse.move(box.x+x*scale,box.y+y*scale);await page.mouse.down();await page.mouse.move(box.x+(x+120)*scale,box.y+(y+80)*scale);await page.mouse.up();if(commit)await page.keyboard.press('Enter');
 }
 await draw(100,100);
 await page.locator('#zoomLevel').click();await page.locator('#canvasWrap').evaluate(el=>{el.scrollTop=350;el.scrollLeft=40;});await draw(140,450);
 await page.locator('#zoomFit').click();await page.locator('#canvasWrap').evaluate(el=>{el.scrollTop=0;el.scrollLeft=0;});await draw(350,220,false);
 await page.setViewportSize({width:520,height:780});await noOverlap(false);
 await expect.poll(()=>page.evaluate(()=>{const base=document.querySelector('#canvas') as HTMLCanvasElement,preview=document.querySelector('#previewCanvas') as HTMLCanvasElement;const x=Math.round(410*preview.width/base.width),y=Math.round(220*preview.height/base.height);const pixels=preview.getContext('2d')!.getImageData(x-2,y-2,5,5).data;return Array.from(pixels).some((value,index)=>index%4===3&&value>0);})).toBe(true);
 await page.keyboard.press('Enter');
 await page.locator('#submitReport').scrollIntoViewIfNeeded();await expect(page.locator('#submitReport')).toBeVisible();
 await page.locator('#editorWorkspace').screenshot({path:test.info().outputPath('sidebar-narrow.png')});
 await expect.poll(()=>page.locator('#previewCanvas').evaluate(el=>el.clientWidth)).toBe(await page.locator('#canvas').evaluate(el=>el.clientWidth));
 await page.setViewportSize({width:1440,height:900});await noOverlap(true);
 let uploaded:Buffer|undefined;
 await context.route('https://sidebar.example.test/**',async route=>{if(route.request().url().endsWith('/screenshots')){uploaded=route.request().postDataBuffer()!;await route.fulfill({json:{screenshot_ref:'b'.repeat(32)}});}else await route.fulfill({json:{id:55}});});
 // Native 4.8M-pixel encoding can exceed Playwright's default 5s on a busy headed desktop.
 await page.locator('[name=description]').fill('大图侧栏合成');await page.locator('#submitReport').click();await expect(page.locator('#bugtagsStatus')).toHaveText('已提交 #55',{timeout:20000});
 const pixels=await page.evaluate(async bytes=>{const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));const c=new OffscreenCanvas(bitmap.width,bitmap.height),ctx=c.getContext('2d')!;ctx.drawImage(bitmap,0,0);const pixel=(x:number,y:number)=>Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3);return{width:bitmap.width,height:bitmap.height,first:pixel(150,100),second:pixel(200,450),bottom:pixel(1500,2990)};},Array.from(uploaded!));
 expect(pixels).toEqual({width:1600,height:3000,first:[255,59,48],second:[255,59,48],bottom:[1,253,27]});
 await page.evaluate(()=>{chrome.downloads.download=async options=>{const bitmap=await createImageBitmap(await(await fetch(options.url)).blob());(window as unknown as {exportSize:number[]}).exportSize=[bitmap.width,bitmap.height];return 999;};(document.querySelector('#downloadPng') as HTMLButtonElement).click();});
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {exportSize:number[]}).exportSize)).toEqual([1600,3000]);
 await page.locator('#editorWorkspace').screenshot({path:test.info().outputPath('sidebar-wide.png')});
});
