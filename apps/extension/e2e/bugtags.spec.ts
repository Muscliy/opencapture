import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures";
for (const mode of ["selected", "full", "visible"]) for (const reportType of ["bug", "request"]) test(`capture ${mode} and annotate ${reportType}, with separate confirmation and description`, async ({ context, serviceWorker }) => {
  await serviceWorker.evaluate(async type => { await chrome.storage.session.set({ bugtagsReportType: type }); }, reportType);
  const page = await context.newPage();
  await page.goto("http://localhost:8934/ruler-3000.html");
  await page.bringToFront();
  const tabInfo = await serviceWorker.evaluate(async (url) => { const tab=(await chrome.tabs.query({})).find(t=>t.url===url)!; return {tabId:tab.id!,windowId:tab.windowId}; }, page.url());
  if (mode === 'full') {
    await page.evaluate(() => window.scrollTo(0,350));
    await serviceWorker.evaluate(async ({tabId,windowId}) => {
      // @ts-expect-error test-only capture hook
      return globalThis.__test.captureFullPage(tabId,windowId);
    },tabInfo);
    expect(await page.evaluate(()=>window.scrollY)).toBe(350);
  } else if (mode === 'visible') {
    await serviceWorker.evaluate(async ({tabId,windowId}) => {
      // @ts-expect-error test-only capture hook
      return globalThis.__test.captureVisibleOnly(windowId,tabId);
    },tabInfo);
  } else {
  const capture = serviceWorker.evaluate(async ({tabId,windowId}) => {
    // @ts-expect-error test-only capture hook
    return globalThis.__test.captureSelectedArea(tabId,windowId);
  }, tabInfo);
  await page.waitForTimeout(250);
  await page.mouse.move(10,100); await page.mouse.down(); await page.mouse.move(510,400,{steps:5}); await page.mouse.up(); await page.keyboard.press('Enter');
  await capture;
  }
  const [editor] = await Promise.all([context.waitForEvent("page"),
    // @ts-expect-error test-only editor hook
    serviceWorker.evaluate(async () => globalThis.__test.openEditor())]);
  await expect(editor.locator("#canvasStack")).not.toHaveClass(/loading/);
  await expect(editor.locator("#canvasWrap textarea")).toHaveCount(0);
  if (mode === 'visible') {
    const viewport = await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
    const size = await editor.locator('#canvas').evaluate(element=>({width:(element as HTMLCanvasElement).width,height:(element as HTMLCanvasElement).height}));
    expect(size.height/size.width).toBeCloseTo(viewport.height/viewport.width,3);
    expect(size.height).toBeLessThan(3000*size.width/viewport.width);
  }
  if (mode === 'full') {
    const bottom = await editor.locator('#canvas').evaluate((element) => { const c=element as HTMLCanvasElement; return {height:c.height, pixel:[...c.getContext('2d')!.getImageData(c.width-20,c.height-40,1,1).data].slice(0,3)}; });
    expect(bottom.height).toBeGreaterThanOrEqual(3000);
    expect(bottom.pixel).toEqual([1,253,27]);
  }
  await editor.locator("#toolRect").click();
  const box = (await editor.locator("#canvas").boundingBox())!;
  await editor.mouse.move(box.x + 30, box.y + 30);
  await editor.mouse.down();
  await editor.mouse.move(box.x + 100, box.y + 80);
  await editor.mouse.up();
  await editor.keyboard.press("Enter");
  const live: Record<string, string> | null = process.env.BUGTAGS_LIVE_CREDENTIALS ? JSON.parse(readFileSync(process.env.BUGTAGS_LIVE_CREDENTIALS, "utf8")) : null;
  // Isolate the network permission dialog from this deterministic UI test.
  if (!live) await editor.evaluate(() => { chrome.permissions.request = async () => true; });
  const bodies: Buffer[] = [];
  if (!live) await context.route("https://bugtags.example.test/**", async route => {
    if (route.request().url().endsWith('/assignees')) { await route.fulfill({status:404,json:{error:'not_found'}}); return; }
    bodies.push(route.request().postDataBuffer()!);
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(bodies.length === 1 ? { screenshot_ref: "a".repeat(32) } : { id: 23 }) });
  });
  const settings = live || { server: "https://bugtags.example.test", projectCode: "demo", projectName: "项目", reporterName: "测试", token: "local-test-only" };
  await editor.evaluate(async values => { const { token, ...config } = values; await chrome.storage.local.set({ bugtagsSettings: config }); await chrome.storage.session.set({ bugtagsToken: token || "" }); }, settings);
  await expect(editor.locator('[name="server"]')).toHaveCount(0);
  await expect(editor.getByRole('textbox', {name:'描述', exact:true})).toBeEditable();
  await expect(editor.locator('[name="description"]')).toHaveAttribute('placeholder','请输入描述');
  await expect(editor.getByText('描述',{exact:true})).toHaveCount(0);
  await editor.locator('#submitReport').click();
  await expect(editor.locator('#bugtagsStatus')).toHaveText('请填写描述');
  expect(bodies).toHaveLength(0);
  await expect(editor.locator('#bugtags button')).toHaveCount(1);
  await editor.locator('[name="description"]').fill('独立描述\n第二行');
  expect(bodies).toHaveLength(0);
  await editor.locator('button[type="submit"]').click();
  await expect.poll(() => editor.isClosed()).toBe(true);
  expect(await serviceWorker.evaluate(async url => (await chrome.tabs.query({active:true,currentWindow:true}))[0]?.url === url, page.url())).toBe(true);
  if (live) return;
  expect(bodies[0]!.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(JSON.parse(bodies[1]!.toString())).not.toHaveProperty("project_name");
  expect(JSON.parse(bodies[1]!.toString()).report_type).toBe(reportType);
  expect(JSON.parse(bodies[1]!.toString()).description).toBe("独立描述\n第二行");
  expect(await serviceWorker.evaluate(async () => JSON.stringify(await chrome.storage.local.get("bugtagsSettings")))).not.toContain("local-test-only");
});
