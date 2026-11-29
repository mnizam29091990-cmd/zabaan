import { sha256 } from '@/lib/cryptoHash';

export async function checkProof(payload: string, originalHash: string, tamper = false) {
 let candidate = payload;
 if (tamper) {
  // Work from a detached copy of the original immutable payload, not live payment status.
  const copy = JSON.parse(payload);
  if (!Number.isFinite(copy?.terms?.totalAmount)) throw new Error('Invalid agreement payload.');
  copy.terms.totalAmount += 1000;
  candidate = JSON.stringify(copy);
 }
 const computedHash = await sha256(candidate);
 return { originalHash, computedHash, matches: computedHash === originalHash };
}
