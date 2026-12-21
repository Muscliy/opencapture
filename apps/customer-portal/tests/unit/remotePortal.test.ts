import { describe, expect, it } from 'vitest'

import { PortalApiError } from '@/api/errors'
import { createRemotePortal, type FetchLike } from '@/api/remotePortal'

const BASE = 'https://os.example.com'

const PROJECT_PAYLOAD = { project: { code: 'demo-project', name: '示例项目' } }
const SESSION_PAYLOAD = {
  ...PROJECT_PAYLOAD,
  session: { expires_at: '2027-01-20T06:00:00Z' },
}

const SUMMARY_PAYLOAD = {
  id: 103,
  report_type: 'bug',
  title: '扫码上料后工单状态未刷新',
  reporter_name: '陈工',
  status: 'pending_acceptance',
  acceptance_status: 'pending',
  assignee_name: '李工',
  created_at: '2026-12-17T11:00:00Z',
  updated_at: '2026-12-21T03:15:00Z',
}

const DETAIL_PAYLOAD = {
  ...SUMMARY_PAYLOAD,
  description: '扫码上料成功后状态未刷新。',
  resolution: '已修复刷新逻辑。',
  accepted_by_name: null,
  accepted_at: null,
}

const CLOSED_DETAIL_PAYLOAD = {
  ...DETAIL_PAYLOAD,
  status: 'closed',
  acceptance_status: 'passed',
  accepted_by_name: '张三',
  accepted_at: '2026-12-21T06:00:00Z',
  updated_at: '2026-12-21T06:00:00Z',
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function createFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, init })
    return handler(url, init)
  }
  return { fetchFn, calls }
}

function createClient(fetchFn: FetchLike, timeoutMs = 1_000) {
  return createRemotePortal({ baseUrl: `${BASE}/`, timeoutMs, fetchFn })
}

