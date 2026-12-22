// SPDX-License-Identifier: AGPL-3.0-or-later
import { portalUrl } from '../chrome/portal-url';
import { restorePortalEntry } from '../chrome/portal-entry-session';
import {
  identityLabel, projectDisplayName, projectTarget, readProjectToken, writeProjectToken,
  type ProjectProfile, type ProjectSettings,
} from '../chrome/project-settings';
import { captureMode } from '../popup/capture-mode';
import { serverOrigin } from '../editor/bugtags-api';

const form = document.querySelector('form')!;
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const list = document.querySelector<HTMLUListElement>('#projectList')!;
const title = document.querySelector<HTMLHeadingElement>('#projectFormTitle')!;
const addProject = document.querySelector<HTMLButtonElement>('#addProject')!;
const authorization = document.querySelector<HTMLDetailsElement>('#authorization')!;
const status = document.querySelector('output')!;
const profileFields = ['projectName', 'server', 'projectCode', 'reporterName', 'portalUrl'] as const;
const legacyId = 'legacy';
let editing: string | undefined;

function render(profiles: ProjectProfile[], active?: ProjectSettings) {
  const activeId = active ? active.profileId ?? legacyId : undefined;
  const entries: ProjectSettings[] = active && !active.profileId ? [active, ...profiles] : profiles;
  const fragment = document.createDocumentFragment();
  for (const profile of entries) {
    const id = profile.profileId ?? legacyId;
    const name = projectDisplayName(profile);
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'project';
    button.dataset.profile = id;
    button.setAttribute('aria-pressed', String(editing === id));
    const heading = document.createElement('span');
    heading.className = 'project-title';
    const label = document.createElement('span');
    label.className = 'project-name';
    label.textContent = name || '原有项目';
    heading.append(label);
    if (id === activeId) {
      const current = document.createElement('span');
      current.className = 'current';
      current.textContent = '使用中';
      heading.append(current);
    }
    const meta = document.createElement('span');
    meta.className = 'project-meta';
    meta.textContent = [name !== profile.projectCode ? profile.projectCode : '', identityLabel(profile.identity)]
      .filter(Boolean).join(' · ');
    button.append(heading, meta);
    item.append(button);
    fragment.append(item);
  }
  list.replaceChildren(fragment);

  const settings = editing ? active : undefined;
  title.textContent = settings ? '项目设置' : '添加项目';
  for (const key of profileFields) field(key).value = settings?.[key] || '';
  field('identity').value = settings?.identity || 'customer';
  field('token').value = '';
}

async function load() {
  const { bugtagsSettings, bugtagsProfiles = [], bugtagsCaptureMode } = await chrome.storage.local.get(
    ['bugtagsSettings', 'bugtagsProfiles', 'bugtagsCaptureMode'],
  );
  return {
    settings: bugtagsSettings as ProjectSettings | undefined,
    profiles: bugtagsProfiles as ProjectProfile[],
    mode: captureMode(bugtagsCaptureMode),
  };
}

async function update(work: () => Promise<void>) {
  const controls = [addProject, ...list.querySelectorAll('button'),
    ...form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('input, select, button')];
  for (const control of controls) control.disabled = true;
  try {
    await navigator.locks.request('bugtags-project-settings', work);
  } catch (error) {
    status.textContent = error instanceof Error && /[\u3400-\u9fff]/.test(error.message)
      ? error.message : '无法读取或保存设置，请重试';
  } finally {
    for (const control of controls) control.disabled = false;
  }
}

function migrateLegacy(settings?: ProjectSettings): ProjectProfile | undefined {
  if (settings?.profileId || !settings?.projectCode || !settings.server || !settings.reporterName) return;
  try {
    return { ...settings, server: serverOrigin(settings.server), projectCode: settings.projectCode.trim(),
      profileId: crypto.randomUUID(), identity: 'customer' };
  } catch {
    return;
  }
}

