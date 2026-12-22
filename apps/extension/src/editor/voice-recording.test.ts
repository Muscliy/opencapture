// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VoiceRecording } from './voice-recording';

class Track extends EventTarget { stopped = false; stop() { this.stopped = true; } }
class Recorder extends EventTarget {
  static latest: Recorder;
  static isTypeSupported = () => true;
  state = 'inactive';
  constructor(..._args: unknown[]) { super(); Recorder.latest = this; }
  start() { this.state = 'recording'; }
  chunk(size: number) { this.dispatchEvent(Object.assign(new Event('dataavailable'), { data: new Blob([new Uint8Array(size)]) })); }
  stop() { this.state = 'inactive'; queueMicrotask(() => this.dispatchEvent(new Event('stop'))); }
}
let voice: VoiceRecording, track: Track, acquire: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  track = new Track();
  acquire = vi.fn(async () => ({ getTracks: () => [track], getAudioTracks: () => [track] }));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: acquire } });
  vi.stubGlobal('MediaRecorder', Recorder);
  voice = new VoiceRecording(vi.fn());
});
afterEach(() => { voice.reset(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it('records an audio attachment and releases the microphone on stop', async () => {
  await voice.start();
  expect(acquire).toHaveBeenCalledWith({ audio: true, video: false });
  Recorder.latest.chunk(50);
  voice.stop(); await Promise.resolve();
  expect(voice.state).toBe('ready');
  expect(voice.file?.name).toMatch(/^voice-recording-.*\.webm$/);
  expect(voice.file?.size).toBe(50);
  expect(track.stopped).toBe(true);
});
it('handles microphone denial without creating an attachment', async () => {
  acquire.mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
  await voice.start();
  expect(voice.state).toBe('idle');
  expect(voice.message).toContain('授权');
  expect(voice.file).toBeUndefined();
});
it('releases a microphone permission result after settings change', async () => {
  let resolve!: (value: unknown) => void;
  acquire.mockImplementation(() => new Promise(done => { resolve = done; }));
  const start = voice.start(); voice.reset();
  resolve({ getTracks: () => [track], getAudioTracks: () => [track] });
  await start;
  expect(track.stopped).toBe(true);
  expect(voice.state).toBe('idle');
});
it('stops at three minutes and keeps the recorded file', async () => {
  await voice.start(); Recorder.latest.chunk(20);
  await vi.advanceTimersByTimeAsync(180000);
  expect(voice.state).toBe('ready');
  expect(track.stopped).toBe(true);
});
it('rejects oversized or empty recordings', async () => {
  await voice.start(10); Recorder.latest.chunk(11); await Promise.resolve();
  expect(voice.state).toBe('idle'); expect(voice.file).toBeUndefined();
  await voice.start(); voice.stop(); await Promise.resolve();
  expect(voice.message).toContain('为空');
});