describe('createRemotePortal 会话与 Cookie', () => {
  it('登录通过 POST 会话接口发送访问密钥并解析项目会话', async () => {
    const { fetchFn, calls } = createFetch(() => jsonResponse(SESSION_PAYLOAD))
    const portal = createClient(fetchFn)

    const session = await portal.login('proj A/1', 'secret-key')

    expect(session).toEqual({
      project: { code: 'demo-project', name: '示例项目' },
      expiresAt: '2027-01-20T06:00:00Z',
    })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(`${BASE}/customer_bugtags/portal/v1/projects/proj%20A%2F1/session`)
    const init = calls[0]?.init
    expect(init?.method).toBe('POST')
    expect(init?.credentials).toBe('include')
    expect(init?.cache).toBe('no-store')
    const headers = new Headers(init?.headers)
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(headers.get('Accept')).toBe('application/json')
    expect(headers.get('Authorization')).toBeNull()
    expect(JSON.parse(String(init?.body))).toEqual({ access_key: 'secret-key' })
  })

  it('恢复会话使用 GET 会话接口并依赖 Cookie 凭据', async () => {
    const { fetchFn, calls } = createFetch(() => jsonResponse(SESSION_PAYLOAD))
    const portal = createClient(fetchFn)

    const session = await portal.restoreSession('demo-project')

    expect(session.project.name).toBe('示例项目')
    expect(session.expiresAt).toBe('2027-01-20T06:00:00Z')
    expect(calls[0]?.url).toBe(`${BASE}/customer_bugtags/portal/v1/projects/demo-project/session`)
    expect(calls[0]?.init?.method).toBe('GET')
    expect(calls[0]?.init?.credentials).toBe('include')
    const headers = new Headers(calls[0]?.init?.headers)
    expect(headers.get('Authorization')).toBeNull()
    expect(headers.get('Content-Type')).toBeNull()
  })

  it('会话响应缺少 session 字段时到期时间为空', async () => {
    const { fetchFn } = createFetch(() => jsonResponse(PROJECT_PAYLOAD))
    const portal = createClient(fetchFn)
    const session = await portal.restoreSession('demo-project')
    expect(session.expiresAt).toBeNull()
  })

  it('注销调用 DELETE 会话接口，接受 204 空响应', async () => {
    const { fetchFn, calls } = createFetch(() => new Response(null, { status: 204 }))
    const portal = createClient(fetchFn)

    await expect(portal.logout('demo-project')).resolves.toBeUndefined()
    expect(calls[0]?.url).toBe(`${BASE}/customer_bugtags/portal/v1/projects/demo-project/session`)
    expect(calls[0]?.init?.method).toBe('DELETE')
    expect(calls[0]?.init?.credentials).toBe('include')
  })

  it('注销接口 401 映射为未授权错误', async () => {
    const { fetchFn } = createFetch(() => jsonResponse({ error: 'session_required' }, 401))
    await expect(createClient(fetchFn).logout('demo-project')).rejects.toMatchObject({
      kind: 'unauthorized',
      status: 401,
      code: 'session_required',
    })
  })

  it('数据接口使用 Cookie 凭据且不发送 Authorization 头', async () => {
    const { fetchFn, calls } = createFetch((url) => {
      if (url.endsWith('/reports')) return jsonResponse({ reports: [SUMMARY_PAYLOAD] })
      if (url.endsWith('/acceptance')) return jsonResponse({ report: CLOSED_DETAIL_PAYLOAD })
      return jsonResponse({ report: DETAIL_PAYLOAD })
    })
    const portal = createClient(fetchFn)

    const reports = await portal.listReports('demo-project')
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ id: 103, status: 'pending_acceptance', assignee_name: '李工' })

    const detail = await portal.getReport('demo-project', 103)
    expect(detail.description).toBe('扫码上料成功后状态未刷新。')
    expect(detail.resolution).toBe('已修复刷新逻辑。')
    expect(detail.accepted_by_name).toBeNull()

    const updated = await portal.acceptReport('demo-project', 103, '张三')
    expect(updated.status).toBe('closed')
    expect(updated.accepted_by_name).toBe('张三')
    expect(calls.map((call) => call.url)).toEqual([
      `${BASE}/customer_bugtags/portal/v1/projects/demo-project/reports`,
      `${BASE}/customer_bugtags/portal/v1/projects/demo-project/reports/103`,
      `${BASE}/customer_bugtags/portal/v1/projects/demo-project/reports/103/acceptance`,
    ])
    for (const call of calls) {
      expect(call.init?.credentials).toBe('include')
      expect(call.init?.cache).toBe('no-store')
      const headers = new Headers(call.init?.headers)
      expect(headers.get('Authorization')).toBeNull()
    }
    const acceptCall = calls[2]
    expect(acceptCall?.init?.method).toBe('POST')
    const acceptHeaders = new Headers(acceptCall?.init?.headers)
    expect(acceptHeaders.get('Content-Type')).toBe('application/json')
    expect(JSON.parse(String(acceptCall?.init?.body))).toEqual({ acceptor_name: '张三' })
  })
})

