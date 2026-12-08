import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseTranscript } from '@/lib/parser';
import { auditTerms, canLock } from '@/lib/rulesEngine';
import { nativeAuditPrompt, nativeAudioSummary, nativeSummary } from '@/lib/bilingual';
import { demoScenarios } from '@/data/demoScenarios';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { DealAudit } from '@/components/deal-audit';

class FakeMediaRecorder {
  static isTypeSupported(mime: string) {
    return mime === 'audio/mp4';
  }
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/mp4';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob([new Uint8Array(512)], { type: 'audio/mp4' }) });
    this.onstop?.();
  }
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Hindi (Devanagari) & Hinglish Stage 0 parity', () => {
  it('parses Devanagari money splits (कुल, फाइनल, पहले, अभी, बाकी, बाद में, हजार, लाख)', () => {
    const deal = parseTranscript(
      'राजेश मिस्त्री, 3BHK पुताई का काम। कुल 1 लाख फाइनल, 25 हजार पहले और 75 हजार बाद में। सारा सामान मकान मालिक लाएगा। रविवार तक पूरा।',
      'Painting',
    );
    expect(deal.trade).toBe('Painting');
    expect(deal.contractorName).toBe('राजेश');
    expect(deal.totalAmount).toBe(100000);
    expect(deal.milestones.map(m => ({ id: m.id, amount: m.amount }))).toEqual([
      { id: 'advance', amount: 25000 },
      { id: 'on-completion', amount: 75000 },
    ]);
    expect(deal.materialOwner).toBe('Homeowner');
    expect(deal.deadline).toBe('Sunday');
    expect(canLock(deal)).toBe(true);
  });

  it('parses Hinglish hazaar/lakh, putai, maalik/thekedar materials, and itvaar/tarikh deadlines', () => {
    const hinglish = parseTranscript(
      'Suresh mistri, 2BHK putai. Total 20 hazaar final, 5 hazaar abhi, 15 hazaar baad mein. Thekedar paint layega. Itvaar tak.',
      'Painting',
    );
    expect(hinglish.trade).toBe('Painting');
    expect(hinglish.totalAmount).toBe(20000);
    expect(hinglish.milestones.map(m => m.amount)).toEqual([5000, 15000]);
    expect(hinglish.materialOwner).toBe('Contractor');
    expect(hinglish.deadline).toBe('Sunday');
    expect(canLock(hinglish)).toBe(true);

    const withDate = parseTranscript(
      'कमल भैया, नल की प्लंबिंग। टोटल 12 हजार, 4 हजार एडवांस, 8 हजार बाकी। घर का मालिक सामान देगा। 15 तारीख तक।',
      'Painting',
    );
    expect(withDate.trade).toBe('Plumbing');
    expect(withDate.totalAmount).toBe(12000);
    expect(withDate.milestones.map(m => m.amount)).toEqual([4000, 8000]);
    expect(withDate.materialOwner).toBe('Homeowner');
    expect(withDate.deadline).toContain('15 तारीख');
    expect(canLock(withDate)).toBe(true);
  });

  it('recognizes Hindi trades: बिजली, वॉटरप्रूफिंग, सिविल, पुताई and deadlines इस हफ्ते / सोमवार / कल', () => {
    const electrical = parseTranscript('बिजली वायरिंग का काम। कुल 15000, एडवांस 5000, बाकी 10000। कारीगर मटेरियल देगा। सोमवार तक।', 'Painting');
    expect(electrical.trade).toBe('Electrical');
    expect(electrical.materialOwner).toBe('Contractor');
    expect(electrical.deadline).toBe('Monday');

    const civil = parseTranscript('छत की वॉटरप्रूफिंग और सिविल काम। कुल 18000, एडवांस 6000, बाकी 12000। maalik material dega। इस हफ्ते तक।', 'Painting');
    expect(civil.trade).toBe('Civil Work');
    expect(civil.materialOwner).toBe('Homeowner');
    expect(civil.deadline).toContain('इस हफ्ते');
    expect(canLock(civil)).toBe(true);
  });

  it('detects missing materials in Hindi and generates natural Devanagari audit prompt', () => {
    const deal = parseTranscript(
      'रमेश पेंटर, पूरे 3BHK की पेंटिंग। कुल 32,000 फाइनल, 8,000 एडवांस पहले और 24,000 बाकी बाद में। रविवार तक।',
      'Painting',
    );
    const checks = auditTerms(deal);
    expect(checks.find(c => c.id === 'math')?.passed).toBe(true);
    expect(checks.find(c => c.id === 'deadline')?.passed).toBe(true);
    expect(checks.find(c => c.id === 'materials')?.passed).toBe(false);
    expect(canLock(deal)).toBe(false);

    const prompt = nativeAuditPrompt(deal, 'hinglish');
    expect(prompt).toContain('सामान कौन लाएगा');
  });

  it('detects math mismatch in Hindi and surfaces कुल राशि / एडवांस / बाकी भुगतान in Hindi output', () => {
    const deal = parseTranscript(
      'रमेश भैया, पेंटिंग का काम। कुल 25,000, एडवांस 5,000, बाकी 15,000। सामान मकान मालिक लाएगा। कल तक।',
      'Painting',
    );
    const checks = auditTerms(deal);
    expect(checks.find(c => c.id === 'math')?.passed).toBe(false);
    expect(checks.find(c => c.id === 'materials')?.passed).toBe(true);
    expect(checks.find(c => c.id === 'deadline')?.passed).toBe(true);
    expect(canLock(deal)).toBe(false);

    const prompt = nativeAuditPrompt(deal, 'hinglish');
    expect(prompt).toContain('कुल राशि');
    expect(prompt).toContain('एडवांस');
    expect(prompt).toContain('बाकी भुगतान');

    const fixed = parseTranscript('बाकी 20,000 बाद में।', 'Painting', deal);
    expect(canLock(fixed)).toBe(true);
    expect(nativeSummary(fixed, 'hinglish')).toContain('कुल राशि');
    expect(nativeSummary(fixed, 'hinglish')).toContain('सामान कौन लाएगा');
    expect(nativeAudioSummary(fixed, 'hinglish')).toContain('ज़बान पक्की');
    expect(nativeAudioSummary(fixed, 'hinglish')).toContain('एडवांस');
    expect(nativeAudioSummary(fixed, 'hinglish')).toContain('बाकी भुगतान');
  });

  it('includes a working Noida 3BHK Painting (Hindi) 1-tap preset demo', () => {
    const hindiDemo = demoScenarios.find(d => d.id === 'noida-hindi');
    expect(hindiDemo).toBeDefined();
    expect(hindiDemo?.title).toBe('3BHK Painting (Hindi)');
    const initial = parseTranscript(hindiDemo!.spoken, hindiDemo!.trade);
    expect(initial.totalAmount).toBe(32000);
    expect(auditTerms(initial).find(c => c.id === 'materials')?.passed).toBe(false);
    const fixed = parseTranscript(hindiDemo!.fix, hindiDemo!.trade, initial);
    expect(canLock(fixed)).toBe(true);
  });

  it('auto-switches language to hinglish when /api/transcribe returns hi-IN', async () => {
    localStorage.clear();
    vi.stubGlobal('navigator', {
      ...window.navigator,
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }),
      },
    });
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal(
      'Audio',
      class {
        muted = false;
        preload = '';
        src = '';
        currentTime = 0;
        play() {
          return Promise.resolve();
        }
        pause() {}
        removeAttribute() {}
        load() {}
      },
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('api/voice-config')) {
          return new Response(
            JSON.stringify({ cloudSttAvailable: true, cloudTtsAvailable: false, provider: 'sarvam' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            transcript: 'राजेश भैया, पेंटिंग कुल 22000, एडवांस 5000, बाकी 17000, सामान मकान मालिक लाएगा, रविवार तक।',
            language_code: 'hi-IN',
            provider: 'sarvam',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    let current: ReturnType<typeof useZabaan> | undefined;
    function Capture() {
      current = useZabaan();
      return null;
    }
    render(
      <ZabaanProvider>
        <Capture />
      </ZabaanProvider>,
    );

    await waitFor(() => expect(current?.cloudSttAvailable).toBe(true));
    expect(current?.language).toBe('tenglish');

    await act(async () => {
      current?.startRecording();
      await Promise.resolve();
    });
    await act(async () => {
      current?.stopRecording();
      await Promise.resolve();
    });

    await waitFor(() => expect(current?.language).toBe('hinglish'));
    expect(current?.terms?.totalAmount).toBe(22000);
    expect(canLock(current!.terms!)).toBe(true);
  });

  it('renders Step 02 with 2/3 checks, "Your words · आपकी बात", clean "2BHK Painting" scope, spoken loophole alert, and "(Labour only)" spelling', async () => {
    localStorage.clear();
    const speakMock = vi.fn();
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [{ default: false, lang: 'hi-IN', localService: true, name: 'Google Hindi', voiceURI: 'hi-IN' }],
      speak: speakMock,
      cancel: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string;
        lang = '';
        rate = 1;
        voice: SpeechSynthesisVoice | null = null;
        constructor(text: string) {
          this.text = text;
        }
      },
    );

    let current: ReturnType<typeof useZabaan> | undefined;
    function Harness() {
      current = useZabaan();
      return <DealAudit />;
    }
    render(
      <ZabaanProvider>
        <Harness />
      </ZabaanProvider>,
    );

    const transcript =
      'Hello, समझ में आ रहा है ना मेरा बात? एक minute हिंदी में बोलूंगा। भैया, 2BHK painting ₹25,000, नहीं नहीं, ₹22,000 final। अभी ₹5,000 advance, Sunday ₹17,000।';

    await act(async () => {
      current?.processText(transcript);
      await Promise.resolve();
    });

    expect(current?.language).toBe('hinglish');
    expect(screen.getByText('Good words. Clear terms.')).toBeInTheDocument();
    expect(screen.queryByText('Every detail. Agreed.')).not.toBeInTheDocument();
    expect(screen.getByText('2/3 passed')).toBeInTheDocument();
    expect(screen.getByText('2BHK Painting')).toBeInTheDocument();
    expect(screen.getByText('Your words · आपकी बात')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Loophole Caught/ })).toBeInTheDocument();
    await waitFor(() => expect(speakMock).toHaveBeenCalled());
    expect(speakMock.mock.calls[0]?.[0]?.text).toContain('सामान कौन लाएगा');

    fireEvent.click(screen.getByRole('button', { name: 'Owner buys (Labour only)' }));
    expect(screen.getByText('Homeowner provides materials (Labour only)')).toBeInTheDocument();
    expect(screen.getByText('3/3 passed')).toBeInTheDocument();
  });
});
