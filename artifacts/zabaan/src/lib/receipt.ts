import { nativeSummary } from '@/lib/bilingual';
import { displayScope, formatIST } from '@/lib/display';
import { formatDeadlineDisplay } from '@/lib/deadlineResolver';
import { rupees, type SavedDeal } from '@/types/deal';

const fonts = "'Noto Sans Telugu', 'Noto Sans Devanagari', system-ui, sans-serif";
export function receiptFilename(contractor: string) {
 return `zabaan-receipt-${contractor.trim().replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'deal'}.png`;
}

async function waitForFonts(timeoutMs = 1500): Promise<void> {
 if (typeof document === 'undefined' || !document.fonts?.ready) return;
 await Promise.race([
  document.fonts.ready.then(() => undefined).catch(() => undefined),
  new Promise<void>(resolve => {
   window.setTimeout(resolve, timeoutMs);
  }),
 ]);
}

export async function renderReceipt(deal: SavedDeal): Promise<HTMLCanvasElement> {
 await waitForFonts(1500);
 const canvas = document.createElement('canvas'); canvas.width = 1080; canvas.height = 1350;
 const ctx = canvas.getContext('2d');
 if (!ctx) throw new Error('Receipt export is unavailable in this browser.');
 ctx.fillStyle = '#FAF7F2'; ctx.fillRect(0, 0, 1080, 1350);
 ctx.fillStyle = '#0E7C4D'; ctx.fillRect(0, 0, 1080, 190);
 ctx.fillStyle = '#FFFFFF'; ctx.font = `bold 43px ${fonts}`;
 ctx.fillText(deal.language === 'tenglish' ? 'ZABAAN LOCKED | మాట ఖరారు' : 'ZABAAN LOCKED | ज़बान पक्की', 60, 88);
 ctx.font = `25px ${fonts}`; ctx.fillText('Your word. Their promise. | Saved on your device.', 60, 142);

 // Layout the complete content first, then scale to fit the fixed-size card.
 const rows: { text: string; bold: boolean; gap?: number }[] = [];
 ctx.font = `30px ${fonts}`;
 const wrap = (value: string, bold = false) => {
  ctx.font = `${bold ? 'bold ' : ''}30px ${fonts}`;
  let line = '';
  for (const word of value.split(/\s+/u)) {
   // Break very long words too, so native-script strings and hashes stay inside the card.
   for (const part of word.match(/.{1,24}/gu) ?? []) {
    const next = line ? `${line} ${part}` : part;
    if (line && ctx.measureText(next).width > 960) { rows.push({ text: line, bold }); line = part; }
    else line = next;
   }
  }
  if (line) rows.push({ text: line, bold });
  rows.push({ text: '', bold: false, gap: 14 });
 };
 const isHindi = deal.language === 'hinglish';
 wrap(
  isHindi
   ? `${deal.terms.contractorName} · कुल राशि ${rupees(deal.terms.totalAmount)}`
   : `${deal.terms.contractorName} · ${rupees(deal.terms.totalAmount)}`,
  true,
 );
 wrap(nativeSummary(deal.terms, deal.language));
 wrap(`Work scope: ${displayScope(deal.terms, deal.transcript)}`);
 wrap(
  isHindi
   ? `सामान कौन लाएगा / Materials owner: ${deal.terms.materialOwner ?? 'Not specified'}`
   : `Materials owner: ${deal.terms.materialOwner ?? 'Not specified'}`,
 );
 wrap(`Finish by: ${formatDeadlineDisplay(deal.terms.deadline, deal.terms.resolvedDeadline)}`);
 wrap(isHindi ? 'भुगतान विवरण · Milestone payments' : 'Milestone payments', true);
 deal.terms.milestones.forEach(m => {
  const label = isHindi
   ? m.id === 'advance'
    ? 'एडवांस / Advance'
    : m.id === 'on-completion'
     ? 'बाकी भुगतान / On completion'
     : m.label
   : m.label;
  wrap(`${label}: ${rupees(m.amount)} · ${m.status}`);
 });
 wrap(`Locked: ${formatIST(deal.timestamp)}`);
 const totalHeight = rows.reduce((sum, row) => sum + (row.gap ?? 46), 0);
 const scale = Math.min(1, 950 / totalHeight);
 ctx.save(); ctx.translate(60, 245); ctx.scale(scale, scale);
 let y = 0;
 for (const row of rows) {
  if (!row.gap) {
   ctx.font = `${row.bold ? 'bold ' : ''}30px ${fonts}`; ctx.fillStyle = row.bold ? '#0E7C4D' : '#25312C';
   ctx.fillText(row.text, 0, y);
  }
  y += row.gap ?? 46;
 }
 ctx.restore();
 ctx.fillStyle = '#0E7C4D'; ctx.fillRect(60, 1230, 960, 2);
 ctx.font = `bold 24px ${fonts}`; ctx.fillText(`SHA-256 · ${deal.hash.slice(0, 28)}…`, 60, 1273);
 ctx.fillStyle = '#59655F'; ctx.font = `20px ${fonts}`;
 ctx.fillText('On-device integrity proof · Payment status is self-reported.', 60, 1311);
 return canvas;
}

export interface ReceiptArtifact {
 blob: Blob;
 file: File;
 previewUrl: string;
 filename: string;
}

export async function generateReceiptArtifact(deal: SavedDeal): Promise<ReceiptArtifact> {
 const canvas = await renderReceipt(deal);
 const blob = await new Promise<Blob>((resolve, reject) =>
  canvas.toBlob(value => (value ? resolve(value) : reject(new Error('PNG export failed.'))), 'image/png'),
 );
 const filename = receiptFilename(deal.terms.contractorName || 'deal');
 const file = new File([blob], filename, { type: 'image/png' });
 const previewUrl = URL.createObjectURL(blob);
 return { blob, file, previewUrl, filename };
}

export async function downloadReceipt(deal: SavedDeal) {
 const { previewUrl, filename } = await generateReceiptArtifact(deal);
 const link = document.createElement('a'); link.href = previewUrl; link.download = filename;
 document.body.appendChild(link); link.click(); link.remove();
 window.setTimeout(() => URL.revokeObjectURL(previewUrl), 1000);
}
