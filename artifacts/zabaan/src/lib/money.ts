export type MoneyRole = 'total' | 'advance' | 'progress' | 'balance' | 'unknown';
export interface MoneyMention { amount: number; kind: MoneyRole; label: string; percent: boolean; currency: boolean }
const clauseBreak = /[.!?।,;\n]+|(?<![\p{L}\p{M}])(?:sorry|no\s+wait|actually|नहीं\s+नहीं|nahi\s+nahi|का\s+मतलब|matlab|मतलब|కాదు\s+కాదు|kaadu\s+kaadu|ledhu\s+ledhu|kaadu)(?![\p{L}\p{M}])/iu;
const total = 'total|fare|charge|final|full|deal|package|quote|estimate|rate|cost|budget|mottam|mottham|motham|poora|kul|hota|మొత్తం|టోటల్|ఫైనల్|कुल|पूरा|होता|फाइनल|टोटल';
const advance = 'advance|token|booking|initial|upfront|first|ippudu|ipudu|mundu|abhi|ab|pehle|starting|అడ్వాన్స్|ఎడ్వాన్స్|ముందుగా|ముందు|ఇప్పుడు|एडवांस|अडवांस|अग्रिम|पहले|अभी|अब';
const balance = 'balance|remaining|rest|after completion|on completion|after work|completion|later|work ayyaka|pani ayyaka|taruvatha|tarvata|kaam hone ke baad|kaam ke baad|baad mein|baad me|last|finish hone par|(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)\\s+(?:pay|roju|ko)|బ్యాలెన్స్|మిగిలిన|మిగతా|migatha|పూర్తయ్యాక|అయ్యాక|తర్వాత|బాకీ|baaki|बाकी|बचा\\s*हुआ|bacha\\s*hua|काम होने के बाद|काम के बाद|बाद में|खत्म(?: होने पर)?|अंत|after';
const progress = 'after wiring|wiring ke baad|వైరింగ్\\s*(?:తర్వాత|అయ్యాక)|वायरिंग\\s*के\\s*बाद|పుట్టీ\\s*తర్వాత|after putty|halfway|aadha kaam|आधा काम|madhyalo|మధ్యలో|second coat|after primer|बीच में|at\\s+50%|50%\\s*(?:work|done|kaam|काम)';
const remainderPhrasePattern = /(?<![\p{L}\p{M}])(?:మిగతా|migatha|బాకీ|baaki|बाकी|बचा\s*हुआ|bacha\s*hua|remaining|rest\s+of(?:\s+the)?|balance\s+amount|ఎంత\s*ఉంటుందో\s*అంత)(?![\p{L}\p{M}])/iu;
const retractedToRemainderPattern = /^\s*(?:rupees?\s*)?[,،.!?।;\s-]*(?:sorry|no\s+wait|actually|नहीं(?:\s+नहीं)?|nahi(?:\s+nahi)?|కాదు(?:\s+కాదు)?|kaadu(?:\s+kaadu)?|ledhu(?:\s+ledhu)?)[,،.!?।;\s-]*(?:మిగతా|migatha|బాకీ|baaki|बाकी|बचा\s*हुआ|bacha\s*hua|remaining|rest\s+of(?:\s+the)?|balance\s+amount|ఎంత\s*ఉంటుందో\s*అంత)(?![\p{L}\p{M}])/iu;

export function hasRelativeRemainderCue(text: string): boolean {
 return remainderPhrasePattern.test(text);
}
const cues = new RegExp(`(?<![\\p{L}\\p{M}])(?:${total}|${advance}|after completion|on completion|after work|${progress}|${balance})(?![\\p{L}\\p{M}])`, 'gu');
const isTotal = new RegExp(`^(?:${total})$`);
const isAdvance = new RegExp(`^(?:${advance})$`);
const isBalance = new RegExp(`^(?:${balance})$`);
const nonPriceUnit = /^\s*(?:am|pm|bhk|bathrooms?|rooms?|coats?|days?|weeks?|sq\.?\s*ft|sqft|square feet|bags?|litres?|liters?|రోజు|రోజుల్లో|दिन|हफ्ते|तारीख|tarikh|st\b|nd\b|rd\b|th\b|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![\p{L}\p{M}])/u;

