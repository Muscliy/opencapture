// SPDX-License-Identifier: AGPL-3.0-or-later
import { MAX_ATTACHMENT_BYTES } from './bugtags-api';

export class VoiceRecording {
  state: 'idle' | 'starting' | 'recording' | 'stopping' | 'ready' = 'idle';
  file: File | undefined;
  message = '';
  seconds = 0;
  private generation = 0;
  private stream: MediaStream | undefined;
  private recorder: MediaRecorder | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly changed: () => void) {}

  private release() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = undefined;
  }

  reset() {
    ++this.generation;
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.recorder = undefined;
    this.release();
    this.state = 'idle';
    this.file = undefined;
    this.seconds = 0;
    this.message = '';
    this.changed();
  }

  async start(maxBytes = MAX_ATTACHMENT_BYTES) {
    if (!['idle', 'ready'].includes(this.state)) return;
    this.reset();
    const generation = this.generation;
    this.state = 'starting';
    this.changed();
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('此浏览器不支持录音');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (generation !== this.generation) { stream.getTracks().forEach(track => track.stop()); return; }
      this.stream = stream;
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('此浏览器没有可用的录音编码器');
      const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 96_000 });
      this.recorder = recorder;
      const chunks: Blob[] = [];
      let size = 0;
      recorder.addEventListener('dataavailable', event => {
        if (generation !== this.generation) return;
        chunks.push(event.data); size += event.data.size;
        if (size >= Math.max(1, maxBytes - 65536)) this.stop('已接近附件大小限制');
      });
      recorder.addEventListener('stop', () => {
        if (generation !== this.generation) return;
        this.release();
        if (!size || size > maxBytes) {
          this.reset(); this.message = size ? '录音超出附件大小限制，请重新录制' : '录音为空，请重新录制';
        } else {
          this.file = new File(chunks, `voice-recording-${Date.now()}.${mimeType.startsWith('audio/mp4') ? 'm4a' : 'webm'}`, { type: mimeType });
          this.state = 'ready';
        }
        this.changed();
      });
      recorder.addEventListener('error', () => {
        if (generation !== this.generation) return;
        this.reset(); this.message = '录音失败，请重新录制'; this.changed();
      });
      stream.getAudioTracks().forEach(track => track.addEventListener('ended', () => {
        if (generation === this.generation) this.stop('麦克风已断开');
      }, { once: true }));
      recorder.start(1000);
      this.state = 'recording';
      const started = Date.now();
      this.timer = setInterval(() => {
        this.seconds = Math.floor((Date.now() - started) / 1000);
        if (this.seconds >= 180) this.stop('已录制 3 分钟');
        this.changed();
      }, 250);
      this.changed();
    } catch (error) {
      if (generation !== this.generation) return;
      this.reset();
      this.message = error instanceof DOMException && error.name === 'NotAllowedError'
        ? '未获得麦克风授权，请允许后重试'
        : error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '无法读取麦克风，请检查系统权限或设备占用';
      this.changed();
    }
  }

  stop(message = '') {
    if (this.state !== 'recording') return;
    this.state = 'stopping';
    this.message = message;
    this.recorder?.stop();
    this.release();
    this.changed();
  }
}
