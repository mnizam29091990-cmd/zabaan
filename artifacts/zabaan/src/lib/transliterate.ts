// Deterministic, dependency-free transliteration for English TTS, not translation.
const vowels: Record<number, string> = { 4: 'a', 5: 'a', 6: 'aa', 7: 'i', 8: 'ee', 9: 'u', 10: 'oo', 11: 'ri', 12: 'li', 14: 'e', 15: 'e', 16: 'ai', 18: 'o', 19: 'o', 20: 'au' };
const consonants: Record<number, string> = {
  21: 'k', 22: 'kh', 23: 'g', 24: 'gh', 25: 'ng', 26: 'ch', 27: 'chh', 28: 'j', 29: 'jh', 30: 'ny',
  31: 't', 32: 'th', 33: 'd', 34: 'dh', 35: 'n', 36: 't', 37: 'th', 38: 'd', 39: 'dh', 40: 'n',
  42: 'p', 43: 'ph', 44: 'b', 45: 'bh', 46: 'm', 47: 'y', 48: 'r', 49: 'r', 50: 'l', 51: 'l', 52: 'l',
  53: 'v', 54: 'sh', 55: 'sh', 56: 's', 57: 'h',
};
const signs: Record<number, string> = { 62: 'aa', 63: 'i', 64: 'ee', 65: 'u', 66: 'oo', 67: 'ri', 68: 'ri', 70: 'e', 71: 'e', 72: 'ai', 74: 'o', 75: 'o', 76: 'au', 85: 'e', 86: 'ai', 98: 'li', 99: 'li' };

export function romanize(text: string): string {
  return text.normalize('NFC').replace(/[\u0900-\u097f\u0c00-\u0c7f\u200c\u200d]+/g, word => {
    const chars = Array.from(word);
    return chars.map((char, i) => {
      if (/[\u200c\u200d]/.test(char)) return '';
      const code = char.codePointAt(0)!;
      const base = code >= 0x0c00 ? 0x0c00 : 0x0900;
      const offset = code - base;
      if (offset >= 102 && offset <= 111) return String(offset - 102);
      if (offset === 100 || offset === 101) return '. ';
      if (offset <= 2) return base === 0x0c00 ? 'm' : 'n';
      if (offset === 3) return 'h';
      if (offset === 77 || offset === 60) return ''; // virama / nukta
      if (vowels[offset] !== undefined) return vowels[offset];
      if (signs[offset] !== undefined) return signs[offset];
      // Devanagari nukta consonants (क़ … य़).
      const stem = consonants[offset] ?? (base === 0x0900 ? ({ 88: 'q', 89: 'kh', 90: 'z', 91: 'r', 92: 'r', 93: 'rh', 94: 'f', 95: 'y' } as Record<number, string>)[offset] : undefined);
      if (!stem) return '';
      let next = i + 1;
      while (chars[next] === '\u093c' || /[\u200c\u200d]/.test(chars[next] ?? '')) next++;
      const nextOffset = chars[next] ? chars[next]!.codePointAt(0)! - base : -1;
      const explicitVowel = nextOffset === 77 || signs[nextOffset] !== undefined;
      // Hindi drops the word-final inherent schwa (रमेश → ramesh).
      const finalHindiSchwa = base === 0x0900 && next === chars.length;
      return stem + (explicitVowel || finalHindiSchwa ? '' : 'a');
    }).join('');
  });
}
