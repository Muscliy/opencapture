// SPDX-License-Identifier: AGPL-3.0-or-later
import { readProjectToken, type ProjectSettings } from './project-settings';
import { serverOrigin } from '../editor/bugtags-api';

export const PROJECT_NOT_CONFIGURED_MESSAGE = '项目尚未配置，请联系管理员。';

/** Only an explicit popup click may use the existing session-only project key. */
export async function restorePortalEntry(server: unknown, projectCode: string, profile?: ProjectSettings): Promise<void> {
  if (typeof server !== 'string') return;
  const origin = serverOrigin(server);
  if (profile?.profileId && (profile.server !== origin || profile.projectCode !== projectCode)) return;
  if (!await chrome.permissions.contains({ origins: [`${origin}/*`] })) return;
  const bugtagsToken = await readProjectToken(profile);
  // User-scoped API keys do not grant customer portal access.
  if (typeof bugtagsToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(bugtagsToken)) return;
  const url = `${origin}/customer_bugtags/portal/v1/projects/${encodeURIComponent(projectCode)}/session`;
  const options: RequestInit = {
    credentials: 'include', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
  };
  const restored = await fetch(url, options);
  if (restored.ok) return;
  const body: unknown = await restored.json().catch(() => null);
  const code = body && typeof body === 'object' && 'error' in body ? body.error : undefined;
  if (restored.status === 403 && code === 'project_not_configured') {
    throw new Error(PROJECT_NOT_CONFIGURED_MESSAGE);
  }
  if (restored.status === 401 && ['session_required', 'session_invalid', 'session_expired', 'session_revoked'].includes(String(code))) {
    const response = await fetch(url, {
      ...options, signal: AbortSignal.timeout(10000), method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ access_key: bugtagsToken }),
    });
    if (response.ok) return;
    if (response.status === 401) throw new Error('项目授权已失效，请在扩展设置中更换项目密钥');
    if (response.status === 403) {
      const denied: unknown = await response.json().catch(() => null);
      if (denied && typeof denied === 'object' && 'error' in denied && denied.error === 'project_not_configured') {
        throw new Error(PROJECT_NOT_CONFIGURED_MESSAGE);
      }
      throw new Error('服务器未允许此扩展访问门户，请检查本机门户来源配置');
    }
    throw new Error('门户自动登录失败，请稍后重试');
  }
  if (restored.status === 403) throw new Error('服务器未允许此扩展访问门户，请检查本机门户来源配置');
  // Unknown authentication failures retain the portal's explicit login flow.
  if (restored.status !== 401) throw new Error('无法连接项目门户，请检查服务器地址或稍后重试');
}
