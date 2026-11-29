import type { DealTerms } from '@/types/deal';
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, canonicalize(entry)]));
  return value;
}
export function canonicalPayload(terms: DealTerms, transcript: string, timestamp: string): string {
  if (!Number.isFinite(terms.totalAmount) || terms.totalAmount <= 0 || !terms.milestones.length || terms.milestones.some(m => !Number.isFinite(m.amount) || m.amount <= 0)) {
    throw new Error('Cannot hash an agreement with invalid or zero payment amounts.');
  }
  return JSON.stringify(canonicalize({ terms, transcript, timestamp }));
}
export async function sha256(payload: string): Promise<string> {
  const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
