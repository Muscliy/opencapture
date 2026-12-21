// SPDX-License-Identifier: AGPL-3.0-or-later
import { isReportPriority, type ReportPriority } from './bugtags-api';

/** Capability and selection belong to this report/project, never to persistent settings. */
export function installPriority(form: HTMLFormElement) {
  const select = form.elements.namedItem('priority') as HTMLSelectElement;
  const status = document.getElementById('priorityStatus')!;
  let supported: boolean | undefined, busy = false, explicit = false, attempted = false;
  const update = () => {
    select.disabled = busy || supported !== true;
    status.textContent = supported === true ? '' : explicit || attempted ? '无法确认优先级支持，已保留原选择；请刷新项目配置后重试' : supported === false ? '当前服务不支持优先级选择' : '优先级能力未确认，暂不可选择';
  };
  select.addEventListener('change', () => { explicit = true; });
  select.addEventListener('keydown', event => {
    if (select.disabled || event.altKey || event.ctrlKey || event.metaKey) return;
    // Keep selection keyboard-operable without depending on an OS popup;
    // confirming this field must not accidentally submit the report form.
    if (event.key === 'Enter') { event.preventDefault(); return; }
    const next = event.key === 'ArrowUp' ? select.selectedIndex - 1 : event.key === 'ArrowDown' ? select.selectedIndex + 1 : event.key === 'Home' ? 0 : event.key === 'End' ? select.options.length - 1 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    select.selectedIndex = Math.max(0, Math.min(select.options.length - 1, next));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  update();
  return {
    reset() { supported = undefined; explicit = false; attempted = false; select.value = 'medium'; update(); },
    capability(value: boolean | undefined) { supported = value; update(); },
    value(): ReportPriority | undefined {
      if (supported !== true) {
        if (explicit || attempted) throw new Error('优先级支持尚未确认，已保留原选择，请刷新后重试');
        return undefined;
      }
      if (!isReportPriority(select.value)) throw new Error('请选择有效优先级');
      attempted = true;
      return select.value;
    },
    setBusy(value: boolean) { busy = value; update(); },
  };
}
