// SPDX-License-Identifier: AGPL-3.0-or-later
import { serverOrigin } from '../editor/bugtags-api';
export function missingCaptureField(settings: Record<string, unknown> | undefined, token: unknown): string | null {
  try { if (typeof settings?.server !== 'string') return 'server'; serverOrigin(settings.server.trim()); } catch { return 'server'; }
  if (typeof settings?.projectCode !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(settings.projectCode.trim())) return 'projectCode';
  if (typeof settings?.reporterName !== 'string' || !settings.reporterName.trim() || Array.from(settings.reporterName.trim()).length > 256) return 'reporterName';
  if (typeof token !== 'string' || !token.trim()) return 'token';
  return null;
}
