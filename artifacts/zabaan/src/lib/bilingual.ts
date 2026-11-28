import { rupees, type DealTerms, type Language } from '@/types/deal';
import { auditTerms } from '@/lib/rulesEngine';
import { romanize } from '@/lib/transliterate';

export function romanizedAuditPrompt(terms: DealTerms, language: Language): string {
 const te = language === 'tenglish';
 const prompts = {
  math: te ? 'Total, advance mariyu balance spashtanga cheppandi. Payments motham total ki samananga undaali.' : 'Total, advance aur baaki rakam saaf batayein. Sabhi payments ka jod total ke barabar hona chahiye.',
  materials: te ? 'Material kharchu evaru bharistharu, homeowner aa contractor aa? Dayachesi cheppandi.' : 'Material ka kharcha kaun dega, homeowner ya contractor? Kripya batayein.',
  deadline: te ? 'Pani poorthi chese thedi cheppandi.' : 'Kaam poora karne ki tareekh batayein.',
 };
 return (te ? 'Oka nimisham andi. ' : 'Ek minute ji. ') + auditTerms(terms).filter(check => !check.passed).map(check => prompts[check.id]).join(' ');
}

export function romanizedAudioSummary(terms: DealTerms, language: Language): string {
 const advance = terms.milestones.filter(m => m.id === 'advance').reduce((sum, m) => sum + m.amount, 0);
 const balance = terms.milestones.filter(m => m.id !== 'advance').reduce((sum, m) => sum + m.amount, 0);
 return romanize(`Zabaan locked. ${terms.contractorName} ${language === 'tenglish' ? 'cheyyalsina pani' : 'ka kaam'}: ${terms.scope}. Materials: ${terms.materialOwner ?? 'not specified'}. Finish by ${terms.deadline}. Total ${terms.totalAmount} rupees. Advance ${advance} rupees, balance ${balance} rupees.`);
}
export function nativeAuditPrompt(terms: DealTerms, language: Language): string {
 const te = language === 'tenglish';
 const prompts = { math: te ? 'మొత్తం ధర, అడ్వాన్స్ మరియు బ్యాలెన్స్ మొత్తాలు స్పష్టంగా చెప్పండి. చెల్లింపుల మొత్తం ధరతో సమానంగా ఉండాలి.' : 'कुल कीमत, एडवांस और बाकी रकम स्पष्ट बताएं। सभी भुगतान का जोड़ कुल कीमत के बराबर होना चाहिए।', materials: te ? 'మెటీరియల్ ఖర్చు ఎవరు భరిస్తారు, ఇంటి యజమాని లేదా కాంట్రాక్టర్? దయచేసి చెప్పండి.' : 'सामग्री का खर्च कौन देगा, घर के मालिक या ठेकेदार? कृपया बताएं।', deadline: te ? 'పని పూర్తి చేసే గడువు చెప్పండి.' : 'काम पूरा करने की तारीख बताएं।' };
 return auditTerms(terms).filter(check => !check.passed).map(check => prompts[check.id]).join(' ');
}
export function nativeAudioSummary(terms: DealTerms, language: Language): string {
 const te = language === 'tenglish';
 const trades = { Painting: ['పెయింటింగ్', 'पेंटिंग'], Plumbing: ['ప్లంబింగ్', 'प्लंबिंग'], Electrical: ['వైరింగ్ మరియు లైట్లు', 'वायरिंग और लाइट्स'], 'Civil Work': ['నిర్మాణ పని', 'निर्माण कार्य'] };
 const materials = terms.materialOwner === 'Homeowner' ? (te ? 'మెటీరియల్స్ ఇంటి యజమాని ఇస్తారు. లేబర్ మాత్రమే.' : 'सामग्री घर के मालिक देंगे। सिर्फ लेबर का काम।') : terms.materialOwner === 'Contractor' ? (te ? 'కాంట్రాక్టర్ మెటీరియల్స్ ఇస్తారు.' : 'ठेकेदार सामग्री देंगे।') : (te ? 'మెటీరియల్ ఖర్చు ఇద్దరూ పంచుకుంటారు.' : 'सामग्री का खर्च दोनों साझा करेंगे।');
 const deadline = translatedDeadline(terms.deadline, language);
 const milestones = terms.milestones.map(m => `${te ? (m.id === 'advance' ? 'అడ్వాన్స్' : m.id === 'on-completion' ? 'పని పూర్తయ్యాక' : 'మధ్యంతర చెల్లింపు') : (m.id === 'advance' ? 'एडवांस' : m.id === 'on-completion' ? 'काम पूरा होने पर' : 'बीच का भुगतान')} ${m.amount} ${te ? 'రూపాయలు' : 'रुपये'}`).join(te ? '. ' : '। ');
 return te ? `మాట ఖరారు. పని: ${trades[terms.trade][0]}. మొత్తం ${terms.totalAmount} రూపాయలు. ${materials} గడువు: ${deadline}. ${milestones}.` : `ज़बान पक्की। काम: ${trades[terms.trade][1]}। कुल ${terms.totalAmount} रुपये। ${materials} समय सीमा: ${deadline}। ${milestones}।`;
}
export function nativeSummary(terms: DealTerms, language: Language): string {
 const telugu = language === 'tenglish';
 const scopes: Record<string, [string, string]> = {
  'Entire 2BHK · Asian Paints Apex painting': ['మొత్తం 2BHKకి Asian Paints Apex పెయింటింగ్', 'पूरे 2BHK की Asian Paints Apex पेंटिंग'],
  'Waterproofing · 2 bathrooms': ['రెండు బాత్‌రూమ్‌లకు వాటర్‌ప్రూఫింగ్', 'दो बाथरूम की वॉटरप्रूफिंग'],
  'Entire 3BHK · Havells wiring & lights': ['మొత్తం 3BHKకి Havells వైరింగ్, లైట్లు', 'पूरे 3BHK में Havells वायरिंग और लाइट्स'],
 };
 const scope = scopes[terms.scope]?.[telugu ? 0 : 1] ?? terms.scope;
 const materials = terms.materialOwner === 'Homeowner' ? (telugu ? 'ఇంటి యజమాని' : 'घर के मालिक') : terms.materialOwner === 'Contractor' ? (telugu ? 'కాంట్రాక్టర్' : 'ठेकेदार') : (telugu ? 'ఇద్దరూ పంచుకుంటారు' : 'दोनों साझा करेंगे');
 const deadline = translatedDeadline(terms.deadline, language);
 return telugu ? `${terms.contractorName} చేయాల్సిన పని: ${scope}. మెటీరియల్స్: ${materials}. పూర్తి చేయాల్సిన గడువు: ${deadline}. మొత్తం: ${rupees(terms.totalAmount)}.` : `${terms.contractorName} का काम: ${scope}। सामग्री: ${materials}। पूरा करने की तारीख: ${deadline}। कुल: ${rupees(terms.totalAmount)}।`;
}
function translatedDeadline(deadline: string, language: Language): string {
 const te = language === 'tenglish';
 const words: Record<string, [string, string]> = { monday: ['సోమవారం', 'सोमवार'], tuesday: ['మంగళవారం', 'मंगलवार'], wednesday: ['బుధవారం', 'बुधवार'], thursday: ['గురువారం', 'गुरुवार'], friday: ['శుక్రవారం', 'शुक्रवार'], saturday: ['శనివారం', 'शनिवार'], sunday: ['ఆదివారం', 'रविवार'], tomorrow: ['రేపు', 'कल'], next: ['వచ్చే', 'अगले'], week: ['వారం', 'हफ्ते'], weeks: ['వారాల్లో', 'हफ्तों में'], days: ['రోజుల్లో', 'दिन में'], evening: ['సాయంత్రం', 'शाम'], morning: ['ఉదయం', 'सुबह'], afternoon: ['మధ్యాహ్నం', 'दोपहर'], lopala: ['లోపల', 'तक'], tak: ['లోపల', 'तक'] };
 return deadline.replace(/[a-z]+/gi, word => words[word.toLowerCase()]?.[te ? 0 : 1] ?? word);
}
