export interface SpeechResult { isFinal: boolean; 0: { transcript: string } }
export interface Recognition { lang: string; continuous: boolean; interimResults: boolean; onresult: ((event: { resultIndex?: number; results: ArrayLike<SpeechResult> }) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null; start(): void; stop(): void; abort(): void }
export type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
export function microphoneMessage(error: string): string {
 if (error === 'not-allowed' || error === 'service-not-allowed') return 'Microphone permission is blocked. Please allow microphone access, or use Custom Text or Preset Demos below.';
 if (error === 'no-speech') return 'No speech was heard. Try again and speak clearly, or use a 1-Tap Demo.';
 if (error === 'network') return 'Voice recognition could not connect. Check your connection, or test the parser with custom text.';
 return 'Microphone unavailable. You can still use a 1-Tap Demo or test the parser with custom text.';
}
