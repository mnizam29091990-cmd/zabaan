import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DealAudit } from '@/components/deal-audit';
import { MicGuidance } from '@/components/mic-guidance';
import { TextFallback } from '@/components/app-overlays';
import { VoiceHome } from '@/components/voice-home';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import type { Recognition } from '@/lib/microphone';

class MockRecognition implements Recognition {
  static current: MockRecognition | undefined;
  lang = '';
  continuous = false;
  interimResults = false;
  onresult: Recognition['onresult'] = null;
  onerror: Recognition['onerror'] = null;
  onend: Recognition['onend'] = null;

  constructor() {
    MockRecognition.current = this;
  }

  start() {}
  stop() { this.onend?.(); }
  abort() { this.onend?.(); }
}

function BrowserDealEntry() {
  const { terms } = useZabaan();
  return (
    <>
      <MicGuidance />
      {terms ? <DealAudit /> : <VoiceHome />}
      <TextFallback />
    </>
  );
}

function mountBrowser() {
  render(
    <ZabaanProvider>
      <BrowserDealEntry />
    </ZabaanProvider>,
  );
}

async function enterTextDeal() {
  const alert = screen.getByRole('alert');
  fireEvent.click(
    within(alert).getByRole('button', { name: 'Test Live Parser with Custom Text' }),
  );

  const input = await screen.findByLabelText('Spoken deal or missing detail');
  fireEvent.change(input, {
    target: {
      value:
        'Ramesh garu, 2BHK painting. Total 22000. Advance 5000. Balance 17000. Labour only. Sunday.',
    },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check these terms' }));

  expect(await screen.findByRole('heading', { name: 'Every detail. Agreed.' })).toBeInTheDocument();
  expect(screen.getByText('3/3 passed')).toBeInTheDocument();
  expect(screen.getByText('₹22,000')).toBeInTheDocument();
  expect(screen.getByText(/Ramesh garu, 2BHK painting/)).toBeInTheDocument();
}

beforeEach(() => {
  localStorage.clear();
  MockRecognition.current = undefined;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(
        JSON.stringify({ cloudSttAvailable: false, cloudTtsAvailable: false, provider: 'webspeech' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ),
  );
  vi.stubGlobal(
    'Audio',
    class {
      play() { return Promise.resolve(); }
      pause() {}
      removeAttribute() {}
      load() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('browser microphone failure text-entry fallback', () => {
  it('lets users enter and audit a deal after microphone permission is denied', async () => {
    vi.stubGlobal('webkitSpeechRecognition', MockRecognition);
    mountBrowser();

    fireEvent.click(screen.getByRole('button', { name: 'Record deal' }));
    expect(MockRecognition.current).toBeDefined();
    act(() => MockRecognition.current?.onerror?.({ error: 'not-allowed' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Microphone permission is blocked');
    await enterTextDeal();
  });

  it('lets users enter and audit a deal when speech recognition is unsupported', async () => {
    vi.stubGlobal('SpeechRecognition', undefined);
    vi.stubGlobal('webkitSpeechRecognition', undefined);
    mountBrowser();

    fireEvent.click(screen.getByRole('button', { name: 'Record deal' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Live voice is unavailable in this browser.',
    );
    await enterTextDeal();
  });
});
