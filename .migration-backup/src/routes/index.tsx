import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from 'react';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { AppHeader, AppFooter, TextFallback } from '@/components/app-overlays';
import { VoiceHome } from '@/components/voice-home';
import { DealAudit } from '@/components/deal-audit';
import { LockedCard } from '@/components/locked-card';
import { MicGuidance } from '@/components/mic-guidance';
export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: 'Zabaan | మాట — Your word is your bond' },
    { name: 'description', content: 'Speak, check and lock bilingual construction agreements. Private on-device contracts with milestone UPI payments, in Telugu and Hinglish.' },
    { property: 'og:title', content: 'Zabaan | మాట — A promise, made solid' },
    { property: 'og:description', content: 'Voice-first construction agreements, deterministic checks, and milestone payments. No sign-in or API keys.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: Index,
});
function Index() {
  return <ZabaanProvider><ZabaanApp /></ZabaanProvider>;
}
function ZabaanApp() {
  const { locked, terms } = useZabaan();
  const screen = locked ? 'locked' : terms ? 'audit' : 'home';
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [screen]);
  return <div className="app-frame"><AppHeader /><MicGuidance />{locked ? <LockedCard key={locked.id} /> : terms ? <DealAudit /> : <VoiceHome />}<AppFooter /><TextFallback /></div>;
}
