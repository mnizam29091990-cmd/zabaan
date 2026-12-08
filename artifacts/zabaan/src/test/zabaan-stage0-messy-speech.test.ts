import { describe, expect, it } from 'vitest';
import { normalizeSpeech, parseTranscript } from '@/lib/parser';
import { auditTerms, canLock } from '@/lib/rulesEngine';

describe('Stage 0 messy, repetitive & self-correcting speech (4 languages)', () => {
  it('1) parses the messy repetitive Hindi electrician monologue without over-counting milestones', () => {
    const transcript =
      'Hello, ये electrician का काम है, fan repair करके उसमें का wiring थोड़ा change करना है। वो change करने के बाद फिर से fit करना है, ठीक है? और fan repair करने के लिए ₹2000 होता madam। 2000 के बाद, 2000 में अब ₹1000 दे देता हूँ। बाद में एक thousand rupees दे दिए बाद में, ठीक है? Thank you madam. पूरा 2000 होता Madam, अब 1000 ले लो। Sorry, 1000 advance दे दो and 1000 काम होने के बाद, काम Sunday तक हो जाएगा। इसमें material मैं ला लेता हूँ मेरे side से। material नहीं मैं ला लेता हूँ मतलब owner नहीं owner नहीं लाता अब मैं मेरा own material मैं ला लेता हूँ market से। ये पैसा पूरा 2000 होता cost। 2000 में 1000 रुपये अब pay करना है। 1000 रुपये Sunday pay करना है काम होने के बाद।';

    const terms = parseTranscript(transcript, 'Painting');
    expect(terms.trade).toBe('Electrical');
    expect(terms.scope).toBe('Electrician · Fan repair & wiring change');
    expect(terms.totalAmount).toBe(2000);
    expect(terms.milestones).toHaveLength(2);
    expect(terms.milestones.find(m => m.id === 'advance')?.amount).toBe(1000);
    expect(terms.milestones.find(m => m.id === 'on-completion')?.amount).toBe(1000);
    expect(terms.materialOwner).toBe('Contractor');
    expect(terms.deadline).toBe('Sunday');

    const checks = auditTerms(terms);
    expect(checks.find(c => c.id === 'math')?.passed).toBe(true);
    expect(checks.find(c => c.id === 'materials')?.passed).toBe(true);
    expect(checks.find(c => c.id === 'deadline')?.passed).toBe(true);
    expect(checks.filter(c => c.passed)).toHaveLength(3);
    expect(canLock(terms)).toBe(true);
  });

  it('2) parses Hindi/Hinglish self-correction with missing materials (2/3 passed)', () => {
    const transcript =
      'भैया, 2BHK painting ₹25,000, नहीं नहीं, ₹22,000 final। अभी ₹5,000 advance, Sunday ₹17,000।';
    const terms = parseTranscript(transcript, 'Painting');

    expect(terms.totalAmount).toBe(22000);
    expect(terms.milestones.find(m => m.id === 'advance')?.amount).toBe(5000);
    expect(terms.milestones.find(m => m.id === 'on-completion')?.amount).toBe(17000);
    expect(terms.materialOwner).toBeNull();
    expect(terms.deadline).toBe('Sunday');
    expect(terms.scope).toBe('2BHK Painting');

    const checks = auditTerms(terms);
    expect(checks.filter(c => c.passed)).toHaveLength(2);
    expect(checks.find(c => c.id === 'materials')?.passed).toBe(false);
    expect(canLock(terms)).toBe(false);
  });

  it('3) parses Telugu/Tenglish self-correction with contractor materials (3/3 passed)', () => {
    const transcript =
      'Anna, 2BHK painting 25,000 kaadu 22,000 final, 5,000 ipudu, 17,000 Sunday roju, paint nene thestha naa side nundi';
    const terms = parseTranscript(transcript, 'Painting');

    expect(terms.totalAmount).toBe(22000);
    expect(terms.milestones.find(m => m.id === 'advance')?.amount).toBe(5000);
    expect(terms.milestones.find(m => m.id === 'on-completion')?.amount).toBe(17000);
    expect(terms.materialOwner).toBe('Contractor');
    expect(terms.deadline).toBe('Sunday');

    const checks = auditTerms(terms);
    expect(checks.filter(c => c.passed)).toHaveLength(3);
    expect(canLock(terms)).toBe(true);
  });

  it('4) parses Telugu/Tenglish missing materials (2/3 passed)', () => {
    const transcript =
      'Anna, bathroom waterproofing 12,000 motham, 4,000 advance, 8,000 pani ayyaka Monday';
    const terms = parseTranscript(transcript, 'Civil Work');

    expect(terms.totalAmount).toBe(12000);
    expect(terms.milestones.find(m => m.id === 'advance')?.amount).toBe(4000);
    expect(terms.milestones.find(m => m.id === 'on-completion')?.amount).toBe(8000);
    expect(terms.materialOwner).toBeNull();
    expect(terms.deadline).toBe('Monday');

    const checks = auditTerms(terms);
    expect(checks.filter(c => c.passed)).toHaveLength(2);
    expect(checks.find(c => c.id === 'materials')?.passed).toBe(false);
    expect(canLock(terms)).toBe(false);
  });

  it('5) parses Hinglish labour-only agreement (3/3 passed)', () => {
    const transcript =
      'Bhaiya 15,000 total, sirf mazdoori, saman maalik layega, 5000 abhi 10000 kaam ke baad Friday';
    const terms = parseTranscript(transcript, 'Painting');

    expect(terms.totalAmount).toBe(15000);
    expect(terms.milestones.find(m => m.id === 'advance')?.amount).toBe(5000);
    expect(terms.milestones.find(m => m.id === 'on-completion')?.amount).toBe(10000);
    expect(terms.materialOwner).toBe('Homeowner');
    expect(terms.deadline).toBe('Friday');

    const checks = auditTerms(terms);
    expect(checks.filter(c => c.passed)).toHaveLength(3);
    expect(canLock(terms)).toBe(true);
  });

  it('6) flags genuine math mismatch in Hindi (₹5,000 gap)', () => {
    const transcript =
      'Total 20,000, 5,000 advance abhi, 10,000 kaam ke baad, paint owner layega, Sunday';
    const terms = parseTranscript(transcript, 'Painting');

    expect(terms.totalAmount).toBe(20000);
    expect(terms.milestones.find(m => m.id === 'advance')?.amount).toBe(5000);
    expect(terms.milestones.find(m => m.id === 'on-completion')?.amount).toBe(10000);
    expect(terms.materialOwner).toBe('Homeowner');
    expect(terms.deadline).toBe('Sunday');

    const checks = auditTerms(terms);
    const math = checks.find(c => c.id === 'math');
    expect(math?.passed).toBe(false);
    expect(math?.detail).toContain('₹15,000 ≠ ₹20,000');
    expect(canLock(terms)).toBe(false);
  });

  it('normalizes mixed Indian & fractional number phrases across Hindi and Telugu', () => {
    expect(normalizeSpeech('एक thousand')).toBe('1000');
    expect(normalizeSpeech('ek hazaar')).toBe('1000');
    expect(normalizeSpeech('dedh hazaar')).toBe('1500');
    expect(normalizeSpeech('dhai hazaar')).toBe('2500');
    expect(normalizeSpeech('saade teen hazaar')).toBe('3500');
    expect(normalizeSpeech('do hazaar')).toBe('2000');
    expect(normalizeSpeech('paanch hazaar')).toBe('5000');
    expect(normalizeSpeech('das hazaar')).toBe('10000');
    expect(normalizeSpeech('pachis hazaar')).toBe('25000');
    expect(normalizeSpeech('oka veyyi')).toBe('1000');
    expect(normalizeSpeech('ఒక వెయ్యి')).toBe('1000');
    expect(normalizeSpeech('rendu velu')).toBe('2000');
    expect(normalizeSpeech('రెండు వేలు')).toBe('2000');
    expect(normalizeSpeech('moodu velu')).toBe('3000');
    expect(normalizeSpeech('aidu velu')).toBe('5000');
    expect(normalizeSpeech('padhi velu')).toBe('10000');
    expect(normalizeSpeech('iravai velu')).toBe('20000');
    expect(normalizeSpeech('iravai rendu velu')).toBe('22000');
    expect(normalizeSpeech('1 laksha')).toBe('100000');
    expect(normalizeSpeech('1 lakh')).toBe('100000');
  });

  it('respects negation precedence for materials ownership across languages', () => {
    expect(parseTranscript('paint owner nahi layega', 'Painting').materialOwner).toBe('Contractor');
    expect(parseTranscript('material owner kaadu', 'Painting').materialOwner).toBe('Contractor');
    expect(parseTranscript('paint not owner', 'Painting').materialOwner).toBe('Contractor');
    expect(parseTranscript('paint main nahi launga', 'Painting').materialOwner).toBe('Homeowner');
    expect(parseTranscript('paint nenu thenu', 'Painting').materialOwner).toBe('Homeowner');
    expect(parseTranscript('coolie matrame', 'Painting').materialOwner).toBe('Homeowner');
    expect(parseTranscript('bina saman', 'Painting').materialOwner).toBe('Homeowner');
  });
});
