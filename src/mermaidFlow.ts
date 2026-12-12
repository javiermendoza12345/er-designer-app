/** Reads Mermaid flowcharts, and what the readers of the other kinds (mermaidImport.ts) share with it. */
import { arrange } from './arrange';
import { CONTAINER_SHAPES, LINK_PRESETS, NESTED_KINDS, SHAPE_DEFAULTS, newShape } from './diagramKinds';
import { tableSize } from './layout';
import { ICONS } from './mermaid';
import { fromMarks, noteData } from './noteText';
import { DEFAULT_STYLE, newId, type AppEdge, type AppNode, type DiagramKind, type LinkData, type MarkerKind, type ShapeKind, type ShapeNode } from './types';

export type Line = { text: string; number: number };
export type Content = { nodes: AppNode[]; edges: AppEdge[]; kind: DiagramKind };
/** Reads a diagram; `warn` reports a line that was not understood. The first line is the header. */
export type Reader = (lines: Line[], warn: (line: Line) => void, kind: DiagramKind | undefined) => Content;

const NAMED: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', nbsp: ' ', apos: "'" };

/** A label as plain text: without quotes, HTML or codes. */
export function textFrom(raw: string): string {
  return raw
    .trim()
    .replace(/^"([^"]*)"$/, '$1')
    .replace(/^`([^`]*)`$/, '$1')
    .replace(/<br\s*\/?>|\\n/gi, '\n')
    .replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/[#&]#?(\d{1,6}|[a-z]{2,8});/gi, (whole, code: string) => {
      if (/^\d/.test(code)) return Number(code) <= 0x10ffff ? String.fromCodePoint(Number(code)) : whole;
      return NAMED[code.toLowerCase()] ?? whole;
    })
    .replace(/​/g, '')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .trim();
}

export const link = (source: string, target: string, data: Partial<LinkData>): AppEdge => ({
  id: newId('e'),
  type: 'link',
  source,
  sourceHandle: 'b',
  target,
  targetHandle: 't',
  data: { label: '', dashed: false, startMarker: 'none', endMarker: 'none', path: 'step', ...data },
});

/** A shape big enough for its text. */
export function shapeFor(shape: ShapeKind, label: string): ShapeNode {
  const node = newShape(shape, { x: 0, y: 0 }, label);
  if (shape === 'note') node.data = { ...node.data, ...noteData(fromMarks(label)) };
  const { width = 160, height = 70 } = node;
  // Frames take the size of their contents, and the small figures have their text outside.
  if (width < 60 || CONTAINER_SHAPES.has(shape) || shape === 'bar') return node;
  const lines = label.split('\n');
  const longest = Math.max(...lines.flatMap((l) => l.split(/\s+/)).map((w) => w.length));
  // A diamond or an ellipse only uses the middle of its box.
  const useful = shape === 'decision' ? 0.55 : shape === 'usecase' || shape === 'data' ? 0.75 : 0.9;
  const wide = Math.min(320, Math.max(width, (longest * 8) / useful, label.length > 60 ? 220 : 0));
  const rows = lines.reduce((sum, l) => sum + Math.max(1, Math.ceil((l.length * 7.4) / (wide * useful))), 0);
  const needed = rows * 19 + 16;
  const tall = Math.max(height, shape === 'decision' ? needed / 0.55 : needed);
  return { ...node, width: Math.round(wide), height: Math.round(tall) };
}

export type Direction = 'TB' | 'LR';
export function directionFrom(text: string): Direction | undefined {
  const found = /\b(TB|TD|BT|LR|RL)\b/.exec(text)?.[1];
  if (!found) return undefined;
  return found === 'LR' || found === 'RL' ? 'LR' : 'TB';
}

const isFrame = (n: AppNode) => n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape);
const isLane = (n: AppNode) => n.type === 'shape' && n.data.shape === 'lane';

/**
 * Gives every element a place: first each one inside its frame, so the usual arrangement knows
 * what belongs where, and then that arrangement. `parents` is the frame of each element.
 */
export function placed(nodes: AppNode[], edges: AppEdge[], parents: Map<string, string>, kind: DiagramKind, direction: Direction): Content {
  const { fontSize } = DEFAULT_STYLE;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pack = (parent: string | undefined, left: number, top: number): { width: number; height: number } => {
    let y = top;
    let width = 0;
    for (const n of nodes.filter((o) => parents.get(o.id) === parent)) {
      let size = tableSize(n, fontSize);
      if (isFrame(n)) {
        const content = pack(n.id, left + 60, y + 60);
        size = { width: Math.max(260, content.width + 120), height: Math.max(130, content.height + 60) };
        byId.set(n.id, { ...n, ...size, position: { x: left, y } } as AppNode);
      } else byId.set(n.id, { ...n, position: { x: left, y } });
      y += size.height + (isLane(n) ? 0 : 60);
      width = Math.max(width, size.width);
    }
    return { width, height: y - top };
  };
  pack(undefined, 0, 0);
  const depth = (id: string) => {
    let d = 0;
    for (let p = parents.get(id); p; p = parents.get(p)) d++;
    return d;
  };
  // Frames first, the outer ones before the inner ones: they are drawn behind.
  const frames = nodes.filter(isFrame).sort((a, b) => depth(a.id) - depth(b.id));
  const ordered = [...frames, ...nodes.filter((n) => !isFrame(n))].map((n) => byId.get(n.id)!);
  // With frames it is arranged as a kind that nests them, even if this one does not.
  const nested = frames.length && !NESTED_KINDS.has(kind) ? 'architecture' : kind;
  const result = arrange(nodes.some(isLane) ? 'lanes' : direction === 'LR' ? 'flow-lr' : 'flow-tb', ordered, edges, { fontSize, kind: nested, spacing: 'normal' });
  return { ...result, kind };
}

/** Lines about looks or accessibility that have no equivalent. */
export const STYLE_LINE = /^(?:classDef|linkStyle|click|accTitle|accDescr|title)\b/;

// ---------------------------------------------------------------------------
// Flowchart
// ---------------------------------------------------------------------------

/** From the longest opening to the shortest, so "((" is not read as "(". */
const OPENINGS: [open: string, closes: string[], shape: ShapeKind][] = [
  ['(((', [')))'], 'connector'],
  ['((', ['))'], 'connector'],
  ['([', ['])'], 'terminator'],
  ['[[', [']]'], 'subprocess'],
  ['[(', [')]'], 'database'],
  ['[/', ['/]', '\\]'], 'data'],
  ['[\\', ['\\]', '/]'], 'data'],
  ['{{', ['}}'], 'process'],
  ['{', ['}'], 'decision'],
  ['>', [']'], 'document'],
  ['(', [')'], 'process'],
  ['[', [']'], 'process'],
];

/** Names of the newer syntax, id@{ shape: doc, label: "..." }, for the shape each one is here. */
const NEW_SHAPES = new Map<string, ShapeKind>(
  Object.entries({
    decision: 'diam decision diamond question',
    terminator: 'stadium terminal pill',
    database: 'cyl cylinder database db lin-cyl disk',
    queue: 'h-cyl das horizontal-cylinder',
    document: 'doc document docs documents st-doc lin-doc tag-doc',
    subprocess: 'fr-rect subprocess subproc framed-rectangle subroutine',
    data: 'lean-r lean-l in-out out-in lean-right lean-left',
    connector: 'circle circ dbl-circ double-circle',
    initial: 'sm-circ start small-circle',
    final: 'fr-circ stop framed-circle',
    bar: 'fork join',
    note: 'text comment brace brace-l brace-r braces notch-rect card',
  }).flatMap(([shape, names]) => names.split(' ').map((name) => [name, shape as ShapeKind] as const)),
);

const isOwnShape = (name: string): name is ShapeKind => Object.hasOwn(SHAPE_DEFAULTS, name);
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const sixDigits = (hex: string) => (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex).toLowerCase();

type Paint = { fill?: string; stroke?: string; textColor?: string };
/** The colors of a style line: fill:#fff,stroke:#333. Only #rgb and #rrggbb are kept. */
function paintFrom(css: string): Paint {
  const paint: Paint = {};
  for (const part of css.replace(/;$/, '').split(',')) {
    const [key, value = ''] = part.split(':').map((t) => t.trim());
    if (!HEX.test(value)) continue;
    if (key === 'fill') paint.fill = sixDigits(value);
    if (key === 'stroke') paint.stroke = sixDigits(value);
    if (key === 'color') paint.textColor = sixDigits(value);
  }
  return paint;
}

const NODE_ID = /[\p{L}\p{N}_](?:[\p{L}\p{N}_]|[.-](?=[\p{L}\p{N}_]))*/uy;
/** A whole line, like -->, ---, -.->, ==> or ~~~, and one with its text in the middle: -- text -->. */
const LINK = /(<|[xo](?=[-=]))?(-{2,}[-xo>]|={2,}[=xo>]|-\.+-[xo>]?|~{3,})/y;
const LINK_OPEN = /(<|[xo](?=[-=]))?(--|==|-\.)/y;
const LINK_CLOSE = /-{2,}[-xo>]|={2,}[=xo>]|\.+-[xo>]?/g;

type Found = { label?: string; shape?: ShapeKind; classes: string[] };
type FoundLink = { source: string; target: string; data: Partial<LinkData> };

/** Reads elements joined with lines: A[Text] --> B & C -- text --> D. */
class Chain {
  private i = 0;
  constructor(
    private readonly text: string,
    private readonly element: (id: string) => Found,
    private readonly links: FoundLink[],
  ) {}

  /** False when something is not understood. */
  read(): boolean {
    let from = this.group();
    if (!from) return false;
    while (this.i < this.text.length) {
      const data = this.line();
      const to = data && this.group();
      if (!to) return false;
      if (data !== 'hidden') for (const source of from) for (const target of to) this.links.push({ source, target, data });
      from = to;
    }
    return true;
  }

  private space(): void {
    while (this.text[this.i] === ' ') this.i++;
  }

  private take(re: RegExp): RegExpExecArray | null {
    re.lastIndex = this.i;
    const m = re.exec(this.text);
    if (m) this.i += m[0].length;
    return m;
  }

  /** Elements joined with "&". */
  private group(): string[] | null {
    const ids: string[] = [];
    for (;;) {
      this.space();
      const id = this.node();
      if (!id) return null;
      ids.push(id);
      this.space();
      if (this.text[this.i] !== '&') return ids;
      this.i++;
    }
  }

  private node(): string | null {
    const id = this.take(NODE_ID)?.[0];
    if (!id) return null;
    const e = this.element(id);
    if (this.text.startsWith('@{', this.i)) {
      if (!this.options(e)) return null;
    } else if (!this.shape(e)) return null;
    while (this.text.startsWith(':::', this.i)) {
      this.i += 3;
      const name = this.take(/[\w-]+/y)?.[0];
      if (name) e.classes.push(name);
    }
    return id;
  }

  private options(e: Found): boolean {
    const end = this.text.indexOf('}', this.i);
    if (end < 0) return false;
    const inner = this.text.slice(this.i + 2, end);
    this.i = end + 1;
    const shape = /\bshape\s*:\s*["']?([\w-]+)/.exec(inner)?.[1];
    if (shape) e.shape = NEW_SHAPES.get(shape) ?? 'process';
    const label = /\blabel\s*:\s*(?:"([^"]*)"|'([^']*)'|([^,]+))/.exec(inner);
    if (label) e.label = textFrom(label[1] ?? label[2] ?? label[3]);
    return true;
  }

  private shape(e: Found): boolean {
    const opening = OPENINGS.find(([open]) => this.text.startsWith(open, this.i));
    if (!opening) return true;
    const [open, closes, shape] = opening;
    const start = this.i + open.length;
    let at = start;
    while (this.text[at] === ' ') at++;
    // Between quotes there can be brackets.
    if (this.text[at] === '"') at = this.text.indexOf('"', at + 1) + 1 || this.text.length;
    const end = closes.map((c) => ({ c, at: this.text.indexOf(c, at) })).filter((f) => f.at >= 0).sort((a, b) => a.at - b.at)[0];
    if (!end) return false;
    e.label = textFrom(this.text.slice(start, end.at));
    e.shape = shape;
    this.i = end.at + end.c.length;
    return true;
  }

  private line(): Partial<LinkData> | 'hidden' | null {
    // Lines may have a name: A e1@--> B.
    this.take(/[\w-]+@(?=[-=<ox])/y);
    let label = '';
    let start: string | undefined;
    let body: string;
    const whole = this.take(LINK);
    if (whole) {
      [, start, body] = whole;
    } else {
      const opened = this.take(LINK_OPEN);
      if (!opened) return null;
      this.space();
      LINK_CLOSE.lastIndex = this.text[this.i] === '"' ? this.text.indexOf('"', this.i + 1) + 1 : this.i;
      const close = LINK_CLOSE.exec(this.text);
      if (!close) return null;
      label = textFrom(this.text.slice(this.i, close.index));
      start = opened[1];
      body = opened[2] + close[0];
      this.i = close.index + close[0].length;
    }
    this.space();
    if (this.text[this.i] === '|') {
      const inside = this.text[this.i + 1] === '"' ? this.text.indexOf('"', this.i + 2) : this.i + 1;
      const end = inside < 0 ? -1 : this.text.indexOf('|', inside);
      if (end < 0) return null;
      label = textFrom(this.text.slice(this.i + 1, end));
      this.i = end + 1;
    }
    if (body.startsWith('~')) return 'hidden';
    return {
      label,
      dashed: body.includes('.'),
      startMarker: start ? 'arrow' : 'none',
      endMarker: /[>xo]$/.test(body) ? 'arrow' : 'none',
      ...(body.includes('=') ? { width: 3 } : {}),
    };
  }
}

/** Splits by ";" outside quotes and brackets. The codes of special characters (#quot;) also end in ";". */
function splitStatements(text: string): string[] {
  const parts: string[] = [];
  let quoted = false;
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    else if (quoted) continue;
    else if ('[({'.includes(c)) depth++;
    else if ('])}'.includes(c)) depth = Math.max(0, depth - 1);
    else if (c === ';' && !depth && !/[#&]\w+$/.test(text.slice(start, i))) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

export function readFlow(lines: Line[], warn: (line: Line) => void, marked: DiagramKind | undefined): Content {
  const found = new Map<string, Found>();
  const parents = new Map<string, string>();
  const frames = new Set<string>();
  const stack: string[] = [];
  const links: FoundLink[] = [];
  const classes = new Map<string, Paint>();
  const styles = new Map<string, Paint>();

  const hangsFrom = (id: string, above: string) => {
    for (let p: string | undefined = id; p; p = parents.get(p)) if (p === above) return true;
    return false;
  };
  const element = (id: string) => {
    const e = found.get(id) ?? { classes: [] };
    found.set(id, e);
    // An element belongs to the first frame that names it.
    const frame = stack[stack.length - 1];
    if (frame && !parents.has(id) && !hangsFrom(frame, id)) parents.set(id, frame);
    return e;
  };
  const read = (text: string): boolean => {
    const frame = /^subgraph\b(.*)$/.exec(text)?.[1].trim();
    if (frame !== undefined) {
      const named = /^([\p{L}\p{N}_.-]+)\s*\[(.*)\]$/u.exec(frame);
      const id = named ? named[1] : textFrom(frame) || `marco ${frames.size + 1}`;
      element(id).label = named ? textFrom(named[2]) : id;
      frames.add(id);
      stack.push(id);
    } else if (/^end$/i.test(text)) stack.pop();
    else if (/^classDef\s/.test(text)) {
      const [, names, ...css] = text.split(/\s+/);
      for (const name of names.split(',')) classes.set(name, paintFrom(css.join(' ')));
    } else if (/^class\s/.test(text)) {
      const words = text.split(/\s+/).slice(1);
      const name = words.pop()!;
      for (const id of words.join('').split(',')) found.get(id)?.classes.push(name);
    } else if (/^style\s/.test(text)) {
      const [, id, ...css] = text.split(/\s+/);
      styles.set(id, paintFrom(css.join(' ')));
    } else if (!/^direction\s/.test(text) && !STYLE_LINE.test(text)) return new Chain(text, element, links).read();
    return true;
  };

  const header = lines[0].text.trim();
  const first = header.indexOf(';');
  const all = first < 0 ? lines.slice(1) : [{ ...lines[0], text: header.slice(first + 1) }, ...lines.slice(1)];
  for (const line of all) for (const text of splitStatements(line.text)) if (!read(text)) warn(line);

  const kind = marked ?? 'flow';
  const ids = new Map([...found.keys()].map((id) => [id, newId('s')]));
  const nodes = [...found].map(([id, e]): ShapeNode => {
    // The class this editor writes says the exact shape.
    const own = e.classes.filter(isOwnShape).find((c) => CONTAINER_SHAPES.has(c) === frames.has(id));
    const shape = own ?? (frames.has(id) ? 'zone' : (e.shape ?? 'process'));
    let label = e.label ?? id;
    const icon = ICONS[shape];
    if (own && icon && label.startsWith(icon)) label = label.slice(icon.length).trim();
    if (own === 'parallel' && label === '+') label = '';
    const node = shapeFor(shape, label);
    const paint: Paint = {};
    for (const c of ['default', ...e.classes]) if (!isOwnShape(c)) Object.assign(paint, classes.get(c));
    return { ...node, id: ids.get(id)!, data: { ...node.data, ...paint, ...styles.get(id) } };
  });
  const notes = new Set(nodes.filter((n) => n.data.shape === 'note').map((n) => n.id));
  // The kind's usual arrow: open in UML diagrams, filled in the others.
  const tip = (m: MarkerKind = 'none'): MarkerKind => (m === 'arrow' && (kind === 'activity' || kind === 'usecase') ? 'open-arrow' : m);
  const edges = links.map(({ source, target, data }) => {
    const [a, b] = [ids.get(source)!, ids.get(target)!];
    const path = notes.has(a) || notes.has(b) ? 'straight' : LINK_PRESETS[kind][0].data.path;
    return link(a, b, { ...data, path, startMarker: tip(data.startMarker), endMarker: tip(data.endMarker) });
  });
  const owners = new Map([...parents].map(([id, parent]) => [ids.get(id)!, ids.get(parent)!]));
  return placed(nodes, edges, owners, kind, directionFrom(header.slice(0, first < 0 ? undefined : first)) ?? 'TB');
}
