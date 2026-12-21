// SPDX-License-Identifier: AGPL-3.0-or-later
import { attachmentLimits, loadAssignees, ReportHttpError, serverOrigin, type AttachmentLimits, type ReportSettings } from './bugtags-api';

/** Project-scoped, transient state; never persists candidates, selections or authorization. */
export function installAssignees(form: HTMLFormElement, priorityCapability: (supported: boolean | undefined) => void = () => {}, onAttachmentLimits: (limits: AttachmentLimits | undefined) => void = () => {}) {
  const select = form.elements.namedItem('assignee') as HTMLSelectElement;
  const status = document.getElementById('assigneeStatus')!;
  const reload = document.getElementById('reloadAssignees')!;
  let generation = 0, settings: ReportSettings | undefined, token = '';
  let ready = false, busy = false, mustChoose = false;
  let selected: number | undefined;
  const updateDisabled = () => { select.disabled = busy || !ready; reload.hidden = busy; };
  const defaults = () => { select.replaceChildren(new Option('', '')); };
  const permissionPattern = () => {
    const url = new URL(serverOrigin(settings!.server));
    return `${url.protocol}//${url.hostname}/*`;
  };
  async function refresh(allowRequest = false) {
    const ticket = ++generation;
    priorityCapability(undefined);
    onAttachmentLimits(undefined);
    ready = false;
    updateDisabled();
    if (!settings?.projectCode || !settings.server || !token) { status.textContent = '完成设置与授权后可选择经办人'; return; }
    const config = { ...settings }, authorization = token;
    try {
      const origins = [permissionPattern()];
      // The explicit link calls request before any await, retaining the user gesture.
      const granted = allowRequest ? await chrome.permissions.request({ origins }) : await chrome.permissions.contains({ origins });
      if (ticket !== generation) return;
      if (!granted) { status.textContent = mustChoose ? '请授权访问服务器并重新选择经办人' : allowRequest ? '未获服务器访问授权' : ''; return; }
      status.textContent = '';
      const list = await loadAssignees(config, authorization);
      if (ticket !== generation) return;
      priorityCapability(list.capabilities?.report_priority === true);
      onAttachmentLimits(attachmentLimits(list.capabilities?.report_attachments));
      const owner = list.assignees.find(person => person.id === list.default_assignee_id);
      defaults();
      select.options[0]!.text = owner?.name ?? '';
      for (const person of list.assignees) select.add(new Option(person.name, String(person.id)));
      if (mustChoose) {
        select.add(new Option('请重新选择经办人', 'invalid', true, true), 0);
        select.options[0]!.disabled = true;
      } else if (selected !== undefined) {
        if (list.assignees.some(person => person.id === selected)) select.value = String(selected);
        else { mustChoose = true; select.add(new Option('请重新选择经办人', 'invalid', true, true), 0); select.options[0]!.disabled = true; }
      }
      ready = true;
      status.textContent = mustChoose ? '经办人已不可用，请重新选择后上报' : '';
    } catch (error) {
      if (ticket !== generation) return;
      if (mustChoose || selected !== undefined) status.textContent = '无法加载经办人，请重试并重新选择后上报';
      else if (error instanceof ReportHttpError && (error.status === 401 || error.code === 'project_not_found')) status.textContent = '项目或授权无效，请检查设置';
      else if (error instanceof ReportHttpError && [404, 405].includes(error.status)) status.textContent = '此服务暂不支持选择经办人';
      else status.textContent = '经办人加载失败，请重试';
    } finally { if (ticket === generation) updateDisabled(); }
  }
  reload.addEventListener('click', event => { event.preventDefault(); if (!busy) void refresh(true); });
  select.addEventListener('change', () => {
    selected = select.value ? Number(select.value) : undefined;
    mustChoose = false;
    status.textContent = '';
  });
  defaults();
  return {
    reset(config?: ReportSettings, authorization = '') {
      generation++;
      priorityCapability(undefined);
    onAttachmentLimits(undefined);
      settings = config;
      token = authorization;
      ready = false;
      mustChoose = false;
      selected = undefined;
      defaults();
      updateDisabled();
      status.textContent = '';
    },
    load() { void refresh(); },
    value() {
      if (mustChoose || (selected !== undefined && !ready)) throw new Error('请重新加载并选择经办人');
      return selected;
    },
    rejectSelection() {
      // Retain explicit intent after 422: never silently turn it into default assignment.
      mustChoose = true;
      void refresh();
    },
    setBusy(value: boolean) { busy = value; updateDisabled(); },
  };
}
