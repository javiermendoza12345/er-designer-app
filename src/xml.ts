/**
 * Minimal XML reader for draw.io files. It only knows elements, attributes and text: there are no DTDs or
 * entities defined by the file, so an untrusted file cannot pull in anything or grow when it is read.
 */
export type XmlNode = { name: string; attrs: Map<string, string>; children: XmlNode[]; text: string };

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', middot: '·', bull: '•', hellip: '…', ndash: '–', mdash: '—',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', iquest: '¿', iexcl: '¡',
  rarr: '→', larr: '←', copy: '©', reg: '®', deg: '°', times: '×',
};

/** Characters written as codes: &amp; &#39; &#x27; */
export const decodeEntities = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,8}));/gi, (whole, hex: string | undefined, decimal: string | undefined, name: string | undefined) => {
    if (name) return Object.hasOwn(NAMED, name) ? NAMED[name] : whole;
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

const DAMAGED = 'El archivo está dañado: su XML no se puede leer.';
const ATTRIBUTE = /([^\s=/>"']+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** The end of a tag, skipping the ">" that are inside quotes. */
function tagEnd(text: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (c === '>') return i;
    if (c === '"' || c === "'") {
      i = text.indexOf(c, i + 1);
      if (i < 0) return -1;
    }
  }
  return -1;
}

export function parseXml(text: string): XmlNode {
  const top: XmlNode = { name: '', attrs: new Map(), children: [], text: '' };
  const open = [top];
  const past = (mark: string, from: number) => {
    const at = text.indexOf(mark, from);
    if (at < 0) throw new Error(DAMAGED);
    return at + mark.length;
  };
  let i = 0;
  while (i < text.length) {
    const parent = open[open.length - 1];
    const start = text.indexOf('<', i);
    parent.text += decodeEntities(text.slice(i, start < 0 ? undefined : start));
    if (start < 0) break;
    if (text.startsWith('<!--', start)) i = past('-->', start);
    else if (text.startsWith('<![CDATA[', start)) {
      i = past(']]>', start);
      parent.text += text.slice(start + 9, i - 3);
    } else if (text.startsWith('<?', start)) i = past('?>', start);
    else if (text.startsWith('<!', start)) i = past('>', start);
    else {
      const end = tagEnd(text, start);
      if (end < 0) throw new Error(DAMAGED);
      const inner = text.slice(start + 1, end);
      i = end + 1;
      if (inner.startsWith('/')) {
        if (open.length < 2 || open.pop()!.name !== inner.slice(1).trim()) throw new Error(DAMAGED);
        continue;
      }
      const node: XmlNode = { name: /^[^\s/]+/.exec(inner)?.[0] ?? '', attrs: new Map(), children: [], text: '' };
      // Line breaks inside an attribute are written as codes; a real one counts as a space.
      for (const [, name, double, single] of inner.matchAll(ATTRIBUTE)) node.attrs.set(name, decodeEntities((double ?? single).replace(/[\r\n\t]/g, ' ')));
      parent.children.push(node);
      if (!inner.endsWith('/')) open.push(node);
    }
  }
  if (open.length !== 1 || !top.children.length) throw new Error(DAMAGED);
  return top.children[0];
}

/** The text of an HTML label, with its lines. Nothing of the HTML is kept. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/[\r\n\t ]+/g, ' ')
      .replace(/<(style|script|title)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      // The spaces are already single, so from here \r is the mark of a <br> and \n that of a block.
      .replace(/<(?:br|hr)\b[^<>]*>/gi, '\r')
      .replace(/<\/?(?:p|div|li|ul|ol|h\d|tr|table|tbody|blockquote)\b[^<>]*>/gi, '\n')
      // One after another, the end of a block and the start of the next are a single line break.
      .replace(/ ?\n ?/g, '\n')
      .replace(/\n+/g, '\n')
      // A line break right before the end of a block is that same line, unless the block had nothing else.
      .replaceAll('\n\r\n', '\n\n')
      .replace(/\r\n?/g, '\n')
      .replace(/<\/td>\s*<td\b[^>]*>/gi, ' ')
      .replace(/<\/?[a-z][^<>]*>/gi, ''),
  )
    .replace(/[ ​]/g, (c) => (c === '​' ? '' : ' '))
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
