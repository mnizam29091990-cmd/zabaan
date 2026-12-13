import { webcrypto } from 'node:crypto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { DealAudit } from '@/components/deal-audit';
import { LockedCard } from '@/components/locked-card';
import { parseTranscript } from '@/lib/parser';
import { renderReceipt, receiptFilename } from '@/lib/receipt';
import { canonicalPayload, sha256 } from '@/lib/cryptoHash';
import { formatIndianPhone, isValidIndianPhone, normalizeIndianPhone } from '@/lib/display';
import type { SavedDeal } from '@/types/deal';

function LockedHarness({ text }: { text: string }) {
  const { locked, terms, processText } = useZabaan();
  return (
    <>
      {!terms && !locked && (
        <button type="button" onClick={() => processText(text)}>
          Load Deal
        </button>
      )}
      {locked ? <LockedCard /> : terms ? <DealAudit /> : null}
    </>
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Indian phone normalization & Stage 0 phone parsing', () => {
  it('normalizes and formats 10-digit Indian mobile numbers cleanly', () => {
    expect(normalizeIndianPhone('+91 98765 43210')).toBe('9876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('9876543210');
    expect(isValidIndianPhone('9876543210')).toBe(true);
    expect(isValidIndianPhone('98765')).toBe(false);
    expect(formatIndianPhone('9876543210')).toBe('+91 98765 43210');
  });

  it('extracts a spoken 10-digit owner phone number without disturbing parser math', () => {
    const terms = parseTranscript(
      'Ramesh garu, 2BHK painting, total 22000, advance 5000, balance 17000, labour only, Sunday, owner number 9876543210',
      'Painting',
    );
    expect(terms.ownerPhone).toBe('9876543210');
    expect(terms.totalAmount).toBe(22000);
    expect(terms.milestones.map((m) => [m.id, m.amount])).toEqual([
      ['advance', 5000],
      ['on-completion', 17000],
    ]);
  });

  it('extracts spaced phone numbers with +91 without misparsing them as amounts', () => {
    const terms = parseTranscript(
      'Ramesh garu, 2BHK painting, total 22000, advance 5000, balance 17000, labour only, Sunday, whatsapp +91 98765 43210',
      'Painting',
    );
    expect(terms.ownerPhone).toBe('9876543210');
    expect(terms.totalAmount).toBe(22000);
    expect(terms.milestones.reduce((sum, m) => sum + m.amount, 0)).toBe(22000);
  });
});

describe('Receipt PNG timeout fallback', () => {
  it('does not hang when document.fonts.ready never resolves', async () => {
    vi.useFakeTimers();
    const terms = parseTranscript(
      'Ramesh garu, 2BHK painting, total 22000, advance 5000, balance 17000, labour only, Sunday',
      'Painting',
    );
    const timestamp = '2026-11-29T06:00:00.000Z';
    const payload = canonicalPayload(terms, 'Ramesh garu', timestamp);
    const hash = await sha256(payload);
    const deal: SavedDeal = {
      id: hash.slice(0, 16),
      terms,
      transcript: 'Ramesh garu',
      timestamp,
      payload,
      hash,
      language: 'tenglish',
    };

    const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts');
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: new Promise(() => {}) },
    });

    const context = {
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: (t: string) => ({ width: t.length * 16 }),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );

    const renderPromise = renderReceipt(deal);
    await vi.advanceTimersByTimeAsync(1500);
    const canvas = await renderPromise;
    expect(canvas.width).toBe(1080);
    expect(canvas.height).toBe(1350);
    expect(receiptFilename('')).toBe('zabaan-receipt-deal.png');

    if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts);
    else delete (document as unknown as Record<string, unknown>).fonts;
  });
});

