// SPDX-License-Identifier: AGPL-3.0-or-later
import { MAX_ATTACHMENT_BYTES } from '../editor/bugtags-api';

export type RecordingState = 'idle' | 'starting' | 'recording' | 'stopping' | 'ready';
export interface RecordingCover { png: Uint8Array; width: number; height: number }
export const MAX_RECORDING_SECONDS = 180;

async function captureCover(stream: MediaStream): Promise<RecordingCover> {
  const video = document.createElement('video');
  video.muted = true;
  video.srcObject = stream;
  try {
    await video.play();
    if (!video.videoWidth || !video.videoHeight) throw new Error('未能读取录屏画面，请重新录制');
    const scale = Math.min(1, 1920 / video.videoWidth, 1080 / video.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('无法生成录屏封面')), 'image/png'));
    return { png: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
  } finally {
    video.pause();
    video.srcObject = null;
  }
}

export function recordingError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return '未获得录屏或麦克风授权，可关闭麦克风后重试';
    if (error.name === 'NotFoundError') return '未找到可用屏幕或麦克风';
    if (error.name === 'NotReadableError') return '无法读取屏幕或麦克风，请检查系统权限及设备占用';
    if (error.name === 'AbortError') return '已取消录屏';
  }
  return error instanceof Error && /[\u3400-\u9fff]/.test(error.message) ? error.message : '录屏失败，请重新录制';
}

/** Keeps media in this page's memory; never persists or uploads a recording. */
export class ScreenRecording {
  state: RecordingState = 'idle';
  message = '';
  seconds = 0;
  file: File | undefined;
  cover: RecordingCover | undefined;
  private generation = 0;
  private streams: MediaStream[] = [];
  private recorder: MediaRecorder | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly changed: () => void) {}

  private release(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    for (const stream of this.streams) for (const track of stream.getTracks()) track.stop();
    this.streams = [];
  }

  reset(): void {
    ++this.generation;
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
    this.recorder = undefined;
    this.release();
    this.file = undefined;
    this.cover = undefined;
    this.seconds = 0;
    this.state = 'idle';
    this.message = '';
    this.changed();
  }

  async start(microphone: boolean, maxBytes = MAX_ATTACHMENT_BYTES): Promise<void> {
    if (this.state === 'starting' || this.state === 'recording' || this.state === 'stopping') return;
    this.reset();
    const ticket = this.generation;
    this.state = 'starting';
    this.changed();
    const acquire = async (request: Promise<MediaStream>) => {
      const stream = await request;
      if (ticket !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        throw new DOMException('Cancelled', 'AbortError');
      }
      this.streams.push(stream);
      return stream;
    };
    try {
      if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined') throw new Error('此浏览器不支持录屏，请使用新版 Chrome');
      // Call synchronously from the click handler to preserve user activation.
      const display = await acquire(navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 15, max: 30 } }, audio: false }));
      const videoTrack = display.getVideoTracks()[0];
      if (!videoTrack) throw new Error('未能读取录屏画面，请重新录制');
      videoTrack.addEventListener('ended', () => {
        if (ticket !== this.generation) return;
        if (this.state === 'recording') this.stop();
        else if (this.state === 'starting') { this.reset(); this.message = '屏幕共享已结束，请重新录制'; this.changed(); }
      }, { once: true });
      const audio = microphone ? await acquire(navigator.mediaDevices.getUserMedia({ audio: true, video: false })) : undefined;
      if (ticket !== this.generation) return;
      const cover = await captureCover(display);
      if (ticket !== this.generation) return;
      this.cover = cover;
      const stream = new MediaStream([...display.getVideoTracks(), ...(audio?.getAudioTracks() ?? [])]);
      const mimeType = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('此浏览器没有可用的录屏编码器');
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_000_000, audioBitsPerSecond: 96_000 });
      this.recorder = recorder;
      const chunks: Blob[] = [];
      let bytes = 0;
      recorder.addEventListener('dataavailable', event => {
        if (ticket !== this.generation) return;
        chunks.push(event.data);
        bytes += event.data.size;
        if (bytes >= Math.max(1, maxBytes - 1024 * 1024) && this.state === 'recording') this.stop('已接近附件大小限制，录制已停止');
      });
      recorder.addEventListener('error', () => {
        if (ticket !== this.generation) return;
        this.reset(); this.message = '录屏编码失败，请重新录制'; this.changed();
      });
      recorder.addEventListener('stop', () => {
        if (ticket !== this.generation) return;
        this.release();
        if (!bytes || bytes > maxBytes) {
          this.reset(); this.message = bytes ? '录屏超过附件大小限制，请缩短后重录' : '录屏为空，请重新录制';
        } else {
          const extension = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
          this.file = new File(chunks, `screen-recording-${Date.now()}.${extension}`, { type: mimeType });
          this.state = 'ready';
        }
        this.changed();
      });
      recorder.start(1000);
      this.state = 'recording';
      const started = Date.now();
      this.timer = setInterval(() => {
        this.seconds = Math.floor((Date.now() - started) / 1000);
        if (this.seconds >= MAX_RECORDING_SECONDS) this.stop('已录制 3 分钟，录制已停止');
        this.changed();
      }, 250);
      this.changed();
    } catch (error) {
      if (ticket !== this.generation) return;
      this.reset();
      this.message = recordingError(error);
      this.changed();
    }
  }

  stop(message = ''): void {
    if (this.state !== 'recording') return;
    this.state = 'stopping';
    this.message = message;
    this.recorder?.stop();
    this.release();
    this.changed();
  }
}
