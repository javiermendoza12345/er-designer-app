/** The format of .drawio files: pages (often compressed), cells with their styles, and positions relative to their parent. */
import { htmlToText, parseXml, type XmlNode } from './xml';

type Point = { x: number; y: number };
export type Page = { name: string; background?: string; cells: Cell[]; byId: Map<string, Cell> };

/** More than this is not a diagram: it is a file made to fill the memory. */
const MAX_SIZE = 60_000_000;
const MAX_CELLS = 20_000;

/** Pages are compressed with deflate, in base64, after being encoded as a URL. */
async function inflate(text: string): Promise<string> {
  try {
    const bytes = Uint8Array.from(atob(text.trim()), (c) => c.charCodeAt(0));
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const decoder = new TextDecoder();
    let result = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      result += decoder.decode(value, { stream: true });
      if (result.length > MAX_SIZE) {
        await reader.cancel();
        throw new Error('too big');
      }
    }
    return decodeURIComponent(result + decoder.decode());
  } catch {
    throw new Error('No se pudo descomprimir una página del archivo de draw.io.');
  }
}

export async function pagesOf(text: string): Promise<Page[]> {
  let root = parseXml(text.replace(/^﻿/, ''));
  if (root.name === 'svg') {
    // Editable pictures carry the diagram in an attribute.
    const content = root.attrs.get('content');
    if (!content?.includes('<')) throw new Error('Esa imagen SVG no trae un diagrama de draw.io dentro.');
    root = parseXml(content);
  }
  if (root.name === 'mxGraphModel') return [pageFrom(root, '')];
  if (root.name !== 'mxfile') throw new Error('El archivo no es un diagrama de draw.io.');
  const pages: Page[] = [];
  for (const diagram of root.children.filter((c) => c.name === 'diagram')) {
    const model = diagram.children.find((c) => c.name === 'mxGraphModel') ?? (diagram.text.trim() ? parseXml(await inflate(diagram.text)) : undefined);
    if (model) pages.push(pageFrom(model, diagram.attrs.get('name') ?? ''));
  }
  return pages;
}

const number = (text: string | undefined) => {
  const value = Number(text);
  return Number.isFinite(value) ? Math.max(-1e6, Math.min(1e6, value)) : 0;
};
const pointFrom = (p: XmlNode | undefined): Point | undefined => p && { x: number(p.attrs.get('x')), y: number(p.attrs.get('y')) };

/** "rounded=1;ellipse;" in parts: the words without a value name the figure. */
function styleFrom(text: string): { style: Map<string, string>; words: string[] } {
  const style = new Map<string, string>();
  const words: string[] = [];
  for (const part of text.split(';')) {
    const at = part.indexOf('=');
    if (at > 0) style.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
    else if (part.trim()) words.push(part.trim());
  }
  return { style, words };
}

const BASES = new Set(['text', 'swimlane', 'group', 'ellipse', 'rhombus', 'image', 'line', 'edgeLabel', 'triangle', 'hexagon', 'cylinder', 'label', 'shape']);

export class Cell {
  readonly vertex: boolean;
  readonly edge: boolean;
  readonly parent: string;
  readonly source?: string;
  readonly target?: string;
  readonly value: string;
  readonly style: Map<string, string>;
  /** What draws it: "shape=" or the first word of the style. */
  readonly figure: string;
  readonly collapsed: boolean;
  readonly c4Type?: string;
  readonly children: Cell[] = [];
  /** Where a label goes along its line, from -1 to 1. */
  readonly at: number;
  isLabel = false;
  /** Only keeps its contents together; it is not drawn. */
  isGroup = false;
  /** The outermost group it belongs to. */
  group?: string;
  x = 0;
  y = 0;
  width: number;
  height: number;
  readonly ends: { source?: Point; target?: Point; points: Point[] };
  private readonly relative: boolean;
  private readonly offset: Point;

  constructor(
    readonly id: string,
    cell: XmlNode,
    owner: XmlNode,
  ) {
    const { attrs } = cell;
    this.vertex = attrs.get('vertex') === '1';
    this.edge = attrs.get('edge') === '1';
    this.parent = attrs.get('parent') ?? '';
    this.source = attrs.get('source');
    this.target = attrs.get('target');
    this.collapsed = attrs.get('collapsed') === '1';
    this.c4Type = owner.attrs.get('c4Type');
    const label = (owner === cell ? attrs.get('value') : owner.attrs.get('label')) ?? '';
    // Data of the element written in its label: %name%.
    this.value = owner.attrs.get('placeholders') === '1' ? label.replace(/%([\w-]+)%/g, (whole, key: string) => owner.attrs.get(key) ?? whole) : label;
    const { style, words } = styleFrom(attrs.get('style') ?? '');
    this.style = style;
    const word = words.find((w) => BASES.has(w));
    const shape = style.get('shape') ?? '';
    this.figure = word === 'text' || word === 'swimlane' || word === 'edgeLabel' ? word : shape || word || words[0] || '';
    const geometry = cell.children.find((c) => c.name === 'mxGeometry');
    const g = geometry?.attrs;
    this.relative = g?.get('relative') === '1';
    const named = (as: string) => geometry?.children.find((c) => c.attrs.get('as') === as);
    // A folded frame takes its real size, so what it holds fits.
    const folded = this.collapsed ? named('alternateBounds')?.attrs : undefined;
    this.at = this.relative ? number(g?.get('x')) : 0;
    this.x = number(g?.get('x'));
    this.y = number(g?.get('y'));
    this.width = Math.max(0, number(folded?.get('width') ?? g?.get('width')));
    this.height = Math.max(0, number(folded?.get('height') ?? g?.get('height')));
    this.offset = pointFrom(named('offset')) ?? { x: 0, y: 0 };
    this.ends = { source: pointFrom(named('sourcePoint')), target: pointFrom(named('targetPoint')), points: (named('points')?.children ?? []).map((p) => pointFrom(p)!) };
  }

