// SPDX-License-Identifier: AGPL-3.0-or-later
export type CaptureMode = 'full' | 'visible' | 'selected';
export function captureMode(value: unknown): CaptureMode {
  return value === 'full' || value === 'selected' ? value : 'visible';
}
export function captureAction(value: unknown): 'captureFullPage' | 'captureVisible' | 'captureSelectedArea' {
  const mode = captureMode(value);
  return mode === 'full' ? 'captureFullPage' : mode === 'selected' ? 'captureSelectedArea' : 'captureVisible';
}
