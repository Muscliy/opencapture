import { afterEach, expect, it, vi } from 'vitest';
import { restorePortalEntry } from './portal-entry-session';

const key = 'a'.repeat(43);
function setup(token: unknown = key, permission = true) {
  const get = vi.fn(async () => ({ bugtagsToken: token }));
  const contains = vi.fn(async () => permission);
  vi.stubGlobal('chrome', { permissions: { contains }, storage: { session: { get } } });
  const request = vi.fn();vi.stubGlobal('fetch', request);
  return { get, contains, request };
}
afterEach(() => vi.unstubAllGlobals());

it('restores an existing cookie session without sending the saved key', async () => {
  const { request } = setup();request.mockResolvedValue(new Response('{}'));
  await restorePortalEntry('http://127.0.0.1:18923', 'synthetic');
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('http://127.0.0.1:18923/customer_bugtags/portal/v1/projects/synthetic/session',
    expect.objectContaining({ credentials: 'include', cache: 'no-store', redirect: 'error' }));
  expect(request.mock.calls[0]![1].body).toBeUndefined();
});

it.each(['session_required', 'session_invalid', 'session_expired', 'session_revoked'])('uses the configured key on explicit entry after %s', async error => {
  const { request } = setup();
  request.mockResolvedValueOnce(new Response(JSON.stringify({ error }), { status: 401 }))
    .mockResolvedValueOnce(new Response('{}'));
  await restorePortalEntry('http://127.0.0.1:18923', 'synthetic');
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1]).toEqual([
    'http://127.0.0.1:18923/customer_bugtags/portal/v1/projects/synthetic/session',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ access_key: key }),
      credentials: 'include', redirect: 'error', headers: { 'Content-Type': 'application/json' } }),
  ]);
});

it.each([undefined, '', 'user-scoped-key'])('never sends an absent or user-scoped key: %j', async token => {
  const { request } = setup(token === undefined ? null : token);
  await restorePortalEntry('http://127.0.0.1:18923', 'synthetic');
  expect(request).not.toHaveBeenCalled();
});

it('does not request host permission or send credentials when permission is missing', async () => {
  const { request, get } = setup(key, false);
  await restorePortalEntry('http://127.0.0.1:18923', 'synthetic');
  expect(get).not.toHaveBeenCalled();expect(request).not.toHaveBeenCalled();
});

it('reports origin rejection without sending the key', async () => {
  const { request } = setup();request.mockResolvedValue(new Response('{"error":"forbidden"}', { status: 403 }));
  await expect(restorePortalEntry('http://127.0.0.1:18923', 'synthetic')).rejects.toThrow('服务器未允许');
  expect(request).toHaveBeenCalledTimes(1);
});

it.each([['unexpected_auth_failure', 401], ['failure', 500]])('does not silently retry %s', async (error, status) => {
  const { request } = setup();request.mockResolvedValue(new Response(JSON.stringify({ error }), { status: Number(status) }));
  await restorePortalEntry('http://127.0.0.1:18923', 'synthetic').catch(() => {});
  expect(request).toHaveBeenCalledTimes(1);
});

it('reports rejected project credentials without exposing them', async () => {
  const { request } = setup();request.mockResolvedValueOnce(new Response('{"error":"session_required"}', { status: 401 }))
    .mockResolvedValueOnce(new Response('{"error":"invalid_project_key"}', { status: 401 }));
  await expect(restorePortalEntry('http://127.0.0.1:18923', 'synthetic')).rejects.toThrow('项目授权已失效');
});


it('rejects a saved profile key when the portal is targeting a different project', async () => {
  const { get, request } = setup();
  await restorePortalEntry('https://example.test', 'other', {
    server: 'https://example.test', projectCode: 'synthetic', reporterName: '测试',
    profileId: 'original', identity: 'tester',
  });
  expect(get).not.toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});

it('reports an unconfigured project for both stored sessions and project-key login', async () => {
  const { request } = setup();
  const denied = () => new Response('{"error":"project_not_configured"}', { status: 403 });
  request.mockImplementationOnce(denied);
  await expect(restorePortalEntry('http://127.0.0.1:18923', 'synthetic')).rejects.toThrow('项目尚未配置');
  request.mockResolvedValueOnce(new Response('{"error":"session_required"}', { status: 401 }))
    .mockImplementationOnce(denied);
  await expect(restorePortalEntry('http://127.0.0.1:18923', 'synthetic')).rejects.toThrow('项目尚未配置');
});