async function activate(
  profiles: ProjectProfile[], profile: ProjectProfile, restore: boolean, mode?: string,
) {
  // Prepare the new project's browser session before open portal tabs receive the change.
  let portalFailed = false;
  if (restore) {
    try {
      await restorePortalEntry(profile.server, profile.projectCode, profile);
    } catch {
      portalFailed = true;
    }
  }
  await chrome.storage.local.set({
    bugtagsProfiles: profiles,
    bugtagsSettings: restore ? { ...profile, portalRevision: crypto.randomUUID() } : profile,
    ...(mode === undefined ? {} : { bugtagsCaptureMode: captureMode(mode) }),
  });
  editing = profile.profileId;
  render(profiles, profile);
  authorization.open = !await readProjectToken(profile);
  return portalFailed;
}

void update(async () => {
  const { settings, profiles, mode } = await load();
  editing = settings ? settings.profileId ?? legacyId : undefined;
  render(profiles, settings);
  field('captureMode').value = mode;
  authorization.open = !settings || !await readProjectToken(settings);
});

addProject.addEventListener('click', () => {
  void update(async () => {
    const { profiles, settings } = await load();
    editing = undefined;
    render(profiles, settings);
    authorization.open = true;
    status.textContent = '';
  }).then(() => field('projectName').focus());
});

list.addEventListener('click', event => {
  const selected = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-profile]')?.dataset.profile;
  if (!selected || selected === editing) return;
  void update(async () => {
    const { profiles, settings, mode } = await load();
    if (selected === legacyId && settings && !settings.profileId) {
      editing = legacyId;
      render(profiles, settings);
      authorization.open = !await readProjectToken(settings);
      status.textContent = '';
      list.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
      return;
    }
    const profile = profiles.find(item => item.profileId === selected);
    if (!profile) return;
    field('captureMode').value = mode;
    const portalFailed = await activate(profiles, profile, true);
    status.textContent = portalFailed ? '已切换项目，门户需重新登录' : '已切换项目';
    list.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
  });
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const portal = portalUrl(field('portalUrl').value);
  if (portal === null) {
    status.textContent = '门户链接须为有效的绝对 HTTP(S) 地址，或留空';
    (field('portalUrl').closest('details') as HTMLDetailsElement).open = true;
    field('portalUrl').focus();
    return;
  }
  const projectName = field('projectName').value.trim();
  const server = field('server').value.trim();
  const projectCode = field('projectCode').value.trim();
  const reporterName = field('reporterName').value.trim();
  const identity = field('identity').value === 'tester' ? 'tester' as const : 'customer' as const;
  const token = field('token').value.trim();
  const mode = field('captureMode').value;
  void update(async () => {
    const { profiles, settings } = await load();
    const legacy = migrateLegacy(settings);
    const available = legacy ? [...profiles, legacy] : profiles;
    const previous = editing === legacyId ? legacy : profiles.find(item => item.profileId === editing);
    const profile: ProjectProfile = {
      profileId: previous?.profileId ?? crypto.randomUUID(),
      server: serverOrigin(server), projectCode, projectName, reporterName, identity, portalUrl: portal,
    };
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(projectCode)) throw new Error('请填写有效的项目代号');
    if (!reporterName) throw new Error('请填写操作员');
    if (available.some(item => item.profileId !== profile.profileId && projectTarget(item) === projectTarget(profile))) {
      throw new Error('该服务器的项目已保存，请在项目列表中切换到该项目');
    }
    if (legacy && (legacy.profileId !== profile.profileId || projectTarget(legacy) === projectTarget(profile))) {
      const legacyToken = await readProjectToken(settings);
      if (legacyToken) await writeProjectToken(legacy, legacyToken);
    }
    if (token) await writeProjectToken(profile, token);
    if (previous && projectTarget(previous) !== projectTarget(profile) && !token) {
      await writeProjectToken(profile, '');
    }
    const next = available.some(item => item.profileId === profile.profileId)
      ? available.map(item => item.profileId === profile.profileId ? profile : item)
      : [...available, profile];
    const switchingTarget = !settings || projectTarget(settings) !== projectTarget(profile);
    const portalFailed = await activate(next, profile, switchingTarget || !!token, mode);
    if (legacy) await chrome.storage.session.remove('bugtagsToken');
    status.textContent = portalFailed ? '设置已保存，门户需重新登录' : '设置已保存';
  });
});
