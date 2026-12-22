// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AttachmentLimits } from './bugtags-api';
import { VoiceRecording } from './voice-recording';
import './voice-controls.css';

export function installVoice(form: HTMLFormElement) {
  const section = document.createElement('div');
  section.className = 'voice-preview';
  section.setAttribute('aria-label', '语音附件');
  section.innerHTML = '<audio controls preload="metadata" aria-label="语音试听" hidden></audio><span class="voice-status" role="status"></span>';
  const field = form.querySelector<HTMLInputElement>('#reportAttachments')!.parentElement!;
  field.classList.add('attachment-field');
  const heading = document.createElement('div');
  heading.className = 'attachment-heading';
  heading.append(field.querySelector('label')!);
  const actions = document.createElement('div');
  actions.className = 'voice-actions';
  actions.innerHTML = '<button class="voice-button" type="button" data-voice-start><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg><span data-voice-label>录制语音</span></button><button class="voice-button" type="button" data-voice-stop hidden>停止录音</button><button class="voice-button" type="button" data-voice-delete hidden>删除</button>';
  heading.append(actions);
  field.prepend(heading);
  heading.insertAdjacentElement('afterend', section);
  const start = actions.querySelector<HTMLButtonElement>('[data-voice-start]')!;
  const label = start.querySelector<HTMLElement>('[data-voice-label]')!;
  const stop = actions.querySelector<HTMLButtonElement>('[data-voice-stop]')!;
  const remove = actions.querySelector<HTMLButtonElement>('[data-voice-delete]')!;
  const preview = section.querySelector('audio')!;
  const status = section.querySelector('span')!;
  let limits: AttachmentLimits | undefined, busy = false, capacity = true, url = '', shownFile: File | undefined;
  const listeners = new Set<() => void>();
  const recording = new VoiceRecording(render);
  function render() {
    const active = !['idle', 'ready'].includes(recording.state);
    start.disabled = busy || active || !limits || (!recording.file && !capacity);
    start.hidden = recording.state === 'recording';
    label.textContent = recording.state === 'starting' ? '等待授权…' : recording.state === 'stopping' ? '正在处理…' : recording.file ? '重新录音' : '录制语音';
    stop.hidden = recording.state !== 'recording';
    remove.hidden = !recording.file;
    remove.disabled = busy;
    section.hidden = !active && !recording.file && !recording.message;
    status.textContent = recording.message || (active ? `正在录音 ${recording.seconds} 秒` : recording.file ? `语音 ${recording.seconds} 秒 · ${Math.ceil(recording.file.size / 1024)} KB` : '');
    if (shownFile !== recording.file) {
      preview.pause(); preview.removeAttribute('src');
      if (url) URL.revokeObjectURL(url);
      shownFile = recording.file;
      url = shownFile ? URL.createObjectURL(shownFile) : '';
      if (url) preview.src = url;
      preview.hidden = !url;
    }
    for (const listener of listeners) listener();
  }
  start.addEventListener('click', () => { void recording.start(limits?.max_bytes); });
  stop.addEventListener('click', () => recording.stop());
  remove.addEventListener('click', () => recording.reset());
  window.addEventListener('beforeunload', event => {
    if (recording.state !== 'idle') { event.preventDefault(); event.returnValue = ''; }
  });
  window.addEventListener('pagehide', () => recording.reset());
  render();
  return {
    files: () => recording.file ? [recording.file] : [],
    ready: () => ['idle', 'ready'].includes(recording.state),
    reset: () => recording.reset(),
    subscribe(listener: () => void) { listeners.add(listener); },
    setBusy(value: boolean) { busy = value; render(); },
    setLimits(value: AttachmentLimits | undefined) { limits = value; render(); },
    setCapacity(value: boolean) { capacity = value; start.disabled = busy || !recording.state.match(/^(idle|ready)$/) || !limits || (!recording.file && !capacity); },
  };
}
