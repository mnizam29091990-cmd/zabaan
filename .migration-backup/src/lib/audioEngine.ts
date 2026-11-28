import type { Language } from '@/types/deal';
export const localeFor = (language: Language) => language === 'tenglish' ? 'te-IN' : 'hi-IN';
let generation = 0;
let activeAudio: HTMLAudioElement | null = null;
let voiceLabel = '';
const listeners = new Set<() => void>();
export const subscribeVoice = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const getVoiceLabel = () => voiceLabel;
export const getServerVoiceLabel = () => '';
function announce(label: string) { voiceLabel = label; listeners.forEach(listener => listener()); }
export function stopAudio() {
 generation += 1;
 if (typeof window === 'undefined') return;
 if ('speechSynthesis' in window) window.speechSynthesis.cancel();
 if (activeAudio) { activeAudio.pause(); activeAudio.removeAttribute('src'); activeAudio.load(); activeAudio = null; }
}
async function availableVoices(): Promise<SpeechSynthesisVoice[]> {
 const synthesis = window.speechSynthesis;
 const current = synthesis.getVoices(); if (current.length) return current;
 return new Promise(resolve => {
  const finish = () => { window.clearTimeout(timer); synthesis.removeEventListener('voiceschanged', finish); resolve(synthesis.getVoices()); };
  const timer = window.setTimeout(finish, 500);
  synthesis.addEventListener('voiceschanged', finish);
 });
}
export function chooseVoice(voices: SpeechSynthesisVoice[], locale: string): SpeechSynthesisVoice | undefined {
 const native = voices.find(v => v.lang.toLowerCase().startsWith(locale.slice(0, 2)));
 return native ?? voices.find(v => locale.startsWith('te') ? /^(en|hi)[-_]in$/i.test(v.lang) : /^en[-_]in$/i.test(v.lang));
}
async function browserSpeech(text: string, locale: string, request: number) {
 if (!('speechSynthesis' in window) || request !== generation) return;
 const voices = await availableVoices(); if (request !== generation) return;
 const voice = chooseVoice(voices, locale);
 const utterance = new SpeechSynthesisUtterance(text);
 utterance.lang = locale; utterance.rate = 0.95;
 if (voice) utterance.voice = voice;
 announce(voice?.lang.toLowerCase().startsWith(locale.slice(0, 2)) ? `Voice: ${locale.startsWith('te') ? 'Telugu' : 'Hindi'} (${locale})` : voice ? 'Voice: Indian TTS fallback' : 'Voice: Default TTS fallback');
 window.speechSynthesis.speak(utterance);
}
export async function speak(text: string, locale: string, _english?: string) {
 stopAudio(); await browserSpeech(text, locale, generation);
}
export async function refereeAudio(id: string | undefined, native: string, _english: string, language: Language) {
 stopAudio(); const request = generation;
 if (id) {
  for (const path of [`/audio/${id}.mp3`, `/audio/${id}-followup.mp3`]) {
   if (request !== generation) return;
   const audio = new Audio(path); activeAudio = audio;
   try { await audio.play(); if (request !== generation) { audio.pause(); return; } announce('Voice: Studio audio'); return; }
   catch { if (activeAudio === audio) activeAudio = null; }
  }
 }
 await browserSpeech(native, localeFor(language), request);
}
export async function confirmationChime() {
 const assets = import.meta.glob('/public/audio/zabaan-chime.mp3', { query: '?url', import: 'default' });
 const load = assets['/public/audio/zabaan-chime.mp3'];
 if (load) { try { const url = await load(); if (typeof url === 'string') { const audio = new Audio(url); activeAudio = audio; await audio.play(); return; } } catch { /* synthesized fallback */ } }
 try {
  const context = new AudioContext(); await context.resume();
  [660, 880].forEach((frequency, index) => {
   const oscillator = context.createOscillator(); const gain = context.createGain();
   oscillator.frequency.value = frequency; oscillator.connect(gain); gain.connect(context.destination);
   const start = context.currentTime + index * 0.13;
   gain.gain.setValueAtTime(0, start); gain.gain.linearRampToValueAtTime(0.12, start + 0.02); gain.gain.exponentialRampToValueAtTime(0.001, start + 0.4);
   oscillator.start(start); oscillator.stop(start + 0.4);
  });
  window.setTimeout(() => { void context.close().catch(() => {}); }, 700);
 } catch { /* audio permission is optional */ }
}
