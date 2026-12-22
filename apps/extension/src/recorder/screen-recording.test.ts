// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_RECORDING_SECONDS, ScreenRecording } from './screen-recording';

class Track extends EventTarget {
  stopped = false;
  stop() { this.stopped = true; }
}
class Stream {
  constructor(readonly tracks: Track[] = []) {}
  getTracks() { return this.tracks; }
  getVideoTracks() { return this.tracks; }
  getAudioTracks() { return this.tracks; }
}
class Recorder extends EventTarget {
  static latest: Recorder;
  static isTypeSupported = () => true;
  state = 'inactive';
  constructor(..._args: unknown[]) { super(); Recorder.latest = this; }
  start() { this.state = 'recording'; }
  chunk(size: number) {
    this.dispatchEvent(Object.assign(new Event('dataavailable'), { data: new Blob([new Uint8Array(size)]) }));
  }
  stop() { this.state = 'inactive'; queueMicrotask(() => this.dispatchEvent(new Event('stop'))); }
}

describe('screen recording lifecycle', () => {
  let displayTrack: Track, microphoneTrack: Track;
  let display: ReturnType<typeof vi.fn>, microphone: ReturnType<typeof vi.fn>;
  let recording: ScreenRecording;
  beforeEach(() => {
    vi.useFakeTimers();
    displayTrack = new Track(); microphoneTrack = new Track();
    display = vi.fn(async () => new Stream([displayTrack]));
    microphone = vi.fn(async () => new Stream([microphoneTrack]));
    vi.stubGlobal('navigator', { mediaDevices: { getDisplayMedia: display, getUserMedia: microphone } });
    vi.stubGlobal('MediaStream', Stream);
    vi.stubGlobal('MediaRecorder', Recorder);
    vi.stubGlobal('document', { createElement: (name: string) => name === 'video'
      ? { muted: false, srcObject: null, videoWidth: 320, videoHeight: 180, play: async () => {}, pause() {} }
      : { width: 0, height: 0, getContext: () => ({ drawImage() {} }), toBlob: (callback: (blob: Blob) => void) => callback(new Blob(['synthetic cover'])) } });
    recording = new ScreenRecording(vi.fn());
  });
  afterEach(() => { recording.reset(); vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('records video with opt-in microphone and releases both streams on stop', async () => {
    await recording.start(true);
    expect(recording.state).toBe('recording');
    expect(microphone).toHaveBeenCalledOnce();
    Recorder.latest.chunk(20);
    recording.stop();
    await Promise.resolve();
    expect(recording.state).toBe('ready');
    expect(recording.file?.size).toBe(20);
    expect(recording.cover?.width).toBe(320);
    expect(displayTrack.stopped && microphoneTrack.stopped).toBe(true);
  });

  it('never requests a microphone unless enabled', async () => {
    await recording.start(false);
    expect(microphone).not.toHaveBeenCalled();
    recording.reset();
    expect(displayTrack.stopped).toBe(true);
    expect(recording.file).toBeUndefined();
  });

  it('stops sharing if microphone permission fails', async () => {
    microphone.mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
    await recording.start(true);
    expect(recording.state).toBe('idle');
    expect(recording.message).toContain('授权');
    expect(displayTrack.stopped).toBe(true);
  });

  it('releases streams that arrive after a reset', async () => {
    let accept!: (stream: Stream) => void;
    display.mockImplementation(() => new Promise<Stream>(resolve => { accept = resolve; }));
    const start = recording.start(false);
    recording.reset();
    accept(new Stream([displayTrack]));
    await start;
    expect(recording.state).toBe('idle');
    expect(displayTrack.stopped).toBe(true);
  });

  it('handles browser stop-sharing as a normal recording stop', async () => {
    await recording.start(false);
    Recorder.latest.chunk(10);
    displayTrack.dispatchEvent(new Event('ended'));
    await Promise.resolve();
    expect(recording.state).toBe('ready');
  });

  it('automatically stops at three minutes and retains the video', async () => {
    await recording.start(false);
    Recorder.latest.chunk(10);
    await vi.advanceTimersByTimeAsync(MAX_RECORDING_SECONDS * 1000);
    expect(recording.state).toBe('ready');
    expect(recording.message).toContain('3 分钟');
    expect(displayTrack.stopped).toBe(true);
  });

  it('stops near the size limit and rejects a final oversized video', async () => {
    await recording.start(false, 100);
    Recorder.latest.chunk(101);
    await Promise.resolve();
    expect(recording.state).toBe('idle');
    expect(recording.file).toBeUndefined();
    expect(recording.message).toContain('超过附件大小限制');
  });

  it('cleans up after an encoder error without retaining partial media', async () => {
    await recording.start(true);
    Recorder.latest.dispatchEvent(new Event('error'));
    await Promise.resolve();
    expect(recording.state).toBe('idle');
    expect(recording.message).toContain('编码失败');
    expect(recording.cover).toBeUndefined();
    expect(displayTrack.stopped && microphoneTrack.stopped).toBe(true);
  });
});
