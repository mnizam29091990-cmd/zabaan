import type { DealTerms, MaterialOwner, Milestone, Trade } from '@/types/deal';
import { demoScenarios } from '@/data/demoScenarios';
import { normalizeSpeech } from '@/lib/spoken-numbers';
export { normalizeSpeech } from '@/lib/spoken-numbers';
const totalCue = /total|final|మొత్తం|టోటల్|ఫైనల్|कुल|फाइनल/;
const cues = /total|మొత్తం|టోటల్|कुल|advance|అడ్వాన్స్|ముందుగా|ఇప్పుడు|एडवांस|अडवांस|अग्रिम|अभी|balance|remaining|final|ఫైనల్|फाइनल|బ్యాలెన్స్|మిగిలిన|అయ్యాక|బాకీ|बाकी|खत्म|अंत|after completion|completion|finish|work ayyaka|taruvatha|వైరింగ్\s*తర్వాత|వైరింగ్|వైరింగ్\s*అయ్యాక|తర్వాత|after wiring|wiring ke baad|wiring|वायरिंग\s*के\s*बाद|वायरिंग|పుట్టీ\s*తర్వాత|పుట్టీ|after|बाद|बीच/g;
function owner(text: string): MaterialOwner | null {
 if (/material.{0,25}(split|share|both)|ఇద్దరం|दोनों/.test(text)) return 'Split';
 if (/maadhi|maade|\bmemu\b|మాది|మాదే|మాదె|మేము|లేబర్ మాత్రమే|labou?r only|only labou?r|sirf labou?r|సిర్ఫ్|సామగ్రి మాది|\bhomeowner\b|\bowner\b|we (provide|supply) materials|hum denge|हम देंगे|हमारा|मेरा|सिर्फ लेबर/.test(text)) return 'Homeowner';
 if (/needhe|meedhe|మీది|మీదే|నీదే|మెటీరియల్ తో|with materials?|included|contractor (provides|includes|supplies)|aapka|tumhara|आपका|तुम्हारा|मटेरियल के साथ|material.{0,25}(contractor|you provide)/.test(text)) return 'Contractor';
 return null;
}
function deadline(text: string): string {
 const match = text.match(/(?:next\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s+(?:evening|morning|afternoon))?|tomorrow|next week|\d+\s*(?:days|weeks)(?:\s*(?:lopala|tak))?|(?:by|before|finish by|deadline)\s+\d{1,2}[\/-]\d{1,2}(?:[\/-]\d{2,4})?|(?:వచ్చే\s+)?(?:సోమవారం|మంగళవారం|బుధవారం|గురువారం|శుక్రవారం|శనివారం|ఆదివారం)(?:\s*(?:సాయంత్రం|ఉదయం))?|ఎల్లుండి|రేపు|వచ్చే వారం|\d+\s*రోజుల్లో(?:\s*లోపల)?|(?:अगले\s+)?(?:सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार)(?:\s*(?:शाम|सुबह))?|परसों|कल|अगले हफ्ते|\d+\s*दिन(?:ों)?(?:\s*तक)?/i);
 return match?.[0]?.replace(/^by |^before |^finish by |^deadline /, '').replace(/\b[a-z]/g, c => c.toUpperCase()) ?? '';
}
interface MoneyMention { amount: number; kind: 'total' | 'advance' | 'progress' | 'balance' | 'unknown'; label: string }
function moneyMentions(text: string): MoneyMention[] {
 const amounts = Array.from(text.matchAll(/(?<![\d/\-])\d+(?:\.\d+)?(?![\d/\-])/g)).filter(m => {
  const end = (m.index ?? 0) + m[0].length;
  return !/^(?:\s*(?:bhk|days|weeks|రోజు|दिन)|[\/\-]\d)/.test(text.slice(end));
 });
 return amounts.map((match, index) => {
  const position = match.index ?? 0; const end = position + match[0].length;
  const previous = amounts[index - 1]; const following = amounts[index + 1];
  const before = text.slice(previous ? (previous.index ?? 0) + previous[0].length : 0, position).split(/[.!?।]/).at(-1) ?? '';
  const after = text.slice(end, following?.index ?? text.length).split(/[.!?।]/)[0] ?? '';
  const prefix = Array.from(before.matchAll(cues)).at(-1); const suffix = Array.from(after.matchAll(cues))[0];
  const prefixDistance = prefix ? before.length - (prefix.index ?? 0) - prefix[0].length : Infinity;
  const suffixDistance = suffix?.index ?? Infinity;
  const cue = prefixDistance <= suffixDistance ? prefix?.[0] : suffix?.[0];
  let kind: MoneyMention['kind'] = 'unknown'; let label = '';
  if (cue) {
   if (totalCue.test(cue)) { kind = /final|ఫైనల్|फाइनल/.test(cue) && amounts.slice(0, index).some(m => Number(m[0]) >= 100) ? 'balance' : 'total'; label = 'On completion'; }
   else if (/advance|అడ్వాన్స్|ముందుగా|ఇప్పుడు|एडवांस|अडवांस|अग्रिम|अभी/.test(cue)) { kind = 'advance'; label = 'Advance'; }
   else if (/wiring|వైరింగ్|वायरिंग|పుట్టీ|बीच|^after$|^తర్వాత$|^बाद$/.test(cue)) { kind = 'progress'; label = /పుట్టీ/.test(cue) ? 'After putty' : /wiring|వైరింగ్|वायरिंग/.test(cue) ? 'After wiring' : 'Progress payment'; }
   else { kind = 'balance'; label = 'On completion'; }
  }
  return { amount: Number(match[0]), kind, label };
 });
}
export function parseTranscript(transcript: string, trade: Trade, previous?: DealTerms): DealTerms {
 const text = normalizeSpeech(transcript);
 const terms: DealTerms = previous ? { ...previous, milestones: previous.milestones.map(m => ({ ...m })) } : { homeownerName: 'Homeowner', contractorName: 'Local Contractor', trade, scope: transcript.split(/[.!।]/)[0]?.trim() ?? transcript, totalAmount: 0, materialOwner: null, deadline: '', milestones: [] };
 if (!previous) {
  if (/plumbing|పైపులు|ప్లంబింగ్|प्लंबिंग/.test(text)) terms.trade = 'Plumbing';
  else if (/wiring|electrical|వైరింగ్|वायरिंग/.test(text)) terms.trade = 'Electrical';
  else if (/waterproof|civil work|వాటర్.?ప్రూఫ్/.test(text)) terms.trade = 'Civil Work';
  else if (/painting|పెయింటింగ్|पेंटिंग/.test(text)) terms.trade = 'Painting';
  const name = transcript.match(/([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)\s+(?:garu|గారు|bhaiya|భయ్యా|भैया|mestri|మేస్త్రి|मिस्त्री|sir|అన్న)(?=\s|[,.!।]|$)/iu)?.[1];
  const commaName = transcript.match(/^\s*([\p{L}\p{M}]+(?:[ \t]+[\p{L}\p{M}]+)?)\s*,/u)?.[1];
  const excludedStarter = /^(?:total|advance|sorry|material|materials|hello|hi|please)\b/i;
  if (name) terms.contractorName = name.trim();
  else if (commaName && !excludedStarter.test(commaName)) terms.contractorName = commaName.trim();
 }
 const scenario = demoScenarios.find(d => text.includes(normalizeSpeech(d.spoken).slice(0, 35)));
 if (scenario) terms.scope = scenario.id === 'vijayawada' ? 'Entire 2BHK · Asian Paints Apex painting' : scenario.id === 'guntur' ? 'Waterproofing · 2 bathrooms' : 'Entire 3BHK · Havells wiring & lights';
 const materialOwner = owner(text); if (materialOwner) terms.materialOwner = materialOwner;
 const completion = deadline(text); if (completion) terms.deadline = completion;
 const mentions = moneyMentions(text); const explicit = mentions.find(m => m.kind === 'total');
 if (explicit) terms.totalAmount = explicit.amount;
 else if (!previous && mentions.length >= 3) {
  const largest = [...mentions].sort((a, b) => b.amount - a.amount)[0];
  if (largest && largest.amount > 0 && mentions.filter(m => m !== largest).reduce((sum, m) => sum + m.amount, 0) === largest.amount && mentions.filter(m => m.amount === largest.amount).length === 1) { terms.totalAmount = largest.amount; largest.kind = 'total'; }
 }
 for (const mention of mentions) {
  if (mention.kind === 'total' || mention.kind === 'unknown') continue;
  // A trailing "final" beside the stated total must not create an extra balance.
  if (explicit && mention === explicit) continue;
  const milestone: Milestone = { id: mention.label.toLowerCase().replace(/\s/g, '-'), label: mention.label, amount: mention.amount, status: 'Pending' };
  const index = terms.milestones.findIndex(m => m.id === milestone.id);
  if (index >= 0) terms.milestones[index] = milestone; else terms.milestones.push(milestone);
 }
 return terms;
}
export function englishSummary(terms: DealTerms): string {
 return `${terms.contractorName}: ${terms.scope}. Total ₹${terms.totalAmount.toLocaleString('en-IN')}. Materials: ${terms.materialOwner ?? 'not stated'}. Finish: ${terms.deadline || 'not stated'}.`;
}
