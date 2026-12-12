export type Paper = 'fit' | 'a4' | 'letter' | 'legal' | 'a3' | 'tabloid';

/** Portrait sizes in points (1/72 inch). "fit" makes the page as big as the diagram. */
export const PAPERS: Record<Paper, { label: string; size: [number, number] | null }> = {
  fit: { label: 'Ajustado al diagrama', size: null },
  a4: { label: 'A4 (210 × 297 mm)', size: [595.28, 841.89] },
  letter: { label: 'Carta (8.5 × 11 in)', size: [612, 792] },
  legal: { label: 'Oficio (8.5 × 14 in)', size: [612, 1008] },
  a3: { label: 'A3 (297 × 420 mm)', size: [841.89, 1190.55] },
  tabloid: { label: 'Tabloide (11 × 17 in)', size: [792, 1224] },
};

const MARGIN = 28;
/** Largest page side PDF viewers accept. */
const MAX_PAGE = 14400;

/** Page size and where the picture goes in it, in points. `width` and `height` are the diagram's size in px. */
export function pageLayout(paper: Paper, landscape: boolean, width: number, height: number) {
  const size = PAPERS[paper].size;
  if (!size) {
    const k = Math.min(0.75, MAX_PAGE / Math.max(width, height)); // 96 px = 72 pt
    return { page: [width * k, height * k] as const, x: 0, y: 0, w: width * k, h: height * k };
  }
  const [pw, ph] = landscape ? [size[1], size[0]] : size;
  // Small diagrams are not enlarged beyond their real size.
  const k = Math.min(0.75, (pw - MARGIN * 2) / width, (ph - MARGIN * 2) / height);
  const [w, h] = [width * k, height * k];
  return { page: [pw, ph] as const, x: (pw - w) / 2, y: ph - MARGIN - h, w, h };
}

/** Builds a one-page PDF around a JPEG image. */
export function buildPdf(
  jpeg: Uint8Array,
  pixels: { width: number; height: number },
  layout: ReturnType<typeof pageLayout>,
  title: string,
): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const add = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (body: () => void) => {
    offsets.push(length);
    add(`${offsets.length} 0 obj\n`);
    body();
    add('\nendobj\n');
  };
  const n = (value: number) => value.toFixed(2);
  // UTF-16 text string, so accents in the title are kept.
  let utf16 = '';
  for (let i = 0; i < title.length; i++) utf16 += title.charCodeAt(i).toString(16).padStart(4, '0');
  const content = `q ${n(layout.w)} 0 0 ${n(layout.h)} ${n(layout.x)} ${n(layout.y)} cm /Im0 Do Q`;

  add('%PDF-1.4\n');
  add(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // marks the file as binary
  object(() => add('<< /Type /Catalog /Pages 2 0 R >>'));
  object(() => add('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  object(() =>
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(layout.page[0])} ${n(layout.page[1])}] ` +
        '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>',
    ),
  );
  object(() => {
    add(
      `<< /Type /XObject /Subtype /Image /Width ${pixels.width} /Height ${pixels.height} /ColorSpace /DeviceRGB ` +
        `/BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    );
    add(jpeg);
    add('\nendstream');
  });
  object(() => add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  object(() => add(`<< /Title <FEFF${utf16.toUpperCase()}> /Creator (ER Designer) >>`));
  const start = length;
  add(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) add(`${String(offset).padStart(10, '0')} 00000 n \n`);
  add(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${start}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
