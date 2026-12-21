import { readFileSync } from "node:fs";
import { test, expect } from "./fixtures";
for (const reportType of ["bug", "request"]) test(`capture and annotate ${reportType}, with separate confirmation and description`, async ({ context, serviceWorker }) => {
  await serviceWorker.evaluate(async type => { await chrome.storage.session.set({ bugtagsReportType: type }); }, reportType);
  const page = await context.newPage();
  await page.goto("http://localhost:8934/ruler-3000.html");
  await page.bringToFront();
  const tabInfo = await serviceWorker.evaluate(async (url) => { const tab=(await chrome.tabs.query({})).find(t=>t.url===url)!; return {tabId:tab.id!,windowId:tab.windowId}; }, page.url());
  const capture = serviceWorker.evaluate(async ({tabId,windowId}) => {
    // @ts-expect-error test-only capture hook
    return globalThis.__test.captureSelectedArea(tabId,windowId);
  }, tabInfo);
  await page.waitForTimeout(250);
  await page.mouse.move(10,100); await page.mouse.down(); await page.mouse.move(510,400,{steps:5}); await page.mouse.up(); await page.keyboard.press('Enter');
  await capture;
  const [editor] = await Promise.all([context.waitForEvent("page"),
    // @ts-expect-error test-only editor hook
    serviceWorker.evaluate(async () => globalThis.__test.openEditor())]);
  await expect(editor.locator("#canvasStack")).not.toHaveClass(/loading/);
  await expect(editor.locator("#canvasWrap textarea")).toHaveCount(0);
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
    bodies.push(route.request().postDataBuffer()!);
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(bodies.length === 1 ? { screenshot_ref: "a".repeat(32) } : { id: 23 }) });
  });
  const settings = live || { server: "https://bugtags.example.test", projectCode: "demo", projectName: "项目", reporterName: "测试", token: "local-test-only" };
  await editor.evaluate(async values => { const { token, ...config } = values; await chrome.storage.local.set({ bugtagsSettings: config }); await chrome.storage.session.set({ bugtagsToken: token || "" }); }, settings);
  await expect(editor.locator('[name="server"]')).toHaveCount(0);
  await editor.locator('#continueReport').click();
  await editor.locator('[name="description"]').fill('独立描述\n第二行');
  await editor.locator('#cancelReport').click();
  expect(bodies).toHaveLength(0);
  await editor.locator('#continueReport').click();
  await editor.locator('button[type="submit"]').click();
  await expect(editor.locator("#bugtagsStatus")).toHaveText(live ? /^已提交 #\d+$/ : "已提交 #23");
  if (live) return;
  expect(bodies[0]!.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(JSON.parse(bodies[1]!.toString()).report_type).toBe(reportType);
  expect(JSON.parse(bodies[1]!.toString()).description).toBe("独立描述\n第二行");
  expect(await editor.evaluate(async () => JSON.stringify(await chrome.storage.local.get("bugtagsSettings")))).not.toContain("local-test-only");
});
