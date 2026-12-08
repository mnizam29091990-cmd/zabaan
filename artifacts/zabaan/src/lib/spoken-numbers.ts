const telugu = ['సున్నా', 'ఒకటి', 'రెండు', 'మూడు', 'నాలుగు', 'ఐదు', 'ఆరు', 'ఏడు', 'ఎనిమిది', 'తొమ్మిది', 'పది', 'పదకొండు', 'పన్నెండు', 'పదమూడు', 'పద్నాలుగు', 'పదిహేను', 'పదహారు', 'పదిహేడు', 'పద్దెనిమిది', 'పంతొమ్మిది', 'ఇరవై'];
const hindi = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पांच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस', 'बीस'];
const english = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const roman = ['sunna', 'okati', 'rendu', 'moodu', 'nalugu', 'aidhu', 'aaru', 'edu', 'enimidi', 'tommidi', 'padhi'];
const words: Record<string, number> = { 'ఇరవై రెండు': 22, 'ఇరవై ఒకటి': 21, 'ఇరవై ఐదు': 25, 'ముప్పై ఐదు': 35, 'iravai rendu': 22, 'iravai okati': 21, 'iravai aidu': 25, 'iravai aidhu': 25, 'muppai aidu': 35, 'muppai aidhu': 35, 'twenty two': 22, 'thirty five': 35, 'twenty five': 25, 'పదెనిమిది': 18, 'పద్దెనిమిది': 18, 'పద్నెనిమిది': 18, 'పధ్నాలుగు': 14, 'పద్నాలుగు': 14, 'ముప్పై': 30, 'నలభై': 40, 'యాభై': 50, 'వంద': 100, 'पाँच': 5, 'छः': 6, 'छे': 6, 'बाईस': 22, 'पच्चीस': 25, 'पैंतीस': 35, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'सौ': 100, 'ఒక': 1, 'aidu': 5, 'padi': 10, 'paanch': 5, 'panch': 5, 'das': 10, 'ek': 1, 'dedh': 1.5, 'डेढ़': 1.5, 'डेढ़': 1.5, 'dhai': 2.5, 'ढाई': 2.5, 'ढ़ाई': 2.5 };
[telugu, hindi, english, roman].forEach(list => list.forEach((word, value) => { words[word] = value; }));
Object.assign(words, { do: 2, teen: 3, chaar: 4, char: 4, chhe: 6, saat: 7, aath: 8, nau: 9, gyarah: 11, barah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20, baais: 22, pachis: 25, pachees: 25, tees: 30, chaalis: 40, pachaas: 50, oka: 1, naalugu: 4, iravai: 20, muppai: 30, mupphai: 30, nalabhai: 40, yabhai: 50 });
const halfBase: Record<string, number> = { ek: 1, do: 2, teen: 3, chaar: 4, char: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10 };
for (const [k, v] of Object.entries(halfBase)) {
 words[`saade ${k}`] = v + 0.5;
 words[`sade ${k}`] = v + 0.5;
 words[`साढ़े ${k}`] = v + 0.5;
 words[`साढ़े ${k}`] = v + 0.5;
}
const tens: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
Object.entries(tens).forEach(([word, value]) => {
 words[word] = value;
 for (let i = 1; i < 10; i++) { words[`${word} ${english[i]}`] = value + i; words[`${word}-${english[i]}`] = value + i; }
});
const phonetic = ['జీరో', 'వన్', 'టూ', 'త్రీ', 'ఫోర్', 'ఫైవ్', 'సిక్స్', 'సెవెన్', 'ఎయిట్', 'నైన్', 'టెన్', 'ఎలెవన్', 'ట్వెల్వ్', 'థర్టీన్', 'ఫోర్టీన్', 'ఫిఫ్టీన్', 'సిక్స్టీన్', 'సెవెంటీన్', 'ఎయిటీన్', 'నైన్టీన్'];
phonetic.forEach((word, value) => { words[word] = value; });
const nativeTens: Record<string, number> = { 'ట్వంటీ':20, 'ట్వెంటీ':20, 'థర్టీ':30, 'ఫార్టీ':40, 'ఫోర్టీ':40, 'ఫిఫ్టీ':50, 'సిక్స్టీ':60, 'సెవెంటీ':70, 'ఎయిటీ':80, 'నైన్టీ':90 };
for (const [word, value] of Object.entries(nativeTens)) {
 words[word] = value;
 for (let i = 1; i < 10; i++) words[`${word} ${phonetic[i]}`] = value + i;
}
for (const [word, value] of Object.entries({ 'ఇరవై':20, 'ముప్పై':30, 'నలభై':40, 'యాభై':50, 'అరవై':60, 'డెబ్బై':70, 'ఎనభై':80, 'తొంభై':90 })) {
 words[word] = value;
 for (let i = 1; i < 10; i++) { words[`${word} ${telugu[i]}`] = value + i; words[`${word}${telugu[i]}`] = value + i; }
}
['इक्कीस','बाईस','तेईस','चौबीस','पच्चीस','छब्बीस','सत्ताईस','अट्ठाईस','उनतीस','तीस','इकतीस','बत्तीस','तैंतीस','चौंतीस','पैंतीस','छत्तीस','सैंतीस','अड़तीस','उनतालीस','चालीस','इकतालीस','बयालीस','तैंतालीस','चवालीस','पैंतालीस','छियालीस','सैंतालीस','अड़तालीस','उनचास','पचास'].forEach((word, i) => { words[word] = i + 21; });
const wordPattern = new RegExp(`(?<![\\p{L}\\p{M}])(?:${Object.keys(words).sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\p{M}])`, 'gu');
const units = '(?:వేలను|వేలకు|వేలు|వేల|వెయ్యి|వేయి|veyyi|veyi|वेలు|हज़ार|हजार|हज़ार|hazaar|hazar|hajar|thousand|vela|velu|veylu|k|లక్షలు|లక్ష|lakshalu|laksha|लाख|lakhs?|lacs?)';
export function normalizeSpeech(text: string): string {
 let normalized = text.toLowerCase().replace(/[౦-౯]/g, c => String(c.charCodeAt(0) - 0x0c66)).replace(/[०-९]/g, c => String(c.charCodeAt(0) - 0x0966)).replace(/(?<![\d,.])\d{1,3}(?:,\s*\d{2})*,\s*\d{3}(?!\d)/g, group => group.replace(/,\s*/g, '')).replace(/₹|\brs\.?\s*|\binr\b/gi, ' ').replace(/\/-/g, '');
 normalized = normalized.replace(wordPattern, (word, offset: number, source: string) => {
  const after = source.slice(offset + word.length);
  if (/^\s*(?:bhk|bathrooms?|rooms?|coats?|days?|weeks?|sqft|bags?|litres?|liters?)\b/.test(after)) return word;
  const context = source.slice(Math.max(0, offset - 35), offset + word.length + 35);
  const priceContext = /total|final|full|deal|package|quote|estimate|rate|cost|budget|advance|balance|remaining|token|booking|initial|upfront|first|ippudu|ipudu|mundu|abhi|pehle|starting|rest|completion|taruvatha|tarvata|pani ayyaka|mottam|mottham|motham|poora|kul|hota|pay|rupees?|rupaye|rupaiye|rs\b|మొత్తం|అడ్వాన్స్|బ్యాలెన్స్|పూర్తయ్యాక|తర్వాత|కుల|कुल|फाइनल|टोटल|एडवांस|पहले|अभी|अब|बाकी|बाद में|पूरा|होता|रुपये|रुपए/.test(context);
  return priceContext || /^\s*[.,]?\s*1000(?!\d)/.test(after) || new RegExp(`^\\s*${units}(?![\\p{L}\\p{M}])`, 'u').test(after) ? String(words[word]) : word;
 });
 normalized = normalized.replace(/(?<![\d.])([1-9]\d?)(?:\s*[.,]\s*|\s+)1000(?!\d)/g, (_, value: string) => String(Number(value) * 1000));
 normalized = normalized.replace(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${units})(?![\\p{L}\\p{M}])`, 'gu'), (_, value: string, unit: string) => String(Number(value) * (/లక్ష|laksha|लाख|lakh|lac/.test(unit) ? 100000 : 1000)));
 return normalized.replace(/(?<![\p{L}\p{M}])(?:వెయ్యి|వేయి|veyyi|veyi)(?![\p{L}\p{M}])/gu, '1000');
}
