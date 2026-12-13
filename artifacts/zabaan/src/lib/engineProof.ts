import { auditTerms, canLock, isMicCheck } from './rulesEngine';
import type { DealTerms } from '@/types/deal';
import type { UtteranceIntent } from './neuroSymbolic';
import type { ExtractionEngine } from './voiceClient';

export function localIntent(terms: DealTerms, previous: DealTerms | undefined, lock: boolean): UtteranceIntent {
  if (lock) return 'lock_command';
  if (isMicCheck(terms)) return 'mic_check';
  return previous ? 'correction' : 'new_deal';
}

export function snapshot(start: number, extractionEngine: ExtractionEngine, fallbackReason: string | null,
  intent: UtteranceIntent | undefined, terms?: DealTerms) {
  const latencyMs = performance.now() - start;
  const checks = terms && auditTerms(terms);
  return {
    extractionEngine, fallbackReason, latencyMs,
    intent: intent && ['new_deal', 'correction', 'lock_command', 'mic_check', 'non_deal_noise'].includes(intent) ? intent : null,
    financialMathVerified: checks?.find(check => check.id === 'math')?.passed ?? null,
    istDeadlineResolved: terms ? Boolean(terms.resolvedDeadlineIso) : null,
    sha256SealReady: terms ? canLock(terms) && typeof window.crypto?.subtle?.digest === 'function' : null,
  };
}
export type EngineProof = ReturnType<typeof snapshot>;
