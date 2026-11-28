import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseVoice, refereeAudio, speak, stopAudio } from '@/lib/audioEngine';
const voice = (lang: string): SpeechSynthesisVoice => ({ default: false, lang, localService: true, name: lang, voiceURI: lang });
class Utterance { text: string; lang = ''; rate = 1; voice: SpeechSynthesisVoice | null = null; constructor(text: string) { this.text = text; } }
const played: string[] = [];
class MissingAudio {
 constructor(path: string) { played.push(path); }
 play() { return Promise.reject(new Error('Missing optional file')); }
 pause() {} removeAttribute() {} load() {}
}
function synthesis(voices: SpeechSynthesisVoice[]) {
 const output = vi.fn(); const cancel = vi.fn();
 vi.stubGlobal('speechSynthesis', { getVoices: () => voices, speak: output, cancel, addEventListener: vi.fn(), removeEventListener: vi.fn() });
 vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
 return { output, cancel };
}
afterEach(() => { stopAudio(); vi.unstubAllGlobals(); played.length = 0; vi.useRealTimers(); });
describe('Native TTS and optional studio overrides', () => {
 it.each(['te-IN', 'hi-IN'])('prefers quality native %s voices, retaining native text', async locale => {
  for (const quality of ['Natural', 'Neural', 'Online', 'Google']) {
   const premium = { ...voice(locale), name: `${quality} voice` };
   const voices = [voice(locale), { ...voice('en-IN'), name: 'Google English' }, premium];
   expect(chooseVoice(voices, locale)).toBe(premium);
   const { output } = synthesis(voices);
   const text = locale === 'te-IN' ? 'పని పూర్తి చేయండి.' : 'काम पूरा करें।';
   await speak(text, locale, 'Please complete the work.');
   expect(output).toHaveBeenCalledWith(expect.objectContaining({ text, voice: premium, lang: locale }));
  }
 });
 it('selects native voices ahead of other Indian voices', () => {
  const voices = [voice('en-US'), voice('en-IN'), voice('hi-IN'), voice('te-IN')];
  expect(chooseVoice(voices, 'te-IN')?.lang).toBe('te-IN'); expect(chooseVoice(voices, 'hi-IN')?.lang).toBe('hi-IN');
 });
 it('uses Indian English then any English voice rather than an unrelated native voice', () => {
  expect(chooseVoice([voice('en-US'), voice('hi-IN')], 'te-IN')?.lang).toBe('en-US');
  expect(chooseVoice([voice('en-US'), voice('en-IN')], 'hi-IN')?.lang).toBe('en-IN');
  expect(chooseVoice([voice('en-US')], 'te-IN')?.lang).toBe('en-US');
 });
 it('does not send Telugu text to an unrelated Hindi/default voice', async () => {
  const { output, cancel } = synthesis([voice('hi-IN')]);
  await speak('మెటీరియల్ ఖర్చు ఎవరు భరిస్తారు?', 'te-IN', 'Who pays for materials?');
  expect(cancel).toHaveBeenCalled(); expect(output).toHaveBeenCalledWith(expect.objectContaining({ text: 'Who pays for materials?', lang: 'en-IN', rate: 0.95 }));
 });
 it('tries the requested studio MP3 first and falls back to native Hindi', async () => {
  const { output } = synthesis([voice('hi-IN')]); vi.stubGlobal('Audio', MissingAudio);
  await refereeAudio('noida', 'कृपया बोलकर कन्फर्म करें।', 'Please confirm.', 'hinglish');
  expect(played[0]).toBe('/audio/noida.mp3'); expect(output).toHaveBeenCalledWith(expect.objectContaining({ text: 'कृपया बोलकर कन्फर्म करें।', lang: 'hi-IN' }));
 });
 it('waits no longer than 500ms for voices and cancels stale playback', async () => {
  vi.useFakeTimers(); const { output } = synthesis([]);
  const pending = speak('పూర్తి చేసే తేదీ చెప్పండి.', 'te-IN');
  await vi.advanceTimersByTimeAsync(499); expect(output).not.toHaveBeenCalled();
  stopAudio(); await vi.advanceTimersByTimeAsync(1); await pending; expect(output).not.toHaveBeenCalled();
 });
 it('resumes immediately when native voices become available', async () => {
  let voices: SpeechSynthesisVoice[] = []; let ready: (() => void) | undefined;
  const output = vi.fn();
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), speak: output, getVoices: () => voices, addEventListener: (_event: string, callback: () => void) => { ready = callback; }, removeEventListener: vi.fn() });
  const pending = speak('పూర్తి చేసే తేదీ చెప్పండి.', 'te-IN');
  voices = [voice('te-IN')]; ready?.(); await pending;
  expect(output).toHaveBeenCalledWith(expect.objectContaining({ lang: 'te-IN', voice: expect.objectContaining({ lang: 'te-IN' }) }));
 });
 it('does not invoke TTS when the studio MP3 plays successfully', async () => {
  const { output } = synthesis([voice('hi-IN')]); const play = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('Audio', class { play = play; pause() {} removeAttribute() {} load() {} });
  await refereeAudio('noida', 'कृपया बोलकर कन्फर्म करें।', 'Please confirm.', 'hinglish');
  expect(play).toHaveBeenCalledTimes(1); expect(output).not.toHaveBeenCalled();
 });
});
