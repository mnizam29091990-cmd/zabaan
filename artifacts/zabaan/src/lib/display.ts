import { rupees, type DealTerms } from '@/types/deal';

/** Human-readable IST time for display only; the hashed payload keeps the raw ISO string. */
export function formatIST(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
  }) + ' IST';
}

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** When the parser fell back to the whole transcript as scope, show a concise label instead of repeating it. */
export function displayScope(terms: DealTerms, transcript: string): string {
  const scope = terms.scope.trim();
  if (!scope || normalize(scope) === normalize(transcript)) return `${terms.trade} · ${terms.contractorName} (${rupees(terms.totalAmount)})`;
  return scope;
}

const UPI_ID = /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$/;
export const isValidUpiId = (value: string) => UPI_ID.test(value.trim());

export function upiUri(upiId: string, payee: string, amount: number, label: string): string {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('A UPI payment must have a positive, finite amount.');
  // The UPI ID is validated, so it is left unencoded: some UPI apps reject "%40" in pa.
  return `upi://pay?pa=${upiId.trim()}&pn=${encodeURIComponent(payee)}&am=${amount}&cu=INR&tn=${encodeURIComponent(`Zabaan-${label}`)}`;
}

/** Normalize an Indian mobile input to up to 10 local digits (stripping optional +91 or leading 0). */
export function normalizeIndianPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export const isValidIndianPhone = (value: string): boolean => /^\d{10}$/.test(normalizeIndianPhone(value));

export function formatIndianPhone(value: string): string {
  const digits = normalizeIndianPhone(value);
  if (!digits) return '';
  if (digits.length <= 5) return `+91 ${digits}`;
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}
