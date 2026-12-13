import type { DealTerms, MaterialOwner, Milestone, Trade } from '@/types/deal';
import { demoScenarios } from '@/data/demoScenarios';
import { normalizeSpeech } from '@/lib/spoken-numbers';
import { moneyMentions, hasRelativeRemainderCue } from '@/lib/money';
import { normalizeNativeScript } from '@/lib/native-script';
import { markCalculatedRemainder } from '@/lib/rulesEngine';
import { formatDeadlineDisplay, parseDeadlineTemporal, resolveDeadline } from '@/lib/deadlineResolver';
export { normalizeSpeech } from '@/lib/spoken-numbers';
import { balanceDraft, evidence, inferredBalance, type Evidence } from './paymentDraft';
function contractorName(transcript: string): string | undefined {
 const honorific = transcript.match(/([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)\s+(?:garu|గారు|bhaiya|bhai|anna|ji|భాయ్|భయ్యా|भैया|भाई|जी|mestri|మేస్త్రి|मिस्त्री|mistri|sir|అన్న)(?=\s|[,.!।]|$)/iu)?.[1];
 const comma = transcript.match(/^\s*([\p{L}\p{M}]+(?:[ \t]+[\p{L}\p{M}]+)?)\s*,/u)?.[1];
 const preposition = transcript.match(/\b(?:to|with|for)\s+([\p{L}\p{M}]+)/iu)?.[1];
 const excluded = /^(?:total|advance|balance|sorry|material|materials|hello|hi|please|actually|contractor|homeowner|owner|client|painting|plumbing|waterproofing|labour|labor|the|a|mistri|मिस्त्री|thekedar|ठेकेदार|maalik|मालिक|पुताई|पेंटिंग|प्लंबिंग|बिजली|सिविल|electrician|plumber|painter|madam|bhaiya|bhai|anna|ये|यह)\b/iu;
 for (const candidate of [honorific, comma, preposition]) {
  const name = candidate?.replace(/^(?:to|with|for|అంటే|వచ్చేసి|సో|painting|పెయింటింగ్|और|तो)\s+/iu, '').trim();
  if (name && !excluded.test(name)) return name;
 }
 return undefined;
}
function owner(text: string): MaterialOwner | null {
 const clauses = text
  .split(/[.!?;।\n]+|(?<![\p{L}\p{M}])(?:sorry|no\s+wait|actually|नहीं\s+नहीं|nahi\s+nahi|का\s+मतलब|matlab|मतलब|కాదు\s+కాదు|kaadu\s+kaadu|ledhu\s+ledhu)(?![\p{L}\p{M}])/iu)
  .map(clause => clause.trim())
  .filter(Boolean);
 const anchor = /(?<![\p{L}\p{M}])(?:materials?|paint|wiring|wires?|pipes?|putty|cement|labou?r|mazdoori|coolie|samanu?|saamaan|maadhi|maade|memu|needhe|meedhe|सामान|समान|सामग्री|मटेरियल|पेंट|मजदूरी|मज़दूरी|लेबर|కూలీ|మెటీరియల్|సరుకు|పెయింట్|లేబర్|మాది|మాదే|మాదె|మేము|మీది|మీదే|మీరే\s*తెచ్చుకోండి|మీరు\s*తెచ్చుకోండి|నేనే\s*భరిస్తాను|గారు\s*భరిస్తారు|నేనే\s*తెస్తాను|నీదే)(?![\p{L}\p{M}])/iu;
 const negatedOwner = /(?<![\p{L}\p{M}])(?:(?:home\s*)?owner\s+(?:नहीं|नही|nahi|nahin|doesn'?t|don'?t|won'?t|kaadu|kadu|ivvaru|theeyaru|కాదు|ఇవ్వరు|తీయరు)|not\s+(?:the\s+)?(?:home\s*)?owner|(?:maalik|malik|मकान\s*मालिक|घर\s*का\s*मालिक|ఇంటి\s*యజమాని)\s+(?:नहीं|नही|nahi|nahin|kaadu|kadu|కాదు))(?![\p{L}\p{M}])/iu;
 const negatedContractor = /(?<![\p{L}\p{M}])(?:(?:contractor|thekedar|ठेकेदार)\s+(?:नहीं|नही|nahi|nahin|kaadu|kadu|కాదు)|(?:main|मैं)\s+(?:नहीं|नही|nahi|nahin)\s+(?:लाऊंगा|लाऊँगा|लाउंगा|launga|dunga)|(?:nenu|నేను)\s+(?:thenu|తేను|ivvanu|ఇవ్వను)|labou?r\s+only|only\s+labou?r|sirf\s+labou?r|sirf\s+mazdoori|सिर्फ\s+मजदूरी|सिर्फ\s+मज़दूरी|सिर्फ\s+लेबर|केवल\s+मजदूरी|केवल\s+मज़दूरी|coolie\s+matrame|కూలీ\s+మాత్రమే|నేను\s+ఓన్లీ\s+లేబర్|ఓన్లీ\s+లేబర్|లేబర్\s+మాత్రమే|bina\s+saa?maa?n|बिना\s+सामान|without\s+materials?)(?![\p{L}\p{M}])/iu;
 const contractorPositive = /(?<![\p{L}\p{M}])(?:needhe|meedhe|నీదే|నేనే\s*భరిస్తాను|గారు\s*భరిస్తారు|నేనే\s*తెస్తాను|నేనే\s*తెస్తా|nene\s+thestha|మెటీరియల్\s*నాదే|విత్\s*మెటీరియల్|మెటీరియల్\s*తో(?:\s*కలిపి)?|with\s+materials?|including\s+materials?|materials?\s+included|included\s+materials?|मटेरियल\s*के\s*साथ|सामान\s*सहित|मटेरियल\s*सहित|सामग्री\s*सहित|material\s+ke\s+saath|own\s+materials?|मैं\s*ला\s*लेता|मैं\s*लाऊंगा|मैं\s*लाऊँगा|मेरे\s*side\s*से|mere\s+side\s+se|naa\s+side|నా\s*side|market\s*(?:se|से)|contractor|thekedar|ठेकेदार|mistri|मिस्त्री|మేస్త్రి|electrician|painter|plumber|कारीगर|karigar|तुम्हारा|tumhara)(?![\p{L}\p{M}])/iu;
 const homeownerPositive = /(?<![\p{L}\p{M}])(?:maadhi|maade|memu|nenu\s+isthanu|మాది|మాదే|మాదె|మేము|మీది|మీదే|మీరే\s*తెచ్చుకోండి|మీరు\s*తెచ్చుకోండి|మీరు|మీరే|meeru|mee\s+side|ఇంటి\s*యజమాని|we\s+(?:provide|supply|buy)\s+materials?|(?:हम|hum)\s+(?:सामान|मटेरियल|पेंट|सामग्री)\s+(?:देंगे|denge)|(?:सामान|मटेरियल|पेंट|सामग्री|wires?\s+aur\s+lights?)\s+(?:हम|hum)\s+(?:देंगे|denge)|aapke\s+side|आपके\s*side\s*से|aap\s+laoge|मटेरियल\s*आपका|(?:paint|materials?)\s+mera|mera\s+(?:paint|materials?)|(?:पेंट|सामान|मटेरियल)\s+मेरा|homeowner|home\s+owner|owner|maalik|malik|customer|मकान\s*मालिक|घर\s*का\s*मालिक|घर\s*के\s*मालिक|मालिक)(?![\p{L}\p{M}])/iu;
 const splitPositive = /(?<![\p{L}\p{M}])(?:split|share|both|दोनों|ఇద్దరం)(?![\p{L}\p{M}])/iu;

 let resolved: MaterialOwner | null = null;
 for (const clause of clauses) {
  // Step A: Strict anchor guardrail — skip clauses with no materials/labour anchor.
  if (!anchor.test(clause)) continue;
  // Step B: Negation precedence — evaluate negations before positive keywords.
  if (negatedOwner.test(clause)) { resolved = 'Contractor'; continue; }
  if (negatedContractor.test(clause)) { resolved = 'Homeowner'; continue; }
  // Step C: Positive ownership (check split, contractor, homeowner).
  const hasSplit = splitPositive.test(clause);
  const hasContractor = contractorPositive.test(clause);
  const hasHomeowner = homeownerPositive.test(clause);
  if (hasSplit) { resolved = 'Split'; continue; }
  if (hasContractor && hasHomeowner) {
   // If both appear in one clause (e.g. "material maadhi, labour contractor"), take the later cue or explicit contractor supply.
   if (/own\s+materials?|मैं\s*ला\s*लेता|mere\s+side\s+se|मेरे\s*side\s*से|market\s*(?:se|से)|nene\s+thestha|నేనే\s*తెస్తా|naa\s+side/iu.test(clause)) resolved = 'Contractor';
   else if (/maadhi|maade|మాది|మాదే/iu.test(clause)) resolved = 'Homeowner';
   else resolved = 'Contractor';
  } else if (hasContractor) {
   resolved = 'Contractor';
  } else if (hasHomeowner) {
   resolved = 'Homeowner';
  }
 }
 return resolved;
}
export function detectVoiceLockCommand(text: string): boolean {
 return /(?<![\p{L}\p{M}])(?:lock\s+it|lock\s+the\s+deal|confirm\s+and\s+lock|seal\s+it|finalize|पक्का\s+करो|लॉक\s+करो|डील\s+लॉक|pakka\s+karo|lock\s+karo|confirm\s+karo|లాక్\s+చెయ్యి|ఖరారు\s+చేయి|lock\s+cheyyi|pakka\s+cheyyi|confirm\s+cheyyi)(?![\p{L}\p{M}])/iu.test(text);
}
const STAGE0_SERVICE_ONLY_TRADES = new Set<Trade>(['Auto / Cab', 'Delivery', 'Domestic Help']);
function cleanWorkScope(raw: string, extractedName: string | undefined, trade: Trade): string {
 let scope = raw;
 const boundary = /(?:₹\s*\d[\d,]*(?:\.\d+)?|(?<![\p{L}\p{M}])(?:rs\.?|inr)\s*\d[\d,]*(?:\.\d+)?|(?<![\p{L}\p{M}])(?:total|final|advance|balance|remaining|कुल|फाइनल|टोटल|एडवांस|अभी|बाकी|पहले|होता|pay\s+करना\s+है)(?![\p{L}\p{M}]))/iu;
 const end = scope.search(boundary);
 if (end >= 0) scope = scope.slice(0, end);

 scope = scope
  .replace(/(?:एक\s+minute\s+हिंदी\s+में\s+बोलूंगा|एक\s+मिनट\s+हिंदी\s+में\s+बोलूंगा|no\s+wait|नहीं\s+नहीं|नही\s+नही|thank\s+you|ठीक\s+है|pay\s+करना\s+है)/giu, ' ')
  .replace(/^\s*(?:(?:भैया|भाई|भाईसाहब|अन्ना|सर|जी|मैडम|hello|hi|hey|sir|madam|bhaiya|bhai|anna)\s*[,،.!।:;-]?\s*)+/iu, '')
  .replace(/^\s*(?:ये|यह)\s+[\p{L}\p{M}]+\s+का\s+काम\s+है\s*[,،.!।:;-]?\s*/iu, '')
  .replace(/^\s*(?:मुझे|अच्छा|तो|और|एक मिनट)\s+/u, '')
  .replace(/^\s*[\p{L}\p{M}]+\s+(?:गरु|गారు|ji|जी|garu|sir)\s*[,،.!।:;-]\s*/iu, '')
  .replace(/\b(?:madam|sir)\b/giu, ' ');
 if (extractedName) {
  const escaped = extractedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  scope = scope.replace(new RegExp(`^\\s*${escaped}\\s*(?:garu|गారు|ji|जी|sir|भैया|भाई)?\\s*[,،.!।:;-]*\\s*`, 'iu'), '');
 }
 scope = scope.replace(/^\s*[\d०-९౦-౯]+\s*(?=BHK\b)/iu, match => match);
 scope = scope.replace(/\s+/gu, ' ').replace(/^[\s,،.!।:;-]+|[\s,،.!।:;-]+$/gu, '').trim();

 if (trade === 'Electrical' && /fan\s+repair/iu.test(raw) && /wiring/iu.test(raw)) {
  return 'Electrician · Fan repair & wiring change';
 }

 const cleanupWasNeeded = boundary.test(raw) || /(?:नहीं\s+नहीं|नही\s+नही|no\s+wait|kaadu|एक\s+(?:minute|मिनट))/iu.test(raw);
 const bhk = scope.match(/\b([1-9]\d?)\s*BHK\b/iu);
 if (cleanupWasNeeded && bhk) {
  if (/painting|पेंटिंग|पुताई|putai/iu.test(scope)) return `${bhk[1]}BHK Painting`;
  if (/plumbing|प्लंबिंग|नल/iu.test(scope)) return `${bhk[1]}BHK Plumbing`;
  if (/wiring|electrical|वायरिंग|बिजली/iu.test(scope)) return `${bhk[1]}BHK Electrical`;
  return `${bhk[1]}BHK ${trade}`;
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
function extractOwnerPhoneMatch(transcript: string): { raw: string; digits: string; tailRaw?: string } | undefined {
 const applyTailCorrection = (baseDigits: string, rawMatch: string, matchEnd: number) => {
  const after = transcript.slice(matchEnd, Math.min(transcript.length, matchEnd + 80));
  const tailMatch = after.match(/(?<!\d)(\d{4,8})\s*,?\s*(?:sorry|no\s+wait|కాదు|नहीं)/iu)
   ?? after.match(/(?:sorry|no\s+wait|కాదు|नहीं)\s*,?\s*(\d{4,8})(?!\d)/iu);
  if (tailMatch?.[1]) {
   const tail = tailMatch[1];
   return {
    raw: rawMatch,
    digits: `${baseDigits.slice(0, 10 - tail.length)}${tail}`,
    tailRaw: tailMatch[0],
   };
  }
  return { raw: rawMatch, digits: baseDigits };
 };
 const cued = transcript.match(/(?:owner|customer|homeowner|client|whatsapp|phone|mobile|number|no\.?|contact|నెంబర్|నంబర్|ఫోన్|नंबर|मोबाइल|फोन)[\s:,-]*(?:\+?91[\s-]?)?0?(\d(?:[\s-]?\d){9})(?!\d)/iu);
 if (cued?.[1] && cued.index !== undefined) {
  const digits = cued[1].replace(/\D/g, '');
  if (digits.length === 10) return applyTailCorrection(digits, cued[1], cued.index + cued[0].length);
 }
 const prefixed = transcript.match(/(?<!\d)\+91[\s-]?([6-9]\d{4}[\s-]?\d{5})(?!\d)/u);
 if (prefixed?.[1] && prefixed.index !== undefined) {
  const digits = prefixed[1].replace(/\D/g, '');
  if (digits.length === 10) return applyTailCorrection(digits, prefixed[0], prefixed.index + prefixed[0].length);
 }
 const standalone = transcript.match(/(?<!\d)([6-9]\d{9})(?!\d)/u);
 if (standalone?.[1] && standalone.index !== undefined) {
  return applyTailCorrection(standalone[1], standalone[1], standalone.index + standalone[0].length);
 }
 return undefined;
}
export function parseTranscript(transcript: string, trade: Trade, previous?: DealTerms): DealTerms {
 const canonical = normalizeNativeScript(transcript);
 const ownerPhoneMatch = extractOwnerPhoneMatch(canonical);
 let canonicalForMoney = ownerPhoneMatch ? canonical.replace(ownerPhoneMatch.raw, ' ') : canonical;
 if (ownerPhoneMatch?.tailRaw) canonicalForMoney = canonicalForMoney.replace(ownerPhoneMatch.tailRaw, ' ');
 // Keep a currency context marker for ambiguous values that also look like years.
 const text = normalizeSpeech(canonicalForMoney.replace(/₹|\brs\.?(?=\s|\d)|\binr\b/gi, ' rupees '));
 const terms: DealTerms = previous ? { ...previous, milestones: previous.milestones.map(m => ({ ...m })) } : { homeownerName: 'Homeowner', contractorName: 'Local Contractor', trade, scope: canonical.split(/[.!?।]/)[0]?.trim() ?? canonical, totalAmount: 0, materialOwner: null, deadline: '', milestones: [] };
 if (ownerPhoneMatch) terms.ownerPhone = ownerPhoneMatch.digits;
 if (!previous) {
  if (/plumbing|పైపులు|ప్లంబింగ్|प्लंबिंग|(?<![\p{L}\p{M}])नल(?![\p{L}\p{M}])/iu.test(text)) terms.trade = 'Plumbing';
  else if (/ac\s+(?:repair|gas|service|refill|install)|air\s+condition|एसी|ఏసీ/iu.test(text)) terms.trade = 'AC Repair';
  else if (/wiring|electrical|electrician|इलेक्ट्रीशियन|వైరింగ్|वायरिंग|बिजली/iu.test(text)) terms.trade = 'Electrical';
  else if (/carpenter|carpentry|wardrobe|cupboard|furniture|woodwork|door\s+repair|बढ़ई|कारपेंटर|వడ్రంగి/iu.test(text)) terms.trade = 'Carpentry';
  else if (/waterproof|civil work|civil|వాటర్.?ప్రూఫ్|वॉटरप्रूफिंग|वाटरप्रूफिंग|सिविल/iu.test(text)) terms.trade = 'Civil Work';
  else if (/\b(?:auto|autorickshaw|cab|taxi|fare|drop\s+to)\b|ऑटो|कैब|ఆటో|క్యాబ్/iu.test(text)) terms.trade = 'Auto / Cab';
  else if (/\b(?:maid|cook|househelp|domestic\s+help|cleaning\s+lady)\b|कामवाली|रसोइया|పనిమనిషి/iu.test(text)) terms.trade = 'Domestic Help';
  else if (/\b(?:tailor|tailoring|blouse|stitch(?:ing)?|alteration)\b|दर्जी|టైలర్/iu.test(text)) terms.trade = 'Tailoring';
  else if (/\b(?:catering|caterer|tiffin)\b|कैटरिंग|కేటరింగ్/iu.test(text)) terms.trade = 'Catering';
  else if (/\b(?:delivery|courier|parcel|tempo|shifting)\b|डिलीवरी|డెలివరీ/iu.test(text)) terms.trade = 'Delivery';
  else if (/painting|putai|పెయింటింగ్|पेंटिंग|पुताई/iu.test(text)) terms.trade = 'Painting';
 }
 const name = contractorName(canonical); if (name) terms.contractorName = name;
 if (!previous) {
  if (/3BHK.*(?:అపార్ట్మెంట్|apartment)/iu.test(canonical) && terms.trade === 'Painting') terms.scope = '3BHK Apartment Painting';
  else {
   const work = canonical.split(/[.!?।]/).find(part => /painting|putai|plumbing|wiring|electrical|electrician|fan\s+repair|carpenter|carpentry|wardrobe|furniture|ac\s+(?:repair|gas|service|refill)|auto|cab|taxi|maid|cook|tailor|catering|delivery|waterproof|civil|mistri|పెయింటింగ్|ప్లంబింగ్|వైరింగ్|पेंटिंग|पुताई|प्लंबिंग|नल|वायरिंग|बिजली|इलेक्ट्रीशियन|वॉटरप्रूफिंग|वाटरप्रूफिंग|सिविल|मिस्त्री|एसी|ऑटो|कैब|ఆటో|క్యాబ్|ఏసీ/iu.test(part));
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
 const materialOwner = owner(text);
 if (materialOwner) {
  terms.materialOwner = materialOwner;
  delete terms.materialsNotApplicable;
 } else if (terms.materialOwner === null && STAGE0_SERVICE_ONLY_TRADES.has(terms.trade)) {
  terms.materialsNotApplicable = true;
 }
 const completion = deadline(text);
 if (completion) {
  terms.deadline = completion;
  const resolved = resolveDeadline(parseDeadlineTemporal(canonical) ?? parseDeadlineTemporal(completion));
  if (resolved) {
   terms.resolvedDeadline = resolved.display;
   terms.resolvedDeadlineIso = resolved.isoDate;
  } else {
   delete terms.resolvedDeadline;
   delete terms.resolvedDeadlineIso;
  }
 }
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
  // Named milestone slots (advance, midWork, completion) with latest-wins deduplication.
  const index = mention.kind === 'progress'
   ? terms.milestones.findIndex(m => m.id !== 'advance' && m.id !== 'on-completion')
   : terms.milestones.findIndex(m => m.id === milestone.id);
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
  if (advance && balance && terms.totalAmount < 500 && advance.amount >= 500 && balance.amount >= 500 && terms.totalAmount < Math.max(advance.amount, balance.amount)) {
   // Recover a fragmented total only; genuine conflicting totals remain auditable.
   const genuine = prices.filter(m => m.kind === 'total' && m.amount >= Math.max(advance.amount, balance.amount)).at(-1)?.amount
    ?? (previous && !priorEvidence?.inferredTotal && previous.totalAmount >= Math.max(advance.amount, balance.amount) ? previous.totalAmount : undefined);
   terms.totalAmount = genuine ?? Math.round(sum * 100) / 100; source.inferredTotal = genuine === undefined;
  }
  if ((!terms.totalAmount || source.inferredTotal) && advance && balance) {
   terms.totalAmount = Math.round(sum * 100) / 100; source.inferredTotal = true;
  }
  if (!balance && terms.totalAmount > sum) {
   const computedCompletion = Math.round((terms.totalAmount - sum) * 100) / 100;
   infer('on-completion', 'On completion', computedCompletion);
   if (advance && hasRelativeRemainderCue(text)) {
    markCalculatedRemainder(terms, {
     total: terms.totalAmount,
     deducted: Math.round(sum * 100) / 100,
     completion: computedCompletion,
    });
   }
  }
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
 if ('materialOwner' in patch && patch.materialOwner !== null) delete next.materialsNotApplicable;
 if ('deadline' in patch) {
  const resolved = next.deadline.trim() ? resolveDeadline(parseDeadlineTemporal(next.deadline)) : null;
  if (resolved) {
   next.resolvedDeadline = resolved.display;
   next.resolvedDeadlineIso = resolved.isoDate;
  } else {
   delete next.resolvedDeadline;
   delete next.resolvedDeadlineIso;
  }
 }
 const prior = evidence.get(previous);
 const inferred = new Set(prior?.inferred);
 const changed = (id: string) => next.milestones.find(m => m.id === id)?.amount !== previous.milestones.find(m => m.id === id)?.amount;
 for (const id of inferred) if (changed(id)) inferred.delete(id);
 const derive = (inferredBalance(previous) && !changed('on-completion')) ||
   (next.milestones.length === 1 && next.milestones[0]?.id === 'advance');
 balanceDraft(next, { inferredTotal: patch.totalAmount === undefined && (prior?.inferredTotal ?? false), inferred, percent: changed('advance') ? undefined : prior?.percent }, derive);
 return next;
}
export function englishSummary(terms: DealTerms): string {
 return `${terms.contractorName}: ${terms.scope}. Total ₹${terms.totalAmount.toLocaleString('en-IN')}. Materials: ${terms.materialOwner ?? (terms.materialsNotApplicable ? 'Service-only' : 'not stated')}. Finish: ${formatDeadlineDisplay(terms.deadline, terms.resolvedDeadline) || 'not stated'}.`;
}
