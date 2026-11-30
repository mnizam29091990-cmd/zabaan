import { webcrypto } from 'node:crypto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { VoiceHome } from '@/components/voice-home';
import { DealAudit } from '@/components/deal-audit';
import { LockedCard } from '@/components/locked-card';
import { AppHeader, TextFallback } from '@/components/app-overlays';

// Exercise the original components without needing microphone permission or
// network speech services. Hashing uses the real Web Crypto implementation.
function Screens() {
  const { locked, terms } = useZabaan();
  return <>
    <AppHeader />
    {locked ? <LockedCard /> : terms ? <DealAudit /> : <VoiceHome />}
    <TextFallback />
  </>;
}

function mountApp() {
  return render(<ZabaanProvider><Screens /></ZabaanProvider>);
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Migrated agreement flow', () => {
  it('audits, fixes, locks, verifies and reopens a saved deal after remount', async () => {
    const app = mountApp();
    fireEvent.click(screen.getByRole('button', { name: /Vijayawada/ }));
    expect(await screen.findByRole('heading', { name: /Loophole Caught/ }, { timeout: 2500 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Both Parties Confirm/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Play 5-Sec Voice Fix/ }));
    expect(screen.getByText('3/3 passed')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Both Parties Confirm/ }));
    await screen.findByRole('heading', { name: 'A promise, made solid.' });
    fireEvent.click(screen.getByRole('button', { name: /^Verify Hash$/ }));
    await screen.findByText('✓ Cryptographically verified on-device (0 bytes altered)');
    expect(screen.getByText(/IST$/).textContent).toMatch(/^\d{2} [A-Z][a-z]{2} \d{4}, \d{1,2}:\d{2} (am|pm) IST$/i);
    fireEvent.click(screen.getByRole('button', { name: /Copy Hash & Verify/ }));
    await screen.findByText('Verified — payload matches the SHA-256 proof.');
    const proofDialog = screen.getByRole('dialog');
    expect(proofDialog).toHaveClass('zabaan-modal-card', 'max-w-md', 'max-h-[85vh]');
    expect(proofDialog.querySelector('code')).toHaveClass('break-all', 'font-mono', 'text-xs');
    expect(proofDialog.querySelector('pre')).toHaveClass('break-words', 'whitespace-pre-wrap', 'text-xs');
    expect(screen.getByRole('button', { name: 'Copy hash & payload' })).toHaveClass('w-full');
    const original = JSON.parse(localStorage.getItem('zabaan-deals-v1')!);
    // Raw ISO stays inside the hashed payload so verification is deterministic.
    expect(original[0].payload).toContain(original[0].timestamp);
    expect(original).toHaveLength(1);
    expect(original[0].hash).toMatch(/^[a-f0-9]{64}$/);
    app.unmount();
    mountApp();
    fireEvent.click(screen.getByRole('button', { name: 'Saved Deals (1)' }));
    fireEvent.click(screen.getByRole('button', { name: /Painting.*22,000/ }));
    await screen.findByRole('heading', { name: 'A promise, made solid.' });
    const status = screen.getAllByRole('button', { name: /Change .* status: Pending/ })[0];
    fireEvent.click(status);
    await waitFor(() => {
      const updated = JSON.parse(localStorage.getItem('zabaan-deals-v1')!);
      expect(updated[0].terms.milestones[0].status).toBe('Paid');
      expect(updated[0].hash).toBe(original[0].hash);
    });
  });
});
