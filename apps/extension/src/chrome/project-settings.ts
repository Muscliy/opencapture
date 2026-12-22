// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReportSettings } from '../editor/bugtags-api';

export interface ProjectSettings extends ReportSettings {
  profileId?: string;
  projectName?: string;
  identity?: 'customer' | 'tester';
  portalUrl?: string;
}

export type ProjectProfile = ProjectSettings & Required<Pick<ProjectSettings, 'profileId' | 'identity'>>;

export function projectDisplayName(settings: ProjectSettings): string {
  return (typeof settings.projectName === 'string' && settings.projectName.trim()) || settings.projectCode;
}

export function identityLabel(identity: ProjectSettings['identity']): string {
  return identity === 'tester' ? '测试人员' : '客户';
}

export function projectTarget(settings: Pick<ProjectSettings, 'server' | 'projectCode'>): string {
  return JSON.stringify([settings.server, settings.projectCode]);
}

export function projectTokenKey(profileId: string): string {
  return `bugtagsProjectToken:${profileId}`;
}

export async function readProjectToken(settings: ProjectSettings | undefined): Promise<string> {
  if (!settings?.profileId) {
    const { bugtagsToken } = await chrome.storage.session.get('bugtagsToken');
    return typeof bugtagsToken === 'string' ? bugtagsToken : '';
  }
  const key = projectTokenKey(settings.profileId);
  const entry = (await chrome.storage.session.get(key))[key];
  return entry?.target === projectTarget(settings) && typeof entry.token === 'string' ? entry.token : '';
}

export async function writeProjectToken(profile: ProjectProfile, token: string): Promise<void> {
  await chrome.storage.session.set({
    [projectTokenKey(profile.profileId)]: { target: projectTarget(profile), token },
  });
}