export function moneyMentions(text: string): MoneyMention[] {
 const amounts = Array.from(text.matchAll(/(?<![\p{L}\p{M}\d/.-])\d+(?:\.\d+)?(?!\d|[/-]\d|\.\d)/gu)).filter(m => {
  const amount = Number(m[0]); const end = m.index! + m[0].length;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999 || /^\d{10,}$/.test(m[0])) return false;
  if (Number.isInteger(amount) && amount >= 1900 && amount <= 2100 && m[0].length === 4) {
   // A year is not money unless a nearby explicit payment/currency cue says otherwise.
   const prefix = text.slice(Math.max(0, m.index! - 25), m.index);
   const suffix = text.slice(end, Math.min(text.length, end + 20));
   const directlyCued = Array.from(prefix.matchAll(cues)).some(cue => prefix.length - cue.index! - cue[0].length <= 2);
   const suffixCued = /^[\s-]*(?:rupees?\b|रुपये|रुपए|होता|hota\b|cost\b|total\b|final\b|में(?![\p{L}\p{M}])|లో(?![\p{L}\p{M}]))/u.test(suffix);
   if (!directlyCued && !suffixCued && !/(?:price|rupees|rs|inr|₹)\s*$/.test(prefix)) return false;
  }
  // Discard a balance number immediately retracted with "sorry / nahi / kaadu" + remainder phrase.
  if (retractedToRemainderPattern.test(text.slice(end, Math.min(text.length, end + 60)))) return false;
  return !nonPriceUnit.test(text.slice(end)) && !/^\s*[/-]\s*\d/.test(text.slice(end));
 });
 let prevConsumedSuffix = false;
 return amounts.map((match, index) => {
  const position = match.index!; const end = position + match[0].length;
  const previous = amounts[index - 1]; const following = amounts[index + 1];
  const before = text.slice(previous ? previous.index! + previous[0].length : 0, position).split(clauseBreak).at(-1) ?? '';
  const after = text.slice(end, following?.index ?? text.length).split(clauseBreak)[0] ?? '';
  const prefixMatches = Array.from(before.matchAll(cues));
  const prefix = (prevConsumedSuffix && prefixMatches.length === 1 && prefixMatches[0]!.index! <= 2) ? undefined : prefixMatches.at(-1);
  const suffix = Array.from(after.matchAll(cues))[0];
  const prefixDistance = prefix ? before.length - prefix.index! - prefix[0].length : Infinity;
  const suffixDistance = suffix?.index ?? Infinity;
  const useSuffix = Boolean(suffix && suffixDistance < prefixDistance);
  const cue = useSuffix ? suffix?.[0] : prefix?.[0];
  let kind: MoneyRole = 'unknown'; let label = '';
  // "2000 में अब 1000" / "1500-లో remaining" / "out of 2000" refers to the total pool, not an advance payment.
  if (/^[\s-]*(?:rupees?\s*)?(?:में|मे|mein|me|lo|లో|out\s+of)(?![\p{L}\p{M}])/u.test(after)) {
   kind = 'total';
   prevConsumedSuffix = false;
  } else if (cue) {
   prevConsumedSuffix = useSuffix;
   if (isTotal.test(cue)) kind = 'total';
   else if (isAdvance.test(cue)) { kind = 'advance'; label = 'Advance'; }
   else if (isBalance.test(cue)) { kind = 'balance'; label = 'On completion'; }
   else { kind = 'progress'; label = /wiring|వైరింగ్|वायरिंग/.test(cue) ? 'After wiring' : /putty|పుట్టీ/.test(cue) ? 'After putty' : 'Progress payment'; }
  } else {
   prevConsumedSuffix = false;
  }
  // ASR often puts a full stop between an amount and "give it now".
  if (kind === 'unknown' && /^\s*[.!।]?\s*(?:ఇప్పుడు\s+ఇచ్చేయండి|pay\s+now|give\s+(?:it\s+)?now|अभी\s+दे)/u.test(text.slice(end))) { kind = 'advance'; label = 'Advance'; }
  return { amount: Number(match[0]), kind, label, percent: /^\s*(?:%|percent\b|per cent\b)/.test(text.slice(end)), currency: /(?:₹|rupees|rs\.?|inr)\s*$/iu.test(text.slice(0, position)) };
 }).filter((mention, _, all) => mention.percent || mention.currency || mention.amount >= 100 || !all.some(other => !other.percent && other.amount >= 500))
   .filter((mention, index, all) => mention.kind !== 'total' || all.findLastIndex(other => other.kind === 'total' && other.amount === mention.amount) === index);
}
