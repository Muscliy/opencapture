// SPDX-License-Identifier: AGPL-3.0-or-later
/** Pure validation: never resolves, fetches or navigates the address. */
export function portalUrl(value: unknown): string | null {
  if (value === undefined) return '';
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return '';
  if (!/^https?:\/\//i.test(text)) return null;
  try {
    const url = new URL(text);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname ? text : null;
  } catch { return null; }
}
