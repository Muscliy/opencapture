// Regression: ISSUE-005 — remote client screenshot request contract (now cookie session based)
// Found by /qa on 2026-12-21
// Report: .gstack/qa-reports/run-20261221T053346Z/qa-report-127.0.0.1-2026-12-21.md
import { describe, expect, it } from 'vitest'

import { createRemotePortal, type FetchLike } from '@/api/remotePortal'

const BASE = 'https://os.example.com'

function createFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, init })
    return handler(url, init)
  }
  return { fetchFn, calls }
}

function createClient(fetchFn: FetchLike) {
  return createRemotePortal({ baseUrl: BASE, timeoutMs: 1_000, fetchFn })
}

describe('remotePortal screenshot regression', () => {
  it('ISSUE-005 使用 Cookie 会话请求截图接口并返回图像 Blob', async () => {
    const pngBody = 'PNGDATA'
    const { fetchFn, calls } = createFetch(
      () =>
        new Response(pngBody, {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        }),
    )
    const portal = createClient(fetchFn)

    const blob = await portal.getReportScreenshot('demo-project', 103)

    expect(blob.type).toBe('image/png')
    expect(blob.size).toBe(pngBody.length)
    expect(calls[0]?.url).toBe(`${BASE}/customer_bugtags/portal/v1/projects/demo-project/reports/103/screenshot`)
    expect(calls[0]?.init?.method).toBe('GET')
    expect(calls[0]?.init?.credentials).toBe('include')
    expect(calls[0]?.init?.cache).toBe('no-store')
    const headers = new Headers(calls[0]?.init?.headers)
    expect(headers.get('Authorization')).toBeNull()
    expect(headers.get('Accept')).toContain('image/png')
  })

  it('ISSUE-005 非图片响应返回无法识别错误', async () => {
    const { fetchFn } = createFetch(
      () => new Response('<html>login</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    )
    await expect(createClient(fetchFn).getReportScreenshot('demo-project', 103)).rejects.toMatchObject({
      kind: 'unexpected',
    })
  })

  it('ISSUE-005 空图片与不存在截图按约定映射错误', async () => {
    const emptyFetch = createFetch(
      () => new Response('', { status: 200, headers: { 'Content-Type': 'image/png' } }),
    )
    await expect(createClient(emptyFetch.fetchFn).getReportScreenshot('demo-project', 103)).rejects.toMatchObject({
      kind: 'unexpected',
    })

    const missingFetch = createFetch(
      () =>
        new Response(JSON.stringify({ error: 'screenshot_not_found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    await expect(createClient(missingFetch.fetchFn).getReportScreenshot('demo-project', 103)).rejects.toMatchObject({
      kind: 'not_found',
      status: 404,
      code: 'screenshot_not_found',
    })
  })
})