describe('createRemotePortal 错误与边界', () => {
  it('非法记录编号不发起请求并返回不存在', async () => {
    const { fetchFn, calls } = createFetch(() => jsonResponse(DETAIL_PAYLOAD))
    const portal = createClient(fetchFn)
    await expect(portal.getReport('demo-project', 0)).rejects.toMatchObject({ kind: 'not_found' })
    await expect(portal.acceptReport('demo-project', -3, '张三')).rejects.toMatchObject({ kind: 'not_found' })
    expect(calls).toHaveLength(0)
  })

  it.each([
    [400, 'invalid_report', 'validation'],
    [401, 'invalid_project_key', 'unauthorized'],
    [403, 'forbidden', 'forbidden'],
    [404, 'project_not_found', 'not_found'],
    [409, 'acceptance_not_available', 'conflict'],
    [415, 'expected_json', 'validation'],
    [422, 'invalid_acceptor_name', 'validation'],
    [429, 'too_many_requests', 'rate_limited'],
    [503, 'storage_unavailable', 'server'],
    [418, 'teapot', 'unexpected'],
  ])('HTTP %s 映射为 %s 错误', async (status, code, kind) => {
    const { fetchFn } = createFetch(() => jsonResponse({ error: code }, status))
    const portal = createClient(fetchFn)

    await expect(portal.restoreSession('demo-project')).rejects.toMatchObject({
      kind,
      status,
      code,
    })
  })

  it('会话 401 错误码原样保留', async () => {
    for (const code of ['session_required', 'session_expired', 'session_revoked', 'session_invalid']) {
      const { fetchFn } = createFetch(() => jsonResponse({ error: code }, 401))
      await expect(createClient(fetchFn).restoreSession('demo-project')).rejects.toMatchObject({
        kind: 'unauthorized',
        status: 401,
        code,
      })
    }
  })

  it('错误响应体不是 JSON 时仍按状态映射', async () => {
    const { fetchFn } = createFetch(() => new Response('<html>gateway error</html>', { status: 502 }))
    const portal = createClient(fetchFn)
    await expect(portal.listReports('demo-project')).rejects.toMatchObject({
      kind: 'server',
      status: 502,
      code: null,
    })
  })

  it('响应格式异常时返回无法识别错误', async () => {
    const { fetchFn } = createFetch((url) => {
      if (url.endsWith('/session')) {
        return jsonResponse({ project: { code: 'demo-project' } })
      }
      if (url.endsWith('/reports')) {
        return jsonResponse({ reports: [{ ...SUMMARY_PAYLOAD, status: 'archived' }] })
      }
      if (url.endsWith('/acceptance')) {
        return jsonResponse({ report: { ...CLOSED_DETAIL_PAYLOAD, accepted_at: 'bad-date' } })
      }
      return jsonResponse({ report: { ...DETAIL_PAYLOAD, status: 'archived' } })
    })
    const portal = createClient(fetchFn)

    await expect(portal.login('demo-project', 'secret-key')).rejects.toMatchObject({ kind: 'unexpected' })
    await expect(portal.restoreSession('demo-project')).rejects.toMatchObject({ kind: 'unexpected' })
    await expect(portal.listReports('demo-project')).rejects.toMatchObject({ kind: 'unexpected' })
    await expect(portal.getReport('demo-project', 103)).rejects.toMatchObject({ kind: 'unexpected' })
    await expect(portal.acceptReport('demo-project', 103, '张三')).rejects.toMatchObject({
      kind: 'unexpected',
    })
  })

  it('会话 expires_at 非法时返回无法识别错误', async () => {
    const { fetchFn } = createFetch(() =>
      jsonResponse({ project: PROJECT_PAYLOAD.project, session: { expires_at: 'not-a-date' } }),
    )
    await expect(createClient(fetchFn).login('demo-project', 'secret-key')).rejects.toMatchObject({
      kind: 'unexpected',
    })
  })

  it('空响应体或非 JSON 正文返回无法识别错误', async () => {
    const { fetchFn } = createFetch(() => new Response('', { status: 200 }))
    const portal = createClient(fetchFn)
    await expect(portal.restoreSession('demo-project')).rejects.toMatchObject({ kind: 'unexpected' })
  })

  it('网络异常映射为 network 错误', async () => {
    const { fetchFn } = createFetch(() => {
      throw new TypeError('Failed to fetch')
    })
    const portal = createClient(fetchFn)
    await expect(portal.restoreSession('demo-project')).rejects.toMatchObject({ kind: 'network' })
  })

  it('超时后中止请求并映射为 timeout 错误', async () => {
    const { fetchFn } = createFetch(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new Error('aborted'))
          })
        }),
    )
    const portal = createClient(fetchFn, 10)
    const error = await portal.restoreSession('demo-project').catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(PortalApiError)
    expect((error as PortalApiError).kind).toBe('timeout')
  })
})
