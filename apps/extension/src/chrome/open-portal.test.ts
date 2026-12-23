import { afterEach, expect, it, vi } from 'vitest';
import { openPortal } from './open-portal';

afterEach(() => vi.unstubAllGlobals());

function mockChrome(settings?: unknown, token?: string) {
  const create = vi.fn(async () => ({ id: 1 }));
  const get = vi.fn(async () => ({ bugtagsSettings: settings }));
  vi.stubGlobal('chrome', {
    runtime: { getURL: (path: string) => `chrome-extension://test/${path}` },
    tabs: { create },
    permissions: { contains: async () => !!token },
    storage: { local: { get }, session: { get: async () => ({ bugtagsToken: token }) } },
  });
  return { create, get };
}

it('opens the configured project in the packaged portal, ignoring the legacy website', async () => {
  const { create, get } = mockChrome({ projectCode: '  synthetic-project_1  ', portalUrl: 'https://legacy.invalid' });
  expect(await openPortal(vi.fn())).toBe(true);
  expect(create).toHaveBeenCalledWith({
    url: 'chrome-extension://test/portal/index.html#/p/synthetic-project_1', active: true,
  });
  expect(get).toHaveBeenCalledWith('bugtagsSettings');
});

it.each([undefined, null, {}, { projectCode: '' }, { projectCode: '  ' }, { projectCode: 12 },
  { projectCode: '../other' }, { projectCode: 'a/b' }, { projectCode: 'a?b#c' },
  { projectCode: 'a'.repeat(129) }])('opens manual project entry when configuration is absent or invalid: %j', async settings => {
  const { create } = mockChrome(settings);
  expect(await openPortal(vi.fn())).toBe(true);
  expect(create).toHaveBeenCalledWith({ url: 'chrome-extension://test/portal/index.html', active: true });
});

it('reads the latest project configuration on every open', async () => {
  const { create, get } = mockChrome({ projectCode: 'project-a' });
  await openPortal(vi.fn());
  get.mockResolvedValueOnce({ bugtagsSettings: { projectCode: 'project-b' } });
  await openPortal(vi.fn());
  expect(create.mock.calls).toEqual([
    [{ url: 'chrome-extension://test/portal/index.html#/p/project-a', active: true }],
    [{ url: 'chrome-extension://test/portal/index.html#/p/project-b', active: true }],
  ]);
});

it.each(['storage', 'tabs'])('reports %s failure without an unhandled rejection', async source => {
  const { create, get } = mockChrome({ projectCode: 'synthetic' });
  (source === 'storage' ? get : create).mockRejectedValueOnce(new Error('unavailable'));
  const error = vi.fn();
  expect(await openPortal(error)).toBe(false);
  expect(error).toHaveBeenCalledWith('无法打开门户，请重新加载扩展后重试');
  if (source === 'storage') expect(create).not.toHaveBeenCalled();
});

it('shows the configuration error at the Clipper entry and keeps the portal closed', async () => {
  const { create } = mockChrome({ projectCode: 'synthetic', server: 'http://127.0.0.1:18923' }, 'a'.repeat(43));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(
    new Response('{"error":"project_not_configured"}', { status: 403 }),
  ));
  const error = vi.fn();
  expect(await openPortal(error)).toBe(false);
  expect(error).toHaveBeenCalledWith('项目尚未配置，请联系管理员。');
  expect(create).not.toHaveBeenCalled();
});