  /** Turns its position, relative to what holds it, into a place on the page. */
  settle(holder: Cell | undefined): void {
    this.isLabel = this.vertex && !!holder?.edge;
    const origin = holder?.vertex ? holder : { x: 0, y: 0, width: 0, height: 0 };
    if (this.vertex && !this.isLabel) {
      if (this.relative) {
        this.x = this.x * origin.width + this.offset.x;
        this.y = this.y * origin.height + this.offset.y;
      }
      this.x += origin.x;
      this.y += origin.y;
      // Without this being drawn, what it holds still moves together.
      this.isGroup = this.figure === 'group' || (this.children.length > 0 && !this.value && this.style.get('fillColor') === 'none' && this.style.get('strokeColor') === 'none');
      this.group = holder?.group ?? (holder?.isGroup ? holder.id : undefined);
    }
    for (const p of [this.ends.source, this.ends.target, ...this.ends.points]) {
      if (!p) continue;
      p.x += origin.x;
      p.y += origin.y;
    }
  }

  descendants(): Cell[] {
    return this.children.flatMap((c) => [c, ...c.descendants()]);
  }

  /** The label when it is HTML; '' when it is plain text. */
  get html(): string {
    return this.style.get('html') === '1' ? this.value : '';
  }

  plain(html: string): string {
    return htmlToText(html);
  }

  get text(): string {
    return this.html ? htmlToText(this.html) : this.value.trim();
  }

  /** A color as #rrggbb; undefined when it is not set (or it is none). */
  color(key: string): string | undefined {
    // Colors for light and dark pages: light-dark(#fff, #000). The first one.
    const value = /#[0-9a-f]{3,8}\b/i.exec(this.style.get(key) ?? '')?.[0].toLowerCase();
    if (!value) return undefined;
    if (value.length === 4) return `#${[...value.slice(1)].map((c) => c + c).join('')}`;
    return value.length === 7 || value.length === 9 ? value.slice(0, 7) : undefined;
  }

  /** The name of an icon without text: "mxgraph.aws4.lambda_function" is "lambda function". */
  get iconName(): string {
    const source = this.style.get('resIcon') ?? this.style.get('prIcon') ?? this.style.get('grIcon') ?? (this.figure === 'image' || this.figure === 'label' ? (this.style.get('image') ?? '') : this.figure);
    if (source.startsWith('data:')) return 'Imagen';
    return (source.split(/[/.]/).filter((p) => !/^(?:svg|png|jpe?g|gif)$/i.test(p)).pop() ?? '').replace(/[_-]+/g, ' ').trim() || 'Imagen';
  }
}

export function isDark(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 < 140;
}

function pageFrom(model: XmlNode, name: string): Page {
  const root = model.children.find((c) => c.name === 'root');
  const byId = new Map<string, Cell>();
  const hidden = new Set<string>();
  for (const item of root?.children ?? []) {
    const cell = item.name === 'mxCell' ? item : item.children.find((c) => c.name === 'mxCell');
    const id = item.attrs.get('id') ?? cell?.attrs.get('id');
    if (!cell || !id || byId.has(id)) continue;
    if (byId.size >= MAX_CELLS) throw new Error(`El diagrama tiene más de ${MAX_CELLS} elementos.`);
    byId.set(id, new Cell(id, cell, item));
    if (cell.attrs.get('visible') === '0') hidden.add(id);
  }
  // From the outside in: each one needs the place of what holds it.
  const inside = new Map<string, Cell[]>();
  for (const cell of byId.values()) {
    const siblings = inside.get(cell.parent);
    if (siblings) siblings.push(cell);
    else inside.set(cell.parent, [cell]);
  }
  for (const [id, cells] of inside) for (const cell of cells) byId.get(id)?.children.push(cell);
  const cells: Cell[] = [];
  const seen = new Set<string>();
  const pending = [...byId.values()].filter((c) => !byId.has(c.parent));
  while (pending.length) {
    const cell = pending.pop()!;
    if (seen.has(cell.id) || hidden.has(cell.id)) continue;
    seen.add(cell.id);
    cell.settle(byId.get(cell.parent));
    cells.push(cell);
    for (const child of [...cell.children].reverse()) pending.push(child);
  }
  const order = new Map([...byId.keys()].map((id, i) => [id, i]));
  cells.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  const shown = new Set(cells);
  for (const c of cells) if (c.children.some((k) => !shown.has(k))) c.children.splice(0, c.children.length, ...c.children.filter((k) => shown.has(k)));
  const background = model.attrs.get('background');
  return { name, background: background?.toLowerCase(), cells, byId: new Map(cells.map((c) => [c.id, c])) };
}
