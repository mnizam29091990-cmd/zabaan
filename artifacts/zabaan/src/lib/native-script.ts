// Stage 0 is parse-only. Never replace the original words displayed or hashed.
const greeting = /^(?:హాయ్\s+అండి|హలో\s+అండి|నమస్తే\s+అండి|హలో|హాయ్|నమస్తే|నమస్కారం|అండి|సారీ|సో|हेलो\s+जी|नमस्ते\s+जी|हेलो|नमस्ते|हाय|hello|hi|hey)(?![\p{L}\p{M}])[\s,.!।:;-]*/iu;
const days: Record<string, string> = {
 'సండే': 'Sunday', 'ఆదివారం': 'Sunday', 'రవివార్': 'Sunday', 'रविवार': 'Sunday', 'इतवार': 'Sunday',
 'మండే': 'Monday', 'సోమవారం': 'Monday', 'सोमवार': 'Monday',
 'ట్యూస్డే': 'Tuesday', 'ట్యూస్‌డే': 'Tuesday', 'మంగళవారం': 'Tuesday', 'मंगलवार': 'Tuesday',
 'వెనస్డే': 'Wednesday', 'వెడ్నెస్డే': 'Wednesday', 'బుధవారం': 'Wednesday', 'बुधवार': 'Wednesday',
 'థర్స్డే': 'Thursday', 'గురువారం': 'Thursday', 'गुरुवार': 'Thursday',
 'ఫ్రైడే': 'Friday', 'శుక్రవారం': 'Friday', 'शुक्रवार': 'Friday',
 'సాటర్డే': 'Saturday', 'శనివారం': 'Saturday', 'शनिवार': 'Saturday',
 'ఎల్లుండి': 'Day after tomorrow', 'రేపు': 'Tomorrow', 'ఈరోజు': 'Today', 'परसों': 'Day after tomorrow', 'कल': 'Tomorrow',
 'టోటల్ కాస్ట్': 'total cost', 'టోటల్': 'total', 'టోటల్‌': 'total', 'कॉस्ट': 'cost', 'टोटल': 'total',
 'అడ్వాన్సు': 'advance', 'అడ్వాన్స్': 'advance', 'బ్యాలెన్స్': 'balance', 'बैलेंस': 'balance',
};
const pattern = new RegExp(`(?<![\\p{L}\\p{M}])(?:${Object.keys(days).sort((a,b) => b.length-a.length).join('|')})(?![\\p{L}\\p{M}])`, 'gu');
export function normalizeNativeScript(raw: string): string {
 let text = raw.normalize('NFC').trim();
 while (greeting.test(text)) text = text.replace(greeting, '').trim();
 return text.replace(/(?:త్రీ|మూడు)\s*బి\s*హెచ్\s*కె/gu, '3BHK')
  .replace(pattern, word => days[word]!)
  .replace(/\b((?:Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day|Tomorrow|Today|Day after tomorrow)\s*(?:కల్లా|లోపల|तक)(?![\p{L}\p{M}])/giu, '$1');
}
