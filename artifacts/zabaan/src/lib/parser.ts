import type { DealTerms, MaterialOwner, Milestone, Trade } from '@/types/deal';
import { demoScenarios } from '@/data/demoScenarios';
import { normalizeSpeech } from '@/lib/spoken-numbers';
import { moneyMentions } from '@/lib/money';
import { normalizeNativeScript } from '@/lib/native-script';
export { normalizeSpeech } from '@/lib/spoken-numbers';
// Parse-only provenance: inferred values may be recalculated; explicit values never are.
// This is deliberately not serialized into the immutable agreement/hash or localStorage.
interface Evidence { inferredTotal: boolean; inferred: Set<string>; percent?: number }
const evidence = new WeakMap<DealTerms, Evidence>();
function contractorName(transcript: string): string | undefined {
 const honorific = transcript.match(/([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)\s+(?:garu|గారు|bhaiya|bhai|anna|ji|భాయ్|భయ్యా|भैया|भाई|जी|mestri|మేస్త్రి|मिस्त्री|mistri|sir|అన్న)(?=\s|[,.!।]|$)/iu)?.[1];
 const comma = transcript.match(/^\s*([\p{L}\p{M}]+(?:[ \t]+[\p{L}\p{M}]+)?)\s*,/u)?.[1];
 const preposition = transcript.match(/\b(?:to|with|for)\s+([\p{L}\p{M}]+)/iu)?.[1];
 const excluded = /^(?:total|advance|balance|sorry|material|materials|hello|hi|please|actually|contractor|homeowner|owner|client|painting|plumbing|waterproofing|labour|labor|the|a|mistri|मिस्त्री|thekedar|ठेकेदार|maalik|मालिक|पुताई|पेंटिंग|प्लंबिंग|बिजली|सिविल)\b/iu;
 for (const candidate of [honorific, comma, preposition]) {
  const name = candidate?.replace(/^(?:to|with|for|అంటే|వచ్చేసి|సో|painting|పెయింటింగ్|और|तो)\s+/iu, '').trim();
  if (name && !excluded.test(name)) return name;
 }
 return undefined;
}
function owner(text: string): MaterialOwner | null {
 const item = '(?:सामान|मटेरियल|पेंट|material|materials|paint)';
 const ownerActor = '(?:मकान\\s*मालिक|घर\\s*का\\s*मालिक|घर\\s*के\\s*मालिक|\\bmaalik\\b|\\bmalik\\b|\\bhomeowner\\b|\\bhome\\s+owner\\b|\\bowner\\b)';
 const contractorActor = '(?:ठेकेदार|कारीगर|\\bthekedar\\b|\\bkarigar\\b|\\bcontractor\\b|\\bpainter\\b)';
 const rules: [MaterialOwner, RegExp][] = [
  ['Homeowner', new RegExp(`maadhi|maade|\\bmemu\\b|nenu isthanu|మాది|మాదే|మాదె|మేము|మీది|మీదే|మీరే తెచ్చుకోండి|మీరు తెచ్చుకోండి|నేను ఓన్లీ లేబర్|ఓన్లీ లేబర్|లేబర్ మాత్రమే|labou?r only|only labou?r|sirf labou?r|सिर्फ मजदूरी|सिर्फ मज़दूरी|सिर्फ लेबर|without materials?|we (?:provide|supply) materials|मटेरियल आपका|${ownerActor}[^.!।]{0,25}${item}|${ownerActor}[^.!।]{0,25}(?:buys?|provides?|brings?|supplies?)\\s*${item}|${item}[^.!।]{0,25}${ownerActor}|(?:मेरा|मेरी|मेरे|हमारा|हमारी|हमारे|mera|meri|hamara|hamari)\\s+${item}|${item}\\s+(?:मेरा|मेरी|मेरे|हमारा|हमारी|हमारे|mera|meri|hamara|hamari)|(?:हम|मैं)\\s+(?:सामान|मटेरियल|पेंट)\\s+(?:देंगे|दूंगा|दूँगा|लाऊंगा|लाऊँगा|देगा)|सामग्री\\s+हम\\s+देंगे`, 'gu')],
  ['Contractor', new RegExp(`needhe|meedhe|నీదే|నేనే భరిస్తాను|గారు భరిస్తారు|నేనే తెస్తాను|మెటీరియల్ నాదే|విత్ మెటీరియల్|మెటీరియల్ తో|with materials?|including materials?|material included|materials included|included materials?|मटेरियल के साथ|सामान सहित|मटेरियल सहित|सामग्री सहित|material ke saath|material[^.!।]{0,25}(?:contractor|you provide)|${contractorActor}[^.!।]{0,25}${item}|${item}[^.!।]{0,25}${contractorActor}|${item}\\s+(?:aapka|tumhara|आपका|तुम्हारा)|(?:aapka|tumhara|आपका|तुम्हारा)\\s+${item}`, 'gu')],
  ['Split', /material[^.!।]{0,25}(?:split|share|both)|(?:सामान|मटेरियल|पेंट)[^.!।]{0,25}दोनों|ఇద్దరం|दोनों/gu],
 ];
 const matches = rules.flatMap(([value, pattern]) => Array.from(text.matchAll(pattern), match => ({ value, end: match.index! + match[0].length, length: match[0].length })));
 return matches.sort((a,b) => a.end - b.end || a.length - b.length).at(-1)?.value ?? null;
}
function cleanWorkScope(raw: string, extractedName: string | undefined, trade: Trade): string {
 let scope = raw;
 const boundary = /(?:₹\s*\d[\d,]*(?:\.\d+)?|(?<![\p{L}\p{M}])(?:rs\.?|inr)\s*\d[\d,]*(?:\.\d+)?|(?<![\p{L}\p{M}])(?:total|final|advance|balance|remaining|कुल|फाइनल|टोटल|एडवांस|अभी|बाकी|पहले)(?![\p{L}\p{M}]))/iu;
 const end = scope.search(boundary);
 if (end >= 0) scope = scope.slice(0, end);

 scope = scope
  .replace(/(?:एक\s+minute\s+हिंदी\s+में\s+बोलूंगा|एक\s+मिनट\s+हिंदी\s+में\s+बोलूंगा|no\s+wait|नहीं\s+नहीं|नही\s+नही)/giu, ' ')
  .replace(/^\s*(?:(?:भैया|भाई|भाईसाहब|अन्ना|सर|जी|hello|hi|hey|sir|bhaiya|bhai|anna)\s*[,،.!।:;-]?\s*)+/iu, '')
  .replace(/^\s*(?:मुझे|अच्छा|तो|और|एक मिनट)\s+/u, '')
  .replace(/^\s*[\p{L}\p{M}]+\s+(?:गरु|गారు|ji|जी|garu|sir)\s*[,،.!।:;-]\s*/iu, '');
 if (extractedName) {
  const escaped = extractedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  scope = scope.replace(new RegExp(`^\\s*${escaped}\\s*(?:garu|गారు|ji|जी|sir|भैया|भाई)?\\s*[,،.!।:;-]*\\s*`, 'iu'), '');
 }
 scope = scope.replace(/^\s*[\d०-९౦-౯]+\s*(?=BHK\b)/iu, match => match);
 scope = scope.replace(/\s+/gu, ' ').replace(/^[\s,،.!।:;-]+|[\s,،.!।:;-]+$/gu, '').trim();

 const cleanupWasNeeded = boundary.test(raw) || /(?:नहीं\s+नहीं|नही\s+नही|no\s+wait|एक\s+(?:minute|मिनट))/iu.test(raw);
 const bhk = scope.match(/\b([1-9]\d?)\s*BHK\b/iu);
 if (cleanupWasNeeded && bhk) {
  const tradeName: Record<Trade, string> = {
   Painting: 'Painting',
   Plumbing: 'Plumbing',
   Electrical: 'Electrical',
   'Civil Work': 'Civil Work',
  };
  if (/painting|पेंटिंग|पुताई|putai/iu.test(scope)) return `${bhk[1]}BHK Painting`;
  if (/plumbing|प्लंबिंग|नल/iu.test(scope)) return `${bhk[1]}BHK Plumbing`;
  if (/wiring|electrical|वायरिंग|बिजली/iu.test(scope)) return `${bhk[1]}BHK Electrical`;
  return `${bhk[1]}BHK ${tradeName[trade]}`;
 }
 return scope;
}
function deadline(text: string): string {
 if (/day after tomorrow/i.test(text)) return 'Day after tomorrow';
 const match = text.match(/(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(?:evening|morning|afternoon))?|itva+r|itwa+r|today|tomorrow|next week|this weekend|(?:in\s+|within\s+)?\d+\s*(?:days|weeks)(?:\s*(?:lopala|tak))?|repu|ellundi|ee varam|kal\b|parso|agle hafte|is+\s+hafte|\d{1,2}\s*(?:तारीख|tarikh)(?:\s*(?:तक|tak))?|(?:तारीख|tarikh)\s*\d{1,2}|(?:by|before|finish by|deadline)\s+\d{1,2}(?:[\/-]\d{1,2}(?:[\/-]\d{2,4})?|(?:st|nd|rd|th)|\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?)|(?:వచ్చే\s+)?(?:సోమవారం|మంగళవారం|బుధవారం|గురువారం|శుక్రవారం|శనివారం|ఆదివారం)(?:\s*(?:సాయంత్రం|ఉదయం))?|ఎల్లుండి|రేపు|వచ్చే వారం|\d+\s*రోజుల్లో(?:\s*లోపల)?|(?:अगले\s+)?(?:सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|इतवार)(?:\s*(?:शाम|सुबह))?|परसों|कल|इस हफ्ते|अगले हफ्ते|\d+\s*दिन(?:ों)?(?:\s*तक)?/i);
 if (!match?.[0]) return '';
 if (/^itva+r$|^itwa+r$/i.test(match[0])) return 'Sunday';
 return match[0].replace(/^by |^before |^finish by |^deadline /, '').replace(/\b[a-z]/g, c => c.toUpperCase());
}
function extractOwnerPhoneMatch(transcript: string): { raw: string; digits: string } | undefined {
 const cued = transcript.match(/(?:owner|customer|homeowner|client|whatsapp|phone|mobile|number|no\.?|contact|నెంబర్|నంబర్|ఫోన్|नंबर|मोबाइल|फोन)[\s:,-]*(?:\+?91[\s-]?)?0?(\d(?:[\s-]?\d){9})(?!\d)/iu);
 if (cued?.[1]) {
  const digits = cued[1].replace(/\D/g, '');
  if (digits.length === 10) return { raw: cued[1], digits };
 }
 const prefixed = transcript.match(/(?<!\d)\+91[\s-]?([6-9]\d{4}[\s-]?\d{5})(?!\d)/u);
 if (prefixed?.[1]) {
  const digits = prefixed[1].replace(/\D/g, '');
  if (digits.length === 10) return { raw: prefixed[0], digits };
 }
 const standalone = transcript.match(/(?<!\d)([6-9]\d{9})(?!\d)/u);
 if (standalone?.[1]) return { raw: standalone[1], digits: standalone[1] };
 return undefined;
}
export function parseTranscript(transcript: string, trade: Trade, previous?: DealTerms): DealTerms {
 const canonical = normalizeNativeScript(transcript);
 const ownerPhoneMatch = extractOwnerPhoneMatch(canonical);
 const canonicalForMoney = ownerPhoneMatch ? canonical.replace(ownerPhoneMatch.raw, ' ') : canonical;
 // Keep a currency context marker for ambiguous values that also look like years.
 const text = normalizeSpeech(canonicalForMoney.replace(/₹|\brs\.?(?=\s|\d)|\binr\b/gi, ' rupees '));
 const terms: DealTerms = previous ? { ...previous, milestones: previous.milestones.map(m => ({ ...m })) } : { homeownerName: 'Homeowner', contractorName: 'Local Contractor', trade, scope: canonical.split(/[.!?।]/)[0]?.trim() ?? canonical, totalAmount: 0, materialOwner: null, deadline: '', milestones: [] };
 if (ownerPhoneMatch) terms.ownerPhone = ownerPhoneMatch.digits;
 if (!previous) {
  if (/plumbing|పైపులు|ప్లంబింగ్|प्लंबिंग|(?<![\p{L}\p{M}])नल(?![\p{L}\p{M}])/u.test(text)) terms.trade = 'Plumbing';
  else if (/wiring|electrical|వైరింగ్|वायरिंग|बिजली/u.test(text)) terms.trade = 'Electrical';
  else if (/waterproof|civil work|civil|వాటర్.?ప్రూఫ్|वॉटरप्रूफिंग|वाटरप्रूफिंग|सिविल/u.test(text)) terms.trade = 'Civil Work';
  else if (/painting|putai|పెయింటింగ్|पेंटिंग|पुताई/u.test(text)) terms.trade = 'Painting';
 }
 const name = contractorName(canonical); if (name) terms.contractorName = name;
 if (!previous) {
  if (/3BHK.*(?:అపార్ట్మెంట్|apartment)/iu.test(canonical) && terms.trade === 'Painting') terms.scope = '3BHK Apartment Painting';
  else {
   const work = canonical.split(/[.!?।]/).find(part => /painting|putai|plumbing|wiring|electrical|waterproof|civil|mistri|పెయింటింగ్|ప్లంబింగ్|వైరింగ్|पेंटिंग|पुताई|प्लंबिंग|नल|वायरिंग|बिजली|वॉटरप्रूफिंग|वाटरप्रूफिंग|सिविल|मिस्त्री/iu.test(part));
   if (work) terms.scope = work.split(/(?<![\p{L}\p{M}])(?:total|cost|advance|మొత్తం|कुल|फाइनल|टोटल|एडवांस|पहले|अभी|बाकी)(?![\p{L}\p{M}])/iu)[0]!.trim() || `${terms.trade} Work`;
  }
  terms.scope = cleanWorkScope(terms.scope, name, terms.trade) || `${terms.trade} Work`;
 }
 const scenario = demoScenarios.find(d => text.includes(normalizeSpeech(d.spoken).slice(0, 35)));
 if (scenario) {
  terms.scope =
   scenario.id === 'vijayawada'
    ? 'Entire 2BHK · Asian Paints Apex painting'
    : scenario.id === 'guntur'
     ? 'Waterproofing · 2 bathrooms'
     : scenario.id === 'noida'
      ? 'Entire 3BHK · Havells wiring & lights'
      : 'Entire 3BHK · Asian Paints painting (Hindi)';
 }
 const materialOwner = owner(text); if (materialOwner) terms.materialOwner = materialOwner;
 const completion = deadline(text); if (completion) terms.deadline = completion;
 const priorEvidence = previous && evidence.get(previous);
 const source: Evidence = { inferredTotal: priorEvidence?.inferredTotal ?? false, inferred: new Set(priorEvidence?.inferred ?? []), percent: priorEvidence?.percent };
 const mentions = moneyMentions(text);
 const prices = mentions.filter(m => !m.percent);
 const explicit = prices.filter(m => m.kind === 'total').at(-1);
 if (mentions.length) {
  terms.milestones = terms.milestones.filter(m => !source.inferred.has(m.id));
  source.inferred.clear();
  if (explicit) { terms.totalAmount = explicit.amount; source.inferredTotal = false; }
  else if (!previous && prices.some(m => m.kind === 'unknown')) {
   // An uncued price is the deal price, not a room/date/quantity (already excluded).
   const price = prices.find(m => m.kind === 'unknown')!;
   terms.totalAmount = price.amount; price.kind = 'total'; source.inferredTotal = false;
  }
 }
 for (const mention of mentions) {
  if (mention.kind === 'total' || mention.kind === 'unknown') continue;
  if (mention.percent) { if (mention.kind === 'advance') source.percent = mention.amount; continue; }
  if (mention.kind === 'advance') source.percent = undefined;
  const milestone: Milestone = { id: mention.label.toLowerCase().replace(/\s/g, '-'), label: mention.label, amount: mention.amount, status: 'Pending' };
  const index = terms.milestones.findIndex(m => m.id === milestone.id);
  if (index >= 0) terms.milestones[index] = milestone; else terms.milestones.push(milestone);
 }
 if (mentions.length) {
  const infer = (id: string, label: string, amount: number) => {
   if (Number.isFinite(amount) && amount > 0) {
    terms.milestones.push({ id, label, amount: Math.round(amount * 100) / 100, status: 'Pending' });
    source.inferred.add(id);
   }
  };
  if (source.percent !== undefined && terms.totalAmount > 0 && !terms.milestones.some(m => m.id === 'advance')) {
   infer('advance', 'Advance', terms.totalAmount * source.percent / 100);
  }
  const advance = terms.milestones.find(m => m.id === 'advance');
  const balance = terms.milestones.find(m => m.id === 'on-completion');
  const sum = terms.milestones.reduce((sum, m) => sum + m.amount, 0);
  if (advance && balance && advance.amount >= 500 && balance.amount >= 500 && terms.totalAmount < Math.max(advance.amount, balance.amount)) {
   // Recover a fragmented total only; genuine conflicting totals remain auditable.
   const genuine = prices.filter(m => m.kind === 'total' && m.amount >= Math.max(advance.amount, balance.amount)).at(-1)?.amount
    ?? (previous && !priorEvidence?.inferredTotal && previous.totalAmount >= Math.max(advance.amount, balance.amount) ? previous.totalAmount : undefined);
   terms.totalAmount = genuine ?? Math.round(sum * 100) / 100; source.inferredTotal = genuine === undefined;
  }
  if ((!terms.totalAmount || source.inferredTotal) && advance && balance) {
   terms.totalAmount = Math.round(sum * 100) / 100; source.inferredTotal = true;
  }
  if (!balance && terms.totalAmount > sum) infer('on-completion', 'On completion', terms.totalAmount - sum);
  terms.milestones.sort((a, b) => a.id === 'advance' ? -1 : b.id === 'advance' ? 1 : a.id === 'on-completion' ? 1 : b.id === 'on-completion' ? -1 : 0);
 }
 if (!previous && !name && !scenario && terms.totalAmount > 0 && !/painting|putai|plumbing|wiring|electrical|waterproof|civil|mistri|పెయింటింగ్|ప్లంబింగ్|వైరింగ్|पेंटिंग|पुताई|प्लंबिंग|नल|वायरिंग|बिजली|वॉटरप्रूफिंग|वाटरप्रूफिंग|सिविल|मिस्त्री/i.test(terms.scope)) terms.scope = `${terms.trade} Work`;
 evidence.set(terms, source);
 return terms;
}
export type DraftPatch = Partial<Pick<DealTerms, 'contractorName' | 'ownerPhone' | 'totalAmount' | 'milestones' | 'materialOwner' | 'deadline'>>;
export function editDraft(previous: DealTerms, patch: DraftPatch): DealTerms {
 const next = { ...previous, ...patch, milestones: (patch.milestones ?? previous.milestones).map(m => ({ ...m })) };
 if ('ownerPhone' in patch && !patch.ownerPhone) delete next.ownerPhone;
 const prior = evidence.get(previous);
 evidence.set(next, { inferredTotal: patch.totalAmount === undefined && (prior?.inferredTotal ?? false), inferred: patch.milestones ? new Set() : new Set(prior?.inferred), percent: patch.milestones ? undefined : prior?.percent });
 return next;
}
export function englishSummary(terms: DealTerms): string {
 return `${terms.contractorName}: ${terms.scope}. Total ₹${terms.totalAmount.toLocaleString('en-IN')}. Materials: ${terms.materialOwner ?? 'not stated'}. Finish: ${terms.deadline || 'not stated'}.`;
}
