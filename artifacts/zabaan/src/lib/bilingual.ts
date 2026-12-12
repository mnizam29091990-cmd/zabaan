import { rupees, type DealTerms, type Language } from '@/types/deal';
import { auditTerms } from '@/lib/rulesEngine';
import { romanize } from '@/lib/transliterate';

export function englishAuditPrompt(terms: DealTerms): string {
 const sum = terms.milestones.reduce((total, milestone) => total + milestone.amount, 0);
 const prompts = {
  math: terms.totalAmount <= 0 ? 'Please state the total price and payment milestones.' : terms.milestones.length === 0 ? `The total is ${terms.totalAmount} rupees. Please state the advance and balance payments.` : `The milestone payments add up to ${sum} rupees, but the total is ${terms.totalAmount} rupees. Please correct the payment amounts.`,
  materials: 'Who will provide the materials, the homeowner or the contractor? Please confirm.',
  deadline: 'Please state when the work must be completed.',
 };
 const failures = auditTerms(terms).filter(check => !check.passed);
 return failures.length ? 'One moment. ' + failures.map(check => prompts[check.id]).join(' ') : 'All three checks passed. The agreement is ready to lock.';
}

 export function englishAudioSummary(terms: DealTerms): string {
 const advance = terms.milestones.filter(m => m.id === 'advance').reduce((sum, m) => sum + m.amount, 0);
 const balance = terms.milestones.filter(m => m.id !== 'advance').reduce((sum, m) => sum + m.amount, 0);
 const materials = terms.materialsNotApplicable && terms.materialOwner === null ? 'not applicable, service-only deal' : terms.materialOwner === 'Split' ? 'both parties' : terms.materialOwner?.toLowerCase() ?? 'not specified';
 const days: Record<string, string> = {
  'ఆదివారం': 'Sunday', 'సోమవారం': 'Monday', 'మంగళవారం': 'Tuesday', 'బుధవారం': 'Wednesday', 'గురువారం': 'Thursday', 'శుక్రవారం': 'Friday', 'శనివారం': 'Saturday',
  'रविवार': 'Sunday', 'सोमवार': 'Monday', 'मंगलवार': 'Tuesday', 'बुधवार': 'Wednesday', 'गुरुवार': 'Thursday', 'शुक्रवार': 'Friday', 'शनिवार': 'Saturday',
 };
 const deadline = terms.deadline.replace(/[\u0c00-\u0c7f\u0900-\u097f]+/g, word => days[word] ?? word);
 return romanize(`Zabaan locked. ${terms.contractorName} will complete ${terms.scope}. Materials by ${materials}. Finish by ${deadline}. Total ${terms.totalAmount} rupees. Advance ${advance} rupees, balance ${balance} rupees.`);
}
export function nativeAuditPrompt(terms: DealTerms, language: Language): string {
 const te = language === 'tenglish';
 const prompts = { math: te ? 'మొత్తం ధర, అడ్వాన్స్ మరియు బ్యాలెన్స్ మొత్తాలు స్పష్టంగా చెప్పండి. చెల్లింపుల మొత్తం ధరతో సమానంగా ఉండాలి.' : 'कुल राशि, एडवांस और बाकी भुगतान स्पष्ट बताएं। सभी भुगतान का जोड़ कुल राशि के बराबर होना चाहिए।', materials: te ? 'మెటీరియల్ ఖర్చు ఎవరు భరిస్తారు, ఇంటి యజమాని లేదా కాంట్రాక్టర్? దయచేసి చెప్పండి.' : 'सामान कौन लाएगा — मकान मालिक या ठेकेदार? कृपया बताएं।', deadline: te ? 'పని పూర్తి చేసే గడువు చెప్పండి.' : 'काम पूरा करने की तारीख बताएं।' };
 return auditTerms(terms).filter(check => !check.passed).map(check => prompts[check.id]).join(' ');
}
export function nativeAudioSummary(terms: DealTerms, language: Language): string {
 const te = language === 'tenglish';
 const trades: Partial<Record<DealTerms['trade'], [string, string]>> = { Painting: ['పెయింటింగ్', 'पेंटिंग'], Plumbing: ['ప్లంబింగ్', 'प्लंबिंग'], Electrical: ['వైరింగ్ మరియు లైట్లు', 'वायरिंग और लाइट्स'], 'Civil Work': ['నిర్మాణ పని', 'निर्माण कार्य'] };
 const tradeLabel = trades[terms.trade] ?? [terms.trade, terms.trade];
 const materials = terms.materialsNotApplicable && terms.materialOwner === null ? (te ? 'సేవా ఒప్పందం, మెటీరియల్స్ అవసరం లేదు.' : 'सिर्फ सेवा का काम, सामान की ज़रूरत नहीं।') : terms.materialOwner === 'Homeowner' ? (te ? 'మెటీరియల్స్ ఇంటి యజమాని ఇస్తారు. లేబర్ మాత్రమే.' : 'सामान मकान मालिक लाएंगे। सिर्फ लेबर का काम।') : terms.materialOwner === 'Contractor' ? (te ? 'కాంట్రాక్టర్ మెటీరియల్స్ ఇస్తారు.' : 'सामान ठेकेदार लाएंगे।') : (te ? 'మెటీరియల్ ఖర్చు ఇద్దరూ పంచుకుంటారు.' : 'सामान का खर्च दोनों साझा करेंगे।');
 const deadline = translatedDeadline(terms.deadline, language);
 const milestones = terms.milestones.map(m => `${te ? (m.id === 'advance' ? 'అడ్వాన్స్' : m.id === 'on-completion' ? 'పని పూర్తయ్యాక' : 'మధ్యంతర చెల్లింపు') : (m.id === 'advance' ? 'एडवांस' : m.id === 'on-completion' ? 'बाकी भुगतान' : 'बीच का भुगतान')} ${m.amount} ${te ? 'రూపాయలు' : 'रुपये'}`).join(te ? '. ' : '। ');
 return te ? `మాట ఖరారు. పని: ${tradeLabel[0]}. మొత్తం ${terms.totalAmount} రూపాయలు. ${materials} గడువు: ${deadline}. ${milestones}.` : `ज़बान पक्की। काम: ${tradeLabel[1]}। कुल ${terms.totalAmount} रुपये। ${materials} समय सीमा: ${deadline}। ${milestones}।`;
}
export function nativeSummary(terms: DealTerms, language: Language): string {
 const telugu = language === 'tenglish';
 const scopes: Record<string, [string, string]> = {
  'Entire 2BHK · Asian Paints Apex painting': ['మొత్తం 2BHKకి Asian Paints Apex పెయింటింగ్', 'पूरे 2BHK की Asian Paints Apex पेंटिंग'],
  'Waterproofing · 2 bathrooms': ['రెండు బాత్‌రూమ్‌లకు వాటర్‌ప్రూఫింగ్', 'दो बाथरूम की वॉटरप्रूफिंग'],
  'Entire 3BHK · Havells wiring & lights': ['మొత్తం 3BHKకి Havells వైరింగ్, లైట్లు', 'पूरे 3BHK में Havells वायरिंग और लाइट्स'],
  'Entire 3BHK · Asian Paints painting (Hindi)': ['మొత్తం 3BHKకి Asian Paints పెయింటింగ్', 'पूरे 3BHK की Asian Paints पेंटिंग'],
 };
 const scope = scopes[terms.scope]?.[telugu ? 0 : 1] ?? terms.scope;
 const materials = terms.materialsNotApplicable && terms.materialOwner === null ? (telugu ? 'అవసరం లేదు (సేవా ఒప్పందం)' : 'ज़रूरी नहीं (सेवा सौदा)') : terms.materialOwner === 'Homeowner' ? (telugu ? 'ఇంటి యజమాని' : 'मकान मालिक') : terms.materialOwner === 'Contractor' ? (telugu ? 'కాంట్రాక్టర్' : 'ठेकेदार') : (telugu ? 'ఇద్దరూ పంచుకుంటారు' : 'दोनों साझा करेंगे');
 const deadline = translatedDeadline(terms.deadline, language);
 return telugu ? `${terms.contractorName} చేయాల్సిన పని: ${scope}. మెటీరియల్స్: ${materials}. పూర్తి చేయాల్సిన గడువు: ${deadline}. మొత్తం: ${rupees(terms.totalAmount)}.` : `${terms.contractorName} का काम: ${scope}। सामान कौन लाएगा: ${materials}। पूरा करने की तारीख: ${deadline}। कुल राशि: ${rupees(terms.totalAmount)}।`;
}
function translatedDeadline(deadline: string, language: Language): string {
 const te = language === 'tenglish';
 deadline = deadline.replace(/\bday after tomorrow\b/gi, te ? 'ఎల్లుండి' : 'परसों')
  .replace(/\btoday\b/gi, te ? 'ఈరోజు' : 'आज')
  .replace(/\bthis\b/gi, te ? 'ఈ' : 'इस')
  .replace(/\bin\b/gi, te ? 'ఇంకా' : 'अगले');
 const words: Record<string, [string, string]> = { monday: ['సోమవారం', 'सोमवार'], tuesday: ['మంగళవారం', 'मंगलवार'], wednesday: ['బుధవారం', 'बुधवार'], thursday: ['గురువారం', 'गुरुवार'], friday: ['శుక్రవారం', 'शुक्रवार'], saturday: ['శనివారం', 'शनिवार'], sunday: ['ఆదివారం', 'रविवार'], tomorrow: ['రేపు', 'कल'], next: ['వచ్చే', 'अगले'], week: ['వారం', 'हफ्ते'], weeks: ['వారాల్లో', 'हफ्तों में'], days: ['రోజుల్లో', 'दिन में'], evening: ['సాయంత్రం', 'शाम'], morning: ['ఉదయం', 'सुबह'], afternoon: ['మధ్యాహ్నం', 'दोपहर'], lopala: ['లోపల', 'तक'], tak: ['లోపల', 'तक'] };
 return deadline.replace(/[a-z]+/gi, word => words[word.toLowerCase()]?.[te ? 0 : 1] ?? word);
}
