import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { normalizeUploadMeta, pickRecorderMimeType } from '@/lib/voiceClient';
import { setCloudTtsAvailable, speak, stopAudio } from '@/lib/audioEngine';
import { canLock } from '@/lib/rulesEngine';

class FakeMediaRecorder {
  static supported = new Set<string>(['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']);
  static lastInstance: FakeMediaRecorder | null = null;
  static isTypeSupported(mime: string) {
    return FakeMediaRecorder.supported.has(mime);
  }

  state: 'inactive' | 'recording' = 'inactive';
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  chunksToEmit: Blob[] = [new Blob([new Uint8Array(512)], { type: 'audio/mp4' })];

  constructor(_stream: MediaStream, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? '';
    FakeMediaRecorder.lastInstance = this;
  }

  start() {
    this.state = 'recording';
  }

  stop() {
    if (this.state === 'inactive') return;
    this.state = 'inactive';
    for (const chunk of this.chunksToEmit) {
      this.ondataavailable?.({ data: chunk });
    }
    this.onstop?.();
  }
}

afterEach(() => {
  cleanup();
  stopAudio();
  setCloudTtsAvailable(false);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  FakeMediaRecorder.lastInstance = null;
  FakeMediaRecorder.supported = new Set(['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']);
});

describe('Sarvam AI voice client & iPhone Safari MediaRecorder hardening', () => {
  it('picks MediaRecorder MIME type in strict order: audio/mp4 -> audio/webm;codecs=opus -> audio/webm -> default', () => {
    expect(pickRecorderMimeType(FakeMediaRecorder as unknown as typeof MediaRecorder)).toBe('audio/mp4');

    FakeMediaRecorder.supported = new Set(['audio/webm;codecs=opus', 'audio/webm']);
    expect(pickRecorderMimeType(FakeMediaRecorder as unknown as typeof MediaRecorder)).toBe('audio/webm;codecs=opus');

    FakeMediaRecorder.supported = new Set(['audio/webm']);
    expect(pickRecorderMimeType(FakeMediaRecorder as unknown as typeof MediaRecorder)).toBe('audio/webm');

    FakeMediaRecorder.supported = new Set();
    expect(pickRecorderMimeType(FakeMediaRecorder as unknown as typeof MediaRecorder)).toBeUndefined();
  });

  it('normalizes MIME types by stripping codec suffixes and matching recording filenames', () => {
    expect(normalizeUploadMeta('audio/mp4;codecs=mp4a.40.2')).toEqual({
      mimeType: 'audio/mp4',
      filename: 'recording.mp4',
    });
    expect(normalizeUploadMeta('audio/webm;codecs=opus')).toEqual({
      mimeType: 'audio/webm',
      filename: 'recording.webm',
    });
  });

  it('bypasses webkitSpeechRecognition when cloudSttAvailable=true, stops tracks in onstop, and feeds transcript to Stage 0 parser', async () => {
    localStorage.clear();
    const trackStop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({
      getTracks: () => [{ stop: trackStop }],
    });
    vi.stubGlobal('navigator', {
      ...window.navigator,
      mediaDevices: { getUserMedia },
    });
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    const webkitSpy = vi.fn();
    vi.stubGlobal('webkitSpeechRecognition', webkitSpy);
    vi.stubGlobal(
      'Audio',
      class {
        muted = false;
        preload = '';
        src = '';
        currentTime = 0;
        play() {
          return Promise.resolve();
        }
        pause() {}
        removeAttribute() {}
        load() {}
      },
    );

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('api/voice-config')) {
        return new Response(
          JSON.stringify({ cloudSttAvailable: true, cloudTtsAvailable: true, provider: 'sarvam' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('api/transcribe')) {
        return new Response(
          JSON.stringify({
            transcript: 'Ramesh garu 2BHK painting total 22000 advance 5000 balance 17000 material maadhi Sunday.',
            language_code: 'te-IN',
            provider: 'sarvam',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ error: 'unexpected' }), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    let current: ReturnType<typeof useZabaan> | undefined;
    function Capture() {
      current = useZabaan();
      return null;
    }
    render(
      <ZabaanProvider>
        <Capture />
      </ZabaanProvider>,
    );

    await waitFor(() => expect(current?.cloudSttAvailable).toBe(true));

    await act(async () => {
      current?.startRecording();
      await Promise.resolve();
    });

    expect(webkitSpy).not.toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    expect(current?.recording).toBe(true);
    expect(current?.voiceStatus).toBe('listening');

    await act(async () => {
      current?.stopRecording();
      await Promise.resolve();
    });

    expect(trackStop).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(current?.terms?.totalAmount).toBe(22000));
    expect(current?.terms?.materialOwner).toBe('Homeowner');
    expect(current?.terms?.deadline).toBe('Sunday');
    expect(canLock(current!.terms!)).toBe(true);
    expect(current?.voiceStatus).toBe('idle');
  });

  it('auto-stops MediaRecorder cleanly at 28 seconds', async () => {
    vi.useFakeTimers();
    localStorage.clear();
    const trackStop = vi.fn();
    vi.stubGlobal('navigator', {
      ...window.navigator,
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: trackStop }] }),
      },
    });
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal(
      'Audio',
      class {
        muted = false;
        preload = '';
        src = '';
        currentTime = 0;
        play() {
          return Promise.resolve();
        }
        pause() {}
        removeAttribute() {}
        load() {}
      },
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('api/voice-config')) {
          return new Response(
            JSON.stringify({ cloudSttAvailable: true, cloudTtsAvailable: false, provider: 'sarvam' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ transcript: 'Total 15000 advance 5000 balance 10000 Sunday material maadhi.', language_code: 'en-IN', provider: 'sarvam' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    let current: ReturnType<typeof useZabaan> | undefined;
    function Capture() {
      current = useZabaan();
      return null;
    }
    render(
      <ZabaanProvider>
        <Capture />
      </ZabaanProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(current?.cloudSttAvailable).toBe(true);

    await act(async () => {
      current?.startRecording();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(current?.recording).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(28_000);
    });

    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(current?.recording).toBe(false);
  });

  it('falls back cleanly to window.speechSynthesis when /api/tts fails', async () => {
    setCloudTtsAvailable(true);
    const speakMock = vi.fn();
    const cancelMock = vi.fn();
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [{ default: false, lang: 'te-IN', localService: true, name: 'Telugu', voiceURI: 'te-IN' }],
      speak: speakMock,
      cancel: cancelMock,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string;
        lang = '';
        rate = 1;
        voice: SpeechSynthesisVoice | null = null;
        constructor(text: string) {
          this.text = text;
        }
      },
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'upstream error' }), { status: 502 })),
    );

    await speak('మెటీరియల్ ఖర్చు ఎవరు భరిస్తారు?', 'te-IN', 'Who pays for materials?');
    expect(speakMock).toHaveBeenCalledTimes(1);
  });
});
