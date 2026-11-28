import { useSyncExternalStore } from 'react';
import { getServerVoiceLabel, getVoiceLabel, subscribeVoice } from '@/lib/audioEngine';
export function VoiceIndicator() {
 const label = useSyncExternalStore(subscribeVoice, getVoiceLabel, getServerVoiceLabel);
 return label ? <span aria-live="polite" className="mt-2 inline-flex rounded-full border bg-muted px-2 py-1 text-[9px] text-muted-foreground">{label}</span> : null;
}
