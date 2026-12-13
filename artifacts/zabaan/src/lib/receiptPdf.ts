// Embed the exact receipt canvas as one image so PDF readers need no Indic fonts.
export async function receiptPdf(canvas: HTMLCanvasElement): Promise<Blob> {
  const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob?.type === 'image/jpeg' ? resolve(blob) : reject(new Error('PDF image export unavailable.')),
    'image/jpeg', 0.98,
  ));
  const width = canvas.width / 2;
  const height = canvas.height / 2;
  const draw = `q\n${width} 0 0 ${height} 0 0 cm\n/Receipt Do\nQ\n`;
  const parts: Blob[] = [new Blob(['%PDF-1.4\n'])];
  const offsets: number[] = [];
  const size = () => parts.reduce((total, part) => total + part.size, 0);
  function object(...body: BlobPart[]) {
    offsets.push(size());
    parts.push(new Blob([`${offsets.length} 0 obj\n`, ...body, '\nendobj\n']));
  }
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Receipt 4 0 R >> >> /Contents 5 0 R >>`);
  object(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size} >>\nstream\n`, jpeg, '\nendstream');
  object(`<< /Length ${draw.length} >>\nstream\n${draw}endstream`);
  const count = offsets.length + 1;
  const entries = offsets.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('');
  const trailer = `xref\n0 ${count}\n0000000000 65535 f \n${entries}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${size()}\n%%EOF\n`;
  return new Blob([...parts, trailer], { type: 'application/pdf' });
}
