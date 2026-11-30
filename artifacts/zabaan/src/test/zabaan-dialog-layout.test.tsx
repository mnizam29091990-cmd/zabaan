import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { ZabaanProvider, useZabaan } from '@/context/zabaan-context';
import { AppFooter, TextFallback } from '@/components/app-overlays';

beforeEach(() => localStorage.clear());
afterEach(cleanup);
function expectCompact(dialog: HTMLElement) {
 expect(dialog).toHaveClass('zabaan-modal-card', 'relative', 'w-[92vw]', 'max-w-md', 'mx-auto', 'rounded-2xl', 'p-5', 'max-h-[85vh]', 'overflow-y-auto');
 expect(dialog.parentElement).toHaveClass('fixed', 'inset-0', 'z-50', 'flex', 'items-center', 'justify-center', 'bg-black/50', 'p-4');
 expect(dialog.querySelector('button[aria-label="Close"]') ?? screen.getByRole('button', { name: 'Close' })).toHaveClass('absolute', 'right-4', 'top-4');
}
describe('Shared compact modal layout', () => {
 it('centres the shared Dialog card within its overlay and closes normally', () => {
  render(<Dialog defaultOpen><DialogContent><DialogTitle>Shared dialog</DialogTitle><DialogDescription>Shared content</DialogDescription></DialogContent></Dialog>);
  expectCompact(screen.getByRole('dialog'));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 });
 it('applies the same sizing and close placement to the shared AlertDialog wrapper', () => {
  render(<AlertDialog defaultOpen><AlertDialogContent><AlertDialogTitle>Confirm action</AlertDialogTitle><AlertDialogDescription>Cancel without changing anything.</AlertDialogDescription></AlertDialogContent></AlertDialog>);
  expectCompact(screen.getByRole('alertdialog'));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
 });
 it('keeps the inspector on the common card layout', () => {
  render(<ZabaanProvider><AppFooter /></ZabaanProvider>);
  fireEvent.click(screen.getByRole('button', { name: /Zero-Key Engine Inspector/ }));
  expectCompact(screen.getByRole('dialog'));
  expect(screen.getByRole('heading', { name: 'Zero-Key Engine Inspector' })).toBeInTheDocument();
 });
 it('keeps the custom-text form on the common card layout', () => {
  function OpenText() {
   const { setFallback } = useZabaan();
   return <><button onClick={() => setFallback(true)}>Open text</button><TextFallback /></>;
  }
  render(<ZabaanProvider><OpenText /></ZabaanProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Open text' }));
  expectCompact(screen.getByRole('dialog'));
  expect(screen.getByRole('button', { name: /Check these terms/ })).toHaveClass('w-full');
 });
});
