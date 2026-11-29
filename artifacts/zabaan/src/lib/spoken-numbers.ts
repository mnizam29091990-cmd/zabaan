const telugu = ['సున్నా', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది', 'పది', 'పదకొండు', 'పన్నెండు', 'పదమూడు', 'పద్నాలుగు', 'పదిహేను', 'పదహారు', 'పదిహేడు', 'పద్దెనిమిది', 'పంతొమ్మిది', 'ఇరవై'];
const hindi = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पांच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस', 'बीस'];
const english = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const roman = ['sunna', 'okati', 'rendu', 'moodu', 'nalugu', 'aidhu', 'aaru', 'edu', 'enimidi', 'tommidi', 'padhi'];
const words: Record<string, number> = { 'ఇరవై రెండు': 22, 'ఇరవై ఒకటి': 21, 'ఇరవై ఐదు': 25, 'ముప్పై ఐదు': 35, 'twenty two': 22, 'thirty five': 35, 'twenty five': 25, 'పదెనిమిది': 18, 'పద్దెనిమిది': 18, 'పద్నెనిమిది': 18, 'పధ్నాలుగు': 14, 'పద్నాలుగు': 14, 'ముప్పై': 30, 'నలభై': 40, 'యాభై': 50, 'వంద': 100, 'पाँच': 5, 'छः': 6, 'छे': 6, 'बाईस': 22, 'पच्चीस': 25, 'पैंतीस': 35, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'सौ': 100, 'ఒక': 1, 'aidu': 5, 'padi': 10, 'paanch': 5, 'panch': 5, 'das': 10, 'ek': 1 };
[telugu, hindi, english, roman].forEach(list => list.forEach((word, value) => { words[word] = value; }));
Object.assign(words, { do: 2, teen: 3, chaar: 4, paanch: 5, pandrah: 15, bees: 20, pachis: 25, tees: 30, chaalis: 40, pachaas: 50, oka: 1, naalugu: 4, iravai: 20, mupphai: 30, nalabhai: 40, yabhai: 50 });
const tens: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
Object.entries(tens).forEach(([word, value]) => {
 words[word] = value;
 for (let i = 1; i < 10; i++) { words[`${word} ${english[i]}`] = value + i; words[`${word}-${english[i]}`] = value + i; }
});
const wordPattern = new RegExp(`(?<![\\p{L}\\p{M}])(?:${Object.keys(words).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{M}])`, 'gu');
const units = '(?:వేలను|వేలకు|వేలు|వేల|వెయ్యి|వేయి|वेలు|हज़ार|हजार|हज़ार|hazaar|hazar|hajar|thousand|vela|velu|veylu|k|లక్షలు|లక్ష|लाख|lakhs?|lacs?)';
export function normalizeSpeech(text: string): string {
 let normalized = text.toLowerCase().replace(/[౦-౯]/g, c => String(c.charCodeAt(0) - 0x0c66)).replace(/[०-९]/g, c => String(c.charCodeAt(0) - 0x0966)).replace(/(?<=\d),(?=\d)/g, '').replace(/₹|\brs\.?\s*|\binr\b/gi, ' ').replace(/\/-/g, '');
 normalized = normalized.replace(wordPattern, (word, offset: number, source: string) => {
  const after = source.slice(offset + word.length);
  if (/^\s*(?:bhk|bathrooms?|rooms?|coats?|days?|weeks?|sqft|bags?|litres?|liters?)\b/.test(after)) return word;
  const context = source.slice(Math.max(0, offset - 35), offset + word.length + 35);
  const priceContext = /total|final|full|deal|package|quote|estimate|rate|cost|budget|advance|balance|remaining|token|booking|initial|upfront|first|ippudu|mundu|abhi|pehle|starting|rest|completion|taruvatha|mottam|mottham|poora|kul|rupees?|rs\b|మొత్తం|అడ్వాన్స్|బ్యాలెన్స్|కుల|कुल|एडवांस|बाकी/.test(context);
  return priceContext || new RegExp(`^\\s*${units}(?![\\p{L}\\p{M}])`, 'u').test(after) ? String(words[word]) : word;
 });
 normalized = normalized.replace(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${units})(?![\\p{L}\\p{M}])`, 'gu'), (_, value: string, unit: string) => String(Number(value) * (/లక్ష|लाख|lakh|lac/.test(unit) ? 100000 : 1000)));
 return normalized.replace(/వెయ్యి|వేయి/g, '1000');
}
