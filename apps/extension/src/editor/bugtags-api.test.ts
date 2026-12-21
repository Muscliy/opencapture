import { describe, it, expect, vi } from "vitest";
import { serverOrigin, submitReport } from "./bugtags-api";
const settings = { server: "https://example.test", projectCode: "demo", projectName: "项目", reporterName: "测试" };
describe("Bugtags report transport", () => {
  it("uploads PNG separately before submitting the description without an assignee", async () => {
    const calls: RequestInit[] = [];
    const request = vi.fn(async (_url, init) => {
      calls.push(init!);
      return new Response(JSON.stringify(calls.length === 1 ? { screenshot_ref: "a".repeat(32) } : { id: 17 }), { status: 201 });
    }) as typeof fetch;
    expect(await submitReport(settings, "temporary-test-token", "request", "描述", new Uint8Array([1]), 10, 10, request)).toBe(17);
    expect(calls[0]!.body).toBeInstanceOf(Blob);
    expect(JSON.parse(calls[1]!.body as string)).toEqual({ project_name: "项目", reporter_name: "测试", report_type: "request", description: "描述", screenshot_ref: "a".repeat(32) });
  });
  it("does not create a report after upload fails", async () => {
    const request = vi.fn(async () => new Response("", { status: 403 })) as typeof fetch;
    await expect(submitReport(settings, "test", "bug", "描述", new Uint8Array([1]), 10, 10, request)).rejects.toThrow("403");
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("rejects oversize captures before networking", async () => {
    const request = vi.fn() as typeof fetch;
    await expect(submitReport(settings, "test", "bug", "描述", new Uint8Array([1]), 9000, 10, request)).rejects.toThrow("裁剪");
    expect(request).not.toHaveBeenCalled();
  });
  it("rejects insecure remote servers and embedded credentials", () => {
    expect(() => serverOrigin("http://example.test")).toThrow();
    expect(() => serverOrigin("https://user:secret@example.test")).toThrow();
    expect(serverOrigin("http://localhost:8069")).toBe("http://localhost:8069");
  });
});

it("keeps the screenshot reference after a lost report response", async () => {
  const retry = {};
  let uploads = 0, reports = 0;
  const request = vi.fn(async (url: string) => {
    if (url.endsWith("/screenshots")) { uploads++; return new Response(JSON.stringify({ screenshot_ref: "b".repeat(32) }), { status: 201 }); }
    reports++;
    if (reports === 1) throw new Error("connection lost");
    return new Response(JSON.stringify({ id: 18 }), { status: 200 });
  }) as typeof fetch;
  const send = () => submitReport(settings, "test", "bug", "描述", new Uint8Array([1]), 10, 10, request, retry);
  await expect(send()).rejects.toThrow("connection lost");
  expect(await send()).toBe(18);
  expect(uploads).toBe(1);
});
it("checks report lengths before upload", async () => {
  const request = vi.fn() as typeof fetch;
  await expect(submitReport(settings, "test", "bug", "x".repeat(5001), new Uint8Array([1]), 10, 10, request)).rejects.toThrow("长度");
  expect(request).not.toHaveBeenCalled();
});
