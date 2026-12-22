// SPDX-License-Identifier: AGPL-3.0-or-later
import type { AttachmentLimits } from './bugtags-api';
import { VoiceRecording } from './voice-recording';

export function installVoice(form: HTMLFormElement) {
  const section = document.createElement('div');
  section.className = 'assignee-field';
  section.setAttribute('aria-label', '语音附件');
  section.innerHTML = '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" data-voice-start>录制语音</button><button type="button" data-voice-stop hidden>停止录音</button><button type="button" data-voice-delete hidden>删除语音</button></div><audio controls preload="metadata" aria-label="语音试听" hidden style="width:100%;margin-top:8px"></audio><span role="status"></span>';
  form.querySelector('textarea')!.insertAdjacentElement('afterend', section);
  const start = section.querySelector<HTMLButtonElement>('[data-voice-start]')!;
  const stop = section.querySelector<HTMLButtonElement>('[data-voice-stop]')!;
  const remove = section.querySelector<HTMLButtonElement>('[data-voice-delete]')!;
  const preview = section.querySelector('audio')!;
  const status = section.querySelector('span')!;
  let limits: AttachmentLimits | undefined, busy = false, capacity = true, url = '', shownFile: File | undefined;
  const listeners = new Set<() => void>();
  const recording = new VoiceRecording(render);
  function render() {
    const active = !['idle', 'ready'].includes(recording.state);
    start.disabled = busy || active || !limits || (!recording.file && !capacity);
    start.textContent = recording.file ? '重新录音' : '录制语音';
    stop.hidden = recording.state !== 'recording';
    remove.hidden = !recording.file;
    remove.disabled = busy;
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
