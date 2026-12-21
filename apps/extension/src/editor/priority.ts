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
