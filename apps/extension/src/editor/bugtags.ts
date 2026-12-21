// SPDX-License-Identifier: AGPL-3.0-or-later
import { serverOrigin, submitReport, type ScreenshotRetry, type ReportSettings } from "./bugtags-api";

export function installBugtags(capture: () => Promise<{ png: Uint8Array; width: number; height: number }>): void {
  const retry: ScreenshotRetry = {};
  const form = document.getElementById("bugtags") as HTMLFormElement;
  const status = document.getElementById("bugtagsStatus")!;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  void chrome.storage.local.get("bugtagsSettings").then((stored) => {
    const settings = stored.bugtagsSettings as ReportSettings | undefined;
    if (settings) for (const key of ["server", "projectCode", "projectName", "reporterName"] as const) field(key).value = settings[key] || "";
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const button = form.querySelector("button")!;
    button.disabled = true;
    // Request permission synchronously from the user gesture, before any await.
    let origin: string;
    try { origin = serverOrigin(field("server").value.trim()); }
    catch (error) { status.textContent = (error as Error).message; button.disabled = false; return; }
    const permission = chrome.permissions.request({ origins: [`${origin}/*`] });
    void (async () => {
      try {
        if (!await permission) throw new Error("需要允许连接上报服务");
        const settings: ReportSettings = { server: origin, projectCode: field("projectCode").value.trim(), projectName: field("projectName").value.trim(), reporterName: field("reporterName").value.trim() };
        await chrome.storage.local.set({ bugtagsSettings: settings });
        status.textContent = "正在上传截图并提交…";
        const { png, width, height } = await capture();
        const id = await submitReport(settings, field("token").value, field("reportType").value, field("description").value, png, width, height, fetch, retry);
        status.textContent = `已提交 #${id}`;
        field("description").value = "";
      } catch (error) { status.textContent = error instanceof Error ? error.message : "上报失败，请重试"; }
      finally { button.disabled = false; }
    })();
  });
}
