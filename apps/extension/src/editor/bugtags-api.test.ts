import { describe, it, expect, vi } from "vitest";
import { loadAssignees, ReportHttpError, serverOrigin, submitReport } from "./bugtags-api";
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
    expect(JSON.parse(calls[1]!.body as string)).toEqual({ reporter_name: "测试", report_type: "request", description: "描述", screenshot_ref: "a".repeat(32) });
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

it('loads only minimal project candidates using the existing Bearer contract', async () => {
  const list = { assignees: [{id: 8, name: '开发人员'}, {id: 2, name: '负责人'}], default_assignee_id: 2 };
  const request = vi.fn(async () => Response.json(list)) as typeof fetch;
  expect(await loadAssignees(settings, 'synthetic', request)).toEqual(list);
  expect(request).toHaveBeenCalledWith('https://example.test/customer_bugtags/v1/projects/demo/assignees', expect.objectContaining({ headers: {Authorization:'Bearer synthetic'}, credentials:'omit', redirect:'error' }));
});
it.each([
  {assignees:[],default_assignee_id:4},
  {assignees:[{id:-1,name:'无效'}],default_assignee_id:null},
  {assignees:[{id:1,name:'一'},{id:1,name:'重复'}],default_assignee_id:1},
])('rejects invalid candidate/default relationships', async list => {
  await expect(loadAssignees(settings,'synthetic',vi.fn(async()=>Response.json(list)) as typeof fetch)).rejects.toThrow('响应格式');
});
it('accepts empty candidates and a null default without inventing a person', async()=>{
  expect(await loadAssignees(settings,'synthetic',vi.fn(async()=>Response.json({assignees:[],default_assignee_id:null})) as typeof fetch)).toEqual({assignees:[],default_assignee_id:null});
});
it.each([[401,'invalid_api_key'],[404,'project_not_found']] as const)('preserves candidate authentication failure %s without treating it as a portal origin error',async(status,code)=>{
  await expect(loadAssignees(settings,'synthetic',vi.fn(async()=>Response.json({error:code},{status})) as typeof fetch)).rejects.toMatchObject({status,code});
});
it('preserves an explicit assignee and identical payload on an uncertain report retry', async()=>{
  const bodies:string[]=[];let uploads=0;
  const request=vi.fn(async(url:string,init:RequestInit)=>{
    if(url.endsWith('/screenshots')){uploads++;return Response.json({screenshot_ref:'d'.repeat(32)});}
    bodies.push(String(init.body));if(bodies.length===1)throw new Error('lost response');return Response.json({id:30});
  }) as typeof fetch;
  const retry={};const send=()=>submitReport(settings,'synthetic','bug','描述',new Uint8Array([1]),1,1,request,retry,8);
  await expect(send()).rejects.toThrow('lost response');expect(await send()).toBe(30);expect(uploads).toBe(1);expect(bodies[0]).toBe(bodies[1]);expect(JSON.parse(bodies[1]!)).toMatchObject({assignee_id:8,reporter_name:'测试'});
});
it('retains the semantic assignee error for a clear UI re-selection',async()=>{
  const request=vi.fn(async(url:string)=>url.endsWith('/screenshots')?Response.json({screenshot_ref:'a'.repeat(32)}):Response.json({error:'invalid_assignee'},{status:422})) as typeof fetch;
  await expect(submitReport(settings,'synthetic','request','描述',new Uint8Array([1]),1,1,request,{},8)).rejects.toMatchObject({status:422,code:'invalid_assignee',message:'经办人已不可用，请重新选择'} satisfies Partial<ReportHttpError>);
});
it('rejects an invalid explicit ID before any upload',async()=>{
  const request=vi.fn() as typeof fetch;
  await expect(submitReport(settings,'synthetic','bug','描述',new Uint8Array([1]),1,1,request,{},0)).rejects.toThrow('经办人');expect(request).not.toHaveBeenCalled();
});

