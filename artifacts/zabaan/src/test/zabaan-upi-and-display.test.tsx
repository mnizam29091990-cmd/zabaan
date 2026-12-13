import { webcrypto } from 'node:crypto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { VoiceHome } from '@/components/voice-home';
import { DealAudit } from '@/components/deal-audit';
import { LockedCard } from '@/components/locked-card';
import { UpiPayDialog } from '@/components/upi-pay-dialog';
import { displayScope, formatIST, isValidUpiId, upiUri } from '@/lib/display';
import type { DealTerms } from '@/types/deal';

function Screens() {
  const { locked, terms } = useZabaan();
  return locked ? <LockedCard /> : terms ? <DealAudit /> : <VoiceHome />;
}

beforeEach(() => { localStorage.clear(); vi.stubGlobal('crypto', webcrypto); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('display helpers', () => {
  it('formats ISO timestamps as readable IST', () => {
    expect(formatIST('2026-11-28T08:40:00.000Z')).toMatch(/^28 Nov 2026, 02:10 pm IST$/i);
  });
  it('replaces a scope that repeats the whole transcript with a concise label', () => {
    const terms = { trade: 'Painting', contractorName: 'Ramesh', totalAmount: 22000, scope: 'Paint the  2BHK. Total 22000.' } as DealTerms;
    expect(displayScope(terms, 'paint the 2BHK.\nTotal 22000.')).toBe('Painting · Ramesh (₹22,000)');
    expect(displayScope({ ...terms, scope: '2BHK painting' }, 'Paint the 2BHK. Total 22000.')).toBe('2BHK painting');
  });
  it('builds UPI links and rejects malformed IDs', () => {
    expect(upiUri('mestri@upi', 'Ramesh garu', 5000, 'Advance')).toBe('upi://pay?pa=mestri@upi&pn=Ramesh%20garu&am=5000&cu=INR&tn=Zabaan-Advance');
    expect(isValidUpiId('judge.name@okhdfc')).toBe(true);
    expect(isValidUpiId('not a upi')).toBe(false);
    expect(isValidUpiId('a@b&am=1')).toBe(false);
  });
});

describe('UPI payment dialog', () => {
  it.each(['initial attempt', 'retry after success'])('keeps the recipient selectable and payment pending when copying is denied: %s', async scenario => {
    const writeText = vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
    vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
    const milestone = { id: 'advance', label: 'Advance', amount: 5000, status: 'Pending' as const };
    const onMarkPaid = vi.fn(() => true);
    const onClose = vi.fn();
    render(<UpiPayDialog milestone={milestone} contractor="Ramesh" onMarkPaid={onMarkPaid} onClose={onClose} />);
    const recipient = 'judge@okaxis';
    const input = screen.getByLabelText<HTMLInputElement>('Recipient UPI ID');
    fireEvent.change(input, { target: { value: recipient } });
    const copy = screen.getByRole('button', { name: 'Copy UPI ID' });
    if (scenario === 'retry after success') {
      writeText.mockResolvedValueOnce(undefined);
      fireEvent.click(copy);
      await screen.findByRole('button', { name: 'Copied' });
    }
    fireEvent.click(copy);
    expect(await screen.findByRole('alert')).toHaveTextContent('Clipboard unavailable. Select the UPI ID and copy it manually.');
    expect(writeText).toHaveBeenLastCalledWith(recipient);
    expect(copy).toHaveAccessibleName('Copy UPI ID');
    expect(screen.queryByText('Copied')).not.toBeInTheDocument();
    expect(input).toBeEnabled();
    expect(input).toHaveValue(recipient);
    input.focus();
    input.select();
    expect(input).toHaveFocus();
    expect(input.value.slice(input.selectionStart!, input.selectionEnd!)).toBe(recipient);
    expect(onMarkPaid).not.toHaveBeenCalled();
    expect(milestone.status).toBe('Pending');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('locks a single-price live deal without zero payment cards or malformed share, proof, and UPI data', async () => {
    function LiveDeal() {
      const { processText } = useZabaan();
      return <><button onClick={() => processText('Ramesh garu, 2BHK painting 22,000 by Sunday. Labour only.')}>Use live text</button><Screens /></>;
    }
    render(<ZabaanProvider><LiveDeal /></ZabaanProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Use live text' }));
    fireEvent.click(screen.getByRole('button', { name: /Both Parties Confirm/ }));
    await screen.findByRole('heading', { name: 'A promise, made solid.' });
    const buttons = screen.getAllByRole('button', { name: /via UPI/ });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toContain('₹22,000');
    expect(document.body.textContent).not.toMatch(/₹0\b|NaN|undefined/);
    const share = screen.getByRole('link', { name: /Share on WhatsApp/ });
    expect(decodeURIComponent(share.getAttribute('href')!)).not.toMatch(/₹0\b|NaN|undefined/);
    const stored = JSON.parse(localStorage.getItem('zabaan-deals-v1')!)[0];
    expect(stored.payload).not.toMatch(/NaN|undefined|"amount":0/);
    fireEvent.click(buttons[0]!);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveClass('upi-payment-modal', 'relative', 'w-[92vw]', 'max-w-md', 'mx-auto', 'rounded-2xl', 'p-5');
    expect(dialog.parentElement).toHaveClass('fixed', 'inset-0', 'flex', 'items-center', 'justify-center', 'bg-black/50', 'p-4');
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveClass('absolute', 'right-4', 'top-4');
    expect(within(dialog).getByRole('link', { name: /Open UPI App/ }).getAttribute('href')).toContain('am=22000');
    expect(dialog.textContent).not.toMatch(/₹0\b|NaN|undefined/);
  });
  it('shows a live QR, follows the edited UPI ID, and marks the milestone paid', async () => {
    render(<ZabaanProvider><Screens /></ZabaanProvider>);
    fireEvent.click(screen.getByRole('button', { name: /Vijayawada/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Play 5-Sec Voice Fix/ }, { timeout: 2500 }));
    fireEvent.click(screen.getByRole('button', { name: /Both Parties Confirm/ }));
    await screen.findByRole('heading', { name: 'A promise, made solid.' });
    const hashBefore = JSON.parse(localStorage.getItem('zabaan-deals-v1')!)[0].hash;

    fireEvent.click(screen.getAllByRole('button', { name: /via UPI/ })[0]!);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('UPI payment QR code').querySelector('svg')).not.toBeNull();
    expect(within(dialog).getByLabelText('UPI payment QR code')).toHaveClass('w-44', 'h-44', 'mx-auto', 'my-3');
    const open = within(dialog).getByRole('link', { name: /Open UPI App/ });
    expect(open.getAttribute('href')).toMatch(/^upi:\/\/pay\?pa=mestri@upi&pn=.+&am=\d+&cu=INR&tn=Zabaan-/);

    fireEvent.change(within(dialog).getByLabelText('Recipient UPI ID'), { target: { value: 'judge@okaxis' } });
    expect(within(dialog).getByRole('link', { name: /Open UPI App/ }).getAttribute('href')).toContain('pa=judge@okaxis');
    fireEvent.change(within(dialog).getByLabelText('Recipient UPI ID'), { target: { value: 'broken id' } });
    expect(within(dialog).getByText('Enter a valid UPI ID to show the QR code.')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Recipient UPI ID'), { target: { value: 'judge@okaxis' } });

    fireEvent.click(within(dialog).getByRole('button', { name: /Mark Milestone Paid/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const stored = JSON.parse(localStorage.getItem('zabaan-deals-v1')!)[0];
    expect(stored.terms.milestones[0].status).toBe('Paid');
    expect(stored.hash).toBe(hashBefore);
  });
});
