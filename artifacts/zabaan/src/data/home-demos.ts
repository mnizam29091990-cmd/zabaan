import { demoScenarios } from '@/data/demoScenarios';
import type { DemoScenario } from '@/types/deal';

const hyderabad: DemoScenario = {
 id: 'hyderabad', title: 'Kitchen Plumbing', location: 'Hyderabad', trade: 'Plumbing', language: 'tenglish',
 spoken: 'Prakash garu, kitchen plumbing cheyyali. Total 12,000. Advance 4,000, balance 8,000 work ayyaka. Labour only.',
 english: 'Prakash, complete the kitchen plumbing. Total ₹12,000: ₹4,000 advance and ₹8,000 after completion. Homeowner buys materials.',
 fix: 'Tomorrow lopala complete avvali. Done!', fixEnglish: 'Finish by tomorrow. Done!',
 followup: 'Oka nimisham — kitchen plumbing eppatiki complete cheyyali?',
 followupEnglish: 'One moment — when must the kitchen plumbing be finished?',
 teSpeechText: 'ఒక నిమిషం, వంటగది ప్లంబింగ్ పని ఎప్పటికి పూర్తి చేయాలి?',
 hiSpeechText: 'एक मिनट, रसोई की प्लंबिंग कब तक पूरी करनी है?',
 teFixText: 'రేపు లోపల పని పూర్తి చేయాలి. ఖరారు.',
 hiFixText: 'कल तक काम पूरा करें। पक्का करें।',
};
const warangal: DemoScenario = {
 id: 'warangal', title: 'Inverter Wiring', location: 'Warangal', trade: 'Electrical', language: 'tenglish',
 spoken: 'Ravi anna, inverter wiring cheyyali. Total 9,500. Advance 2,500, balance 6,000 work ayyaka. Material needhe. Sunday lopala complete avvali.',
 english: 'Ravi, wire the inverter. Total ₹9,500: ₹2,500 advance and ₹6,000 after completion. Contractor includes materials. Finish by Sunday.',
 fix: 'Sorry, balance 7,000 work ayyaka. Done!', fixEnglish: 'Correct the balance to ₹7,000 after completion. Done!',
 followup: 'Oka nimisham — advance 2,500 plus balance 6,000 kalipithe 8,500 matrame. Total 9,500 ki 1,000 thaggindhi.',
 followupEnglish: 'One moment — ₹2,500 plus ₹6,000 is ₹8,500, which is ₹1,000 short of the ₹9,500 total.',
 teSpeechText: 'ఒక నిమిషం, అడ్వాన్స్ రెండు వేల ఐదు వందలు, బ్యాలెన్స్ ఆరు వేలు కలిపితే ఎనిమిది వేల ఐదు వందలు మాత్రమే. మొత్తం తొమ్మిది వేల ఐదు వందలకు వెయ్యి తక్కువ.',
 hiSpeechText: 'एक मिनट, ढाई हज़ार और छह हज़ार मिलकर साढ़े आठ हज़ार होते हैं। कुल साढ़े नौ हज़ार से एक हज़ार कम हैं।',
 teFixText: 'క్షమించండి, పని పూర్తయ్యాక బ్యాలెన్స్ ఏడు వేలు. ఖరారు.',
 hiFixText: 'माफ कीजिए, काम पूरा होने पर सात हज़ार बाकी। पक्का करें।',
};

// Keep the original Noida demo available elsewhere; the home switcher has two pairs.
export const homeDemoPairs = [
 [{ scenario: demoScenarios[0]!, contractor: 'Ramesh garu' }, { scenario: demoScenarios[1]!, contractor: 'Suresh' }],
 [{ scenario: hyderabad, contractor: 'Prakash garu' }, { scenario: warangal, contractor: 'Ravi anna' }],
] as const;

export const hindiHomeDemos = [
 { scenario: demoScenarios[3]!, contractor: 'राजेश भैया' },
 { scenario: demoScenarios[2]!, contractor: 'Bhaiya' },
] as const;
