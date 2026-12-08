export type MoneyRole = 'total' | 'advance' | 'progress' | 'balance' | 'unknown';
export interface MoneyMention { amount: number; kind: MoneyRole; label: string; percent: boolean; currency: boolean }
const total = 'total|final|full|deal|package|quote|estimate|rate|cost|budget|mottam|mottham|poora|kul|మొత్తం|టోటల్|ఫైనల్|कुल|फाइनल|टोटल';
const advance = 'advance|token|booking|initial|upfront|first|ippudu|mundu|abhi|pehle|starting|అడ్వాన్స్|ముందుగా|ఇప్పుడు|एडवांस|अडवांस|अग्रिम|पहले|अभी';
const balance = 'balance|remaining|rest|after completion|completion|later|work ayyaka|taruvatha|kaam ke baad|baad mein|last|finish hone par|బ్యాలెన్స్|మిగిలిన|అయ్యాక|బాకీ|बाकी|बाद में|खत्म(?: होने पर)?|अंत|after';
const progress = 'after wiring|wiring ke baad|wiring|వైరింగ్(?:\\s*(?:తర్వాత|అయ్యాక))?|वायरिंग(?:\\s*के\\s*बाद)?|పుట్టీ(?:\\s*తర్వాత)?|after putty|తర్వాత|बाद(?!\\s+में)|बीच';
const cues = new RegExp(`(?<![\\p{L}\\p{M}])(?:${total}|${advance}|after completion|${progress}|${balance})(?![\\p{L}\\p{M}])`, 'gu');
const isTotal = new RegExp(`^(?:${total})$`);
const isAdvance = new RegExp(`^(?:${advance})$`);
const isBalance = new RegExp(`^(?:${balance})$`);
const nonPriceUnit = /^\s*(?:bhk|bathrooms?|rooms?|coats?|days?|weeks?|sq\.?\s*ft|sqft|square feet|bags?|litres?|liters?|రోజు|రోజుల్లో|दिन|हफ्ते|तारीख|tarikh|st\b|nd\b|rd\b|th\b|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![\p{L}\p{M}])/u;

export function moneyMentions(text: string): MoneyMention[] {
 const amounts = Array.from(text.matchAll(/(?<![\p{L}\p{M}\d/.-])\d+(?:\.\d+)?(?!\d|[/-]\d|\.\d)/gu)).filter(m => {
  const amount = Number(m[0]); const end = m.index! + m[0].length;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999 || /^\d{10,}$/.test(m[0])) return false;
  if (Number.isInteger(amount) && amount >= 1900 && amount <= 2100 && m[0].length === 4) {
   // A year is not money unless a nearby explicit payment/currency cue says otherwise.
   const prefix = text.slice(Math.max(0, m.index! - 25), m.index);
   const directlyCued = Array.from(prefix.matchAll(cues)).some(cue => prefix.length - cue.index! - cue[0].length <= 2);
   if (!directlyCued && !/(?:price|rupees|rs|inr|₹)\s*$/.test(prefix) && !/^\s*rupees?\b/.test(text.slice(end))) return false;
  }
  return !nonPriceUnit.test(text.slice(end)) && !/^\s*[/-]\s*\d/.test(text.slice(end));
 });
 return amounts.map((match, index) => {
  const position = match.index!; const end = position + match[0].length;
  const previous = amounts[index - 1]; const following = amounts[index + 1];
  const before = text.slice(previous ? previous.index! + previous[0].length : 0, position).split(/[.!?।,;]/).at(-1) ?? '';
  const after = text.slice(end, following?.index ?? text.length).split(/[.!?।,;]/)[0] ?? '';
  const prefix = Array.from(before.matchAll(cues)).at(-1); const suffix = Array.from(after.matchAll(cues))[0];
  const prefixDistance = prefix ? before.length - prefix.index! - prefix[0].length : Infinity;
  const suffixDistance = suffix?.index ?? Infinity;
  const cue = prefixDistance <= suffixDistance ? prefix?.[0] : suffix?.[0];
  let kind: MoneyRole = 'unknown'; let label = '';
  if (cue) {
   if (isTotal.test(cue)) kind = 'total';
   else if (isAdvance.test(cue)) { kind = 'advance'; label = 'Advance'; }
   else if (isBalance.test(cue)) { kind = 'balance'; label = 'On completion'; }
   else { kind = 'progress'; label = /wiring|వైరింగ్|वायरिंग/.test(cue) ? 'After wiring' : /putty|పుట్టీ/.test(cue) ? 'After putty' : 'Progress payment'; }
  }
  // ASR often puts a full stop between an amount and "give it now".
  if (kind === 'unknown' && /^\s*[.!।]?\s*(?:ఇప్పుడు\s+ఇచ్చేయండి|pay\s+now|give\s+(?:it\s+)?now|अभी\s+दे)/u.test(text.slice(end))) { kind = 'advance'; label = 'Advance'; }
  return { amount: Number(match[0]), kind, label, percent: /^\s*(?:%|percent\b|per cent\b)/.test(text.slice(end)), currency: /(?:₹|rupees|rs\.?|inr)\s*$/iu.test(text.slice(0, position)) };
 }).filter((mention, _, all) => mention.percent || mention.currency || mention.amount >= 100 || !all.some(other => !other.percent && other.amount >= 500))
   .filter((mention, index, all) => mention.kind !== 'total' || all.findLastIndex(other => other.kind === 'total' && other.amount === mention.amount) === index);
}
