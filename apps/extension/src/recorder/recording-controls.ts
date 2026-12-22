// SPDX-License-Identifier: AGPL-3.0-or-later
import { MAX_ATTACHMENT_BYTES, type AttachmentLimits } from '../editor/bugtags-api';
import { ScreenRecording } from './screen-recording';

export function installRecording() {
  const start = document.querySelector<HTMLButtonElement>('#startRecording')!;
  const stop = document.querySelector<HTMLButtonElement>('#stopRecording')!;
  const discard = document.querySelector<HTMLButtonElement>('#discardRecording')!;
  const microphone = document.querySelector<HTMLInputElement>('#recordMicrophone')!;
  const status = document.querySelector<HTMLOutputElement>('#recordingStatus')!;
  const video = document.querySelector<HTMLVideoElement>('#recordingPreview')!;
  const download = document.querySelector<HTMLAnchorElement>('#downloadRecording')!;
  const listeners = new Set<() => void>();
  let busy = false, limits: AttachmentLimits | undefined, url = '', shownFile: File | undefined;
  const recording = new ScreenRecording(render);
  function render() {
    const active = ['starting', 'recording', 'stopping'].includes(recording.state);
    start.disabled = busy || active;
    start.textContent = recording.file ? '重新录制' : '开始录屏';
    stop.hidden = recording.state !== 'recording';
    discard.hidden = !recording.file;
    discard.disabled = busy;
    microphone.disabled = busy || active;
    download.hidden = !recording.file;
    const time = `${Math.floor(recording.seconds / 60).toString().padStart(2, '0')}:${(recording.seconds % 60).toString().padStart(2, '0')}`;
    const labels = { idle: '最长 3 分钟，录制完成后可预览', starting: '请选择录制范围并允许所需权限…', recording: `正在录制 ${time}`, stopping: '正在生成视频…', ready: `已录制 ${time} · ${((recording.file?.size ?? 0) / 1024 / 1024).toFixed(1)} MB` };
    status.textContent = [labels[recording.state], recording.message].filter(Boolean).join(' · ');
    document.title = recording.state === 'recording' ? `● ${time} 正在录屏` : '泰源合 Clipper · 录屏上报';
    if (shownFile !== recording.file) {
      video.pause();
      video.removeAttribute('src');
      if (url) URL.revokeObjectURL(url);
      url = recording.file ? URL.createObjectURL(recording.file) : '';
      shownFile = recording.file;
      if (url) { video.src = url; download.href = url; download.download = recording.file!.name; }
      else download.removeAttribute('href');
      video.hidden = !url;
    }
    for (const listener of listeners) listener();
  }
  start.addEventListener('click', () => { void recording.start(microphone.checked, limits?.max_bytes ?? MAX_ATTACHMENT_BYTES); });
  stop.addEventListener('click', () => recording.stop());
  discard.addEventListener('click', () => recording.reset());
  window.addEventListener('beforeunload', event => {
    if (recording.state !== 'idle') { event.preventDefault(); event.returnValue = ''; }
  });
  window.addEventListener('pagehide', () => recording.reset());
  render();
  return {
    files: () => recording.file ? [recording.file] : [],
    ready: () => recording.state === 'ready',
    reset: () => recording.reset(),
    subscribe(listener: () => void) { listeners.add(listener); },
    setBusy(value: boolean) { busy = value; render(); },
    setLimits(value: AttachmentLimits | undefined) { limits = value; },
    capture: async () => {
      if (!recording.cover || recording.state !== 'ready') throw new Error('请先完成录屏');
      return recording.cover;
    },
  };
}