it.each(['highest','high','medium','low','lowest'] as const)('sends priority %s and validates the original accepted value rather than the current backend value',async priority=>{
  const bodies:string[]=[];
  const request=vi.fn(async(url:string,init:RequestInit)=>url.endsWith('/screenshots')?Response.json({screenshot_ref:'e'.repeat(32)}):(bodies.push(String(init.body)),Response.json({id:50,priority:'lowest',accepted_priority:priority}))) as typeof fetch;
  expect(await submitReport(settings,'synthetic','bug','描述',new Uint8Array([1]),1,1,request,{},undefined,priority)).toBe(50);expect(JSON.parse(bodies[0]!).priority).toBe(priority);
});
it('keeps the original priority and screenshot reference after a mismatched receipt',async()=>{
  let reports=0,uploads=0;const bodies:string[]=[];const retry={};
  const request=vi.fn(async(url:string,init:RequestInit)=>{if(url.endsWith('/screenshots')){uploads++;return Response.json({screenshot_ref:'f'.repeat(32)});}bodies.push(String(init.body));reports++;return Response.json({id:51,priority:'low',accepted_priority:reports===1?'low':'high'});}) as typeof fetch;
  const send=()=>submitReport(settings,'synthetic','request','描述',new Uint8Array([1]),1,1,request,retry,undefined,'high');await expect(send()).rejects.toThrow('优先级回执不一致');expect(await send()).toBe(51);expect(uploads).toBe(1);expect(bodies[0]).toBe(bodies[1]);
});
it.each([[400,'invalid_priority'],[409,'screenshot_already_submitted'],[400,'invalid_report']] as const)('does not downgrade or retry automatically after %s %s',async(status,code)=>{
  let reports=0;const request=vi.fn(async(url:string,init:RequestInit)=>{if(url.endsWith('/screenshots'))return Response.json({screenshot_ref:'b'.repeat(32)});reports++;expect(JSON.parse(String(init.body)).priority).toBe('high');return Response.json({error:code},{status});}) as typeof fetch;
  await expect(submitReport(settings,'synthetic','bug','描述',new Uint8Array([1]),1,1,request,{},undefined,'high')).rejects.toMatchObject({status,code});expect(reports).toBe(1);
});
it('rejects malformed priority before any upload',async()=>{
  const request=vi.fn() as typeof fetch;
  // @ts-expect-error Validate untyped runtime callers as well as TypeScript callers.
  await expect(submitReport(settings,'synthetic','bug','描述',new Uint8Array([1]),1,1,request,{},undefined,'urgent')).rejects.toThrow('优先级');expect(request).not.toHaveBeenCalled();
});


it('uploads attachments once and retains them across a report retry', async () => {
  const files = [new File(['contents'], '日志.txt'), new File(['second'], 'data.csv')];
  const calls: string[] = [];
  const expectedRefs: string[] = [];
  let reports = 0;
  const retry = {};
  const request = vi.fn(async (url: string, init: RequestInit) => {
    calls.push(url);
    if (url.endsWith('/screenshots')) return Response.json({ screenshot_ref: 'a'.repeat(32) });
    if (url.includes('/attachments?')) {
      const ref = new URL(url).searchParams.get('attachment_ref')!;
      expect((init.headers as Record<string, string>)['X-Bugtags-Filename']).toBe(encodeURIComponent(files[expectedRefs.length]!.name));
      expect(init.body).toBe(files[expectedRefs.length]);
      expectedRefs.push(ref);
      return Response.json({ attachment_ref: ref });
    }
    expect(JSON.parse(String(init.body)).attachment_refs).toEqual(expectedRefs);
    return ++reports === 1 ? Response.json({ error: 'storage_unavailable' }, { status: 503 }) : Response.json({ id: 71 });
  }) as typeof fetch;
  const send = () => submitReport(settings, 'synthetic', 'bug', '描述', new Uint8Array([1]), 1, 1, request, retry, undefined, undefined, files);
  await expect(send()).rejects.toThrow('503');
  expect(await send()).toBe(71);
  expect(calls.filter(url => url.includes('/attachments?'))).toHaveLength(2);
  expect(calls.filter(url => url.endsWith('/screenshots'))).toHaveLength(1);
});

it('shows server retry interval and rejects excessive attachment count before networking', async () => {
  const response = new Response(JSON.stringify({ error: 'upload_rate_limited' }), { status: 429, headers: { 'Retry-After': '10' } });
  const request = vi.fn(async () => response) as typeof fetch;
  await expect(submitReport(settings, 'synthetic', 'bug', '描述', new Uint8Array([1]), 1, 1, request)).rejects.toThrow('10 秒');
  const files = Array.from({ length: 6 }, () => new File(['x'], 'x.txt'));
  const notCalled = vi.fn() as typeof fetch;
  await expect(submitReport(settings, 'synthetic', 'bug', '描述', new Uint8Array([1]), 1, 1, notCalled, {}, undefined, undefined, files)).rejects.toThrow('最多');
  expect(notCalled).not.toHaveBeenCalled();
});