describe('Direct WhatsApp, Native PNG Sharing, and 1-Tap Tamper UX', () => {
  function mockCanvasPng() {
    const context = {
      fillRect: vi.fn(),
      fillText: vi.fn(),
      measureText: (t: string) => ({ width: t.length * 16 }),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['fake-png'], { type: 'image/png' }));
    });
    const createObjectURL = vi.fn().mockReturnValue('blob:zabaan-receipt-test');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    return { createObjectURL, revokeObjectURL };
  }

  it('selects the exact clipboard proof in the verification dialog when copying is blocked', async () => {
    mockCanvasPng();
    const writeText = vi.fn().mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'))
      .mockResolvedValueOnce(undefined);
    vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
    render(
      <ZabaanProvider>
        <LockedHarness text="Ramesh garu, 2BHK painting, total 22000, advance 5000, balance 17000, labour only, Sunday" />
      </ZabaanProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Load Deal' }));
    fireEvent.click(screen.getByRole('button', { name: /Both Parties Confirm/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Copy Hash & Verify/ }));
    const dialog = within(screen.getByRole('dialog'));
    const copy = dialog.getByRole('button', { name: 'Copy hash & payload' });
    fireEvent.click(copy);
    const field = await dialog.findByRole<HTMLTextAreaElement>('textbox', {
      name: 'Hash and canonical agreement payload',
    });
    expect(field).toHaveFocus();
    expect(field.readOnly).toBe(true);
    const selected = field.value.slice(field.selectionStart, field.selectionEnd);
    const [deal] = JSON.parse(localStorage.getItem('zabaan-deals-v1')!);
    expect(selected).toBe(`${deal.hash}\n${deal.payload}`);
    expect(writeText).toHaveBeenNthCalledWith(1, selected);
    expect(await dialog.findByText(/Verified — payload matches/)).toBeVisible();

    fireEvent.click(copy);
    await dialog.findByText('Copied hash & payload');
    expect(writeText).toHaveBeenNthCalledWith(2, selected);
    expect(field).not.toBeInTheDocument();
    expect(dialog.queryByText(/Clipboard unavailable/)).toBeNull();
  });

  it('builds a direct wa.me/91 link when owner phone is spoken and renders the PNG preview + Download PNG fallback', async () => {
    const { revokeObjectURL } = mockCanvasPng();
    const { unmount } = render(
      <ZabaanProvider>
        <LockedHarness text="Ramesh garu, 2BHK painting, total 22000, advance 5000, balance 17000, labour only, Sunday, owner number 9876543210" />
      </ZabaanProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load Deal' }));
    expect((screen.getByLabelText(/Owner \/ Customer WhatsApp Number/) as HTMLInputElement).value).toBe('9876543210');

    fireEvent.click(screen.getByRole('button', { name: /Both Parties Confirm/ }));
    await screen.findByRole('heading', { name: 'A promise, made solid.' });

    const directLink = screen.getByRole('link', { name: /Send Direct to Owner on WhatsApp/ });
    expect(directLink.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);

    const previewImg = await screen.findByAltText('Zabaan Locked Receipt');
    expect(previewImg).toHaveAttribute('src', 'blob:zabaan-receipt-test');

    const downloadLink = screen.getByRole('link', { name: /Download PNG/ });
    expect(downloadLink).toHaveAttribute('href', 'blob:zabaan-receipt-test');
    expect(downloadLink).toHaveAttribute('download', 'zabaan-receipt-Ramesh.png');

    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:zabaan-receipt-test');
  });

  it('calls navigator.share with files ONLY and silently ignores AbortError when native file sharing is supported', async () => {
    mockCanvasPng();
    const share = vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError'));
    const canShare = vi.fn().mockReturnValue(true);
    vi.stubGlobal('navigator', { ...navigator, share, canShare });

    render(
      <ZabaanProvider>
        <LockedHarness text="Ramesh garu, 2BHK painting, total 22000, advance 5000, balance 17000, labour only, Sunday" />
      </ZabaanProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load Deal' }));
    fireEvent.click(screen.getByRole('button', { name: /Both Parties Confirm/ }));
    await screen.findByRole('heading', { name: 'A promise, made solid.' });

    // Without owner number, Skip & Pick Contact link is available
    const skipLink = screen.getByRole('link', { name: /Skip & Pick Contact in WhatsApp/ });
    expect(skipLink.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/\?text=/);

    const sharePhotoButton = await screen.findByRole('button', { name: /Share Receipt Photo/ });
    fireEvent.click(sharePhotoButton);

    await waitFor(() => expect(share).toHaveBeenCalledOnce());
    const [payload] = share.mock.calls[0]!;
    expect(Object.keys(payload)).toEqual(['files']);
    expect(payload.files).toHaveLength(1);
    expect(payload.files[0]).toBeInstanceOf(File);
    expect(payload.files[0].type).toBe('image/png');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows Cryptographic Seal box and verifies interactive tamper -> mismatch -> restore flow', async () => {
    mockCanvasPng();
    render(
      <ZabaanProvider>
        <LockedHarness text="Ramesh garu, 2BHK painting, total 22000, advance 5000, balance 17000, labour only, Sunday" />
      </ZabaanProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Load Deal' }));
    fireEvent.click(screen.getByRole('button', { name: /Both Parties Confirm/ }));
    await screen.findByRole('heading', { name: 'A promise, made solid.' });

    expect(screen.getByText('Cryptographic Seal (SHA-256)')).toBeInTheDocument();
    expect(screen.getByText('Digital fingerprint — altering even ₹1 breaks this seal.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Test Tamper \/ Verify Seal/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/VERIFIED — Original deal intact/)).toBeInTheDocument();

    // Change ₹22,000 -> ₹18,000
    fireEvent.change(within(dialog).getByLabelText(/Total Amount/), { target: { value: '18000' } });
    await within(dialog).findByText('TAMPERED — Hash Mismatch');
    expect(within(dialog).getByText('Expected SHA-256')).toBeInTheDocument();
    expect(within(dialog).getByText('Current SHA-256')).toBeInTheDocument();

    // Restore Original Deal -> back to green VERIFIED
    fireEvent.click(within(dialog).getByRole('button', { name: /Restore Original Deal/ }));
    await within(dialog).findByText(/VERIFIED — Original deal intact/);
  });
});
