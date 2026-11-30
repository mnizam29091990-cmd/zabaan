import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { VoiceHome } from '@/components/voice-home';
import { DealAudit } from '@/components/deal-audit';
import { homeDemoPairs } from '@/data/home-demos';
import { parseTranscript } from '@/lib/parser';
import { auditTerms, canLock } from '@/lib/rulesEngine';

const cancel = vi.fn(); const speak = vi.fn();
beforeEach(() => {
 localStorage.clear(); vi.useFakeTimers(); cancel.mockClear(); speak.mockClear();
 vi.stubGlobal('speechSynthesis', { cancel, speak, getVoices: () => [{ name: 'Google Telugu', lang: 'te-IN' }] });
 vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
 vi.stubGlobal('Audio', class { play() { return Promise.reject(new Error('Use browser voice')); } pause() {} removeAttribute() {} load() {} });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
function mount() {
 let state: ReturnType<typeof useZabaan> | undefined;
 function Screens() { state = useZabaan(); return state.terms ? <DealAudit /> : <VoiceHome />; }
 const app = render(<ZabaanProvider><Screens /></ZabaanProvider>);
 return { ...app, state: () => { if (!state) throw new Error('Missing context'); return state; } };
}
describe('Home demo switcher and non-blocking playback', () => {
 it('shows two full-width cards and cycles through exactly the two requested pairs', () => {
  mount();
  const cards = screen.getAllByRole('button', { name: /^Play .* demo$/ });
  expect(cards).toHaveLength(2);
  expect(cards[0]?.parentElement).toHaveClass('grid', 'grid-cols-1', 'w-full', 'gap-2.5');
  expect(screen.getByText('Vijayawada · TENGLISH')).toBeInTheDocument();
  expect(screen.getByText('₹22,000 · Ramesh garu')).toBeInTheDocument();
  expect(screen.getByText('1 hidden gap')).toBeInTheDocument();
  expect(screen.getByText('2 hidden gaps')).toBeInTheDocument();
  const more = screen.getByRole('button', { name: 'More demos' });
  expect(more).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(more);
  expect(more).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Play Hyderabad demo' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Play Warangal demo' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Play Vijayawada demo' })).not.toBeInTheDocument();
  fireEvent.click(more);
  expect(more).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: 'Play Guntur demo' })).toBeInTheDocument();
 });
 it.each(homeDemoPairs.flatMap((pair, pairIndex) => pair.map(demo => ({ ...demo, pairIndex }))))('clicking the $scenario.location card previews the full transcript and audits after exactly one second', async ({ scenario, pairIndex }) => {
  const app = mount();
  if (pairIndex) fireEvent.click(screen.getByRole('button', { name: 'More demos' }));
  const card = screen.getByRole('button', { name: `Play ${scenario.location} demo` });
  fireEvent.click(within(card).getByText(scenario.title));
  expect(cancel).toHaveBeenCalled();
  expect(app.state().transcript).toBe(scenario.spoken);
  expect(screen.getByText(scenario.spoken)).toBeInTheDocument();
  expect(screen.getByText('Playing your demo deal…')).toBeInTheDocument();
  expect(card).toHaveAttribute('data-active', 'true');
  expect(document.querySelectorAll('.recording .voice-tick')).toHaveLength(7);
  expect(app.state().recording).toBe(false); // Preview never requests a microphone.
  await act(async () => { vi.advanceTimersByTime(999); });
  expect(app.state().terms).toBeNull();
  await act(async () => { vi.advanceTimersByTime(1); });
  const expected = parseTranscript(scenario.spoken, scenario.trade);
  expect(app.state().terms).toEqual(expected);
  expect(screen.getByRole('heading', { name: /Loophole Caught/ })).toBeInTheDocument();
  const gaps = auditTerms(expected).filter(check => !check.passed).length;
  expect(screen.getByText(`${gaps} hidden ${gaps === 1 ? 'gap' : 'gaps'}`)).toBeInTheDocument();
  expect(app.state().demoPlaying).toBe(false);
  // Speech mock deliberately never emits onend: it cannot hold up navigation.
  expect(speak).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Play 5-Sec Voice Fix' }));
  expect(canLock(app.state().terms!)).toBe(true);
 });
 it('cancels the older timer when a second card is clicked during preview', async () => {
  const app = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Play Vijayawada demo' }));
  await act(async () => { vi.advanceTimersByTime(500); });
  fireEvent.click(screen.getByRole('button', { name: 'Play Guntur demo' }));
  await act(async () => { vi.advanceTimersByTime(500); });
  expect(app.state().terms).toBeNull();
  await act(async () => { vi.advanceTimersByTime(500); });
  expect(app.state().demo?.id).toBe('guntur');
  expect(app.state().terms?.totalAmount).toBe(18000);
  expect(screen.getByText('2 hidden gaps')).toBeInTheDocument();
 });
 it('does not reopen a delayed demo after Reset or replace a submitted custom deal', async () => {
  const app = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Play Vijayawada demo' }));
  act(() => app.state().newDeal());
  await act(async () => { vi.advanceTimersByTime(1000); });
  expect(app.state().terms).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Play Guntur demo' }));
  act(() => app.state().processText('Total 10000. Labour only. Sunday.'));
  await act(async () => { vi.advanceTimersByTime(1000); });
  expect(app.state().terms?.totalAmount).toBe(10000);
 });
 it('cleans up a pending preview timer on unmount', () => {
  const app = mount();
  fireEvent.click(screen.getByRole('button', { name: 'Play Vijayawada demo' }));
  expect(vi.getTimerCount()).toBe(1);
  app.unmount();
  expect(vi.getTimerCount()).toBe(0);
 });
});
