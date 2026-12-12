/**
 * Reads .drawio files (draw.io / diagrams.net): one diagram per page. Positions, sizes, colors and lines are kept;
 * every figure becomes the closest one here, and its tables, classes and participants become real ones.
 * drawio.ts writes them; drawioCells.ts knows the file format.
 */
import { guessFlagColumn, newDataTable } from './dataTable';
import { C4_SHAPES, CONTAINER_SHAPES, LIFELINE_WIDTH, newClass, newLifeline, newShape } from './diagramKinds';
import { isDark, pagesOf, type Cell, type Page } from './drawioCells';
import { parseDiagramFile } from './io';
import { orientEdges, orientLinks, tableSize } from './layout';
import { joinTables } from './mermaidImport';
import {
  DEFAULT_STYLE,
  newColumn,
  newId,
  newTable,
  type AppEdge,
  type AppNode,
  type Cardinality,
  type ClassNode,
  type Column,
  type DataTableNode,
  type DiagramFile,
  type DiagramKind,
  type Format,
  type LifelineNode,
  type LinkData,
  type MarkerKind,
  type ShapeKind,
  type ShapeNode,
  type TableNode,
} from './types';

export type DrawioResult = { files: DiagramFile[]; warnings: string[] };

export const isDrawio = (text: string) => /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*|<!DOCTYPE[^>]*>\s*)*<(?:mxfile|mxGraphModel|svg)\b/.test(text.replace(/^﻿/, ''));

export async function parseDrawio(text: string, name = 'diagrama'): Promise<DrawioResult> {
  const pages = await pagesOf(text);
  const warnings: string[] = [];
  const files: DiagramFile[] = [];
  for (const page of pages) {
    const reader = new PageReader(page);
    const content = reader.read();
    const own = page.name && !/^(?:page|p[áa]gina|seite)[ -]?\d+$/i.test(page.name) ? page.name : '';
    const title = own || (pages.length > 1 ? `${name} ${page.name || files.length + 1}` : name);
    if (!content.nodes.length) {
      if (pages.length > 1) warnings.push(`La página «${page.name || title}» no tiene elementos.`);
      continue;
    }
    const prefix = pages.length > 1 ? `«${title}»: ` : '';
    warnings.push(...reader.warnings().map((w) => prefix + w));
    // Through the same check as any other file: nothing out of place reaches the canvas.
    files.push(parseDiagramFile(JSON.stringify({ app: 'er-designer', version: 1, name: title, ...content })));
  }
  if (!files.length) throw new Error('El archivo de draw.io no tiene elementos.');
  return { files, warnings };
}

type Box = { x: number; y: number; width: number; height: number };
type Place = { node: AppNode; column?: Column };

const HEX = /^#[0-9a-f]{6}$/i;
const within = (a: Box, b: Box) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;
const area = (b: Box) => b.width * b.height;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** draw.io's figures (what "shape=" says, or the first word of the style) and the one for each here. */
const FIGURES: [RegExp, ShapeKind][] = [
  [/^(?:rhombus|mxgraph\.flowchart\.decision)$/, 'decision'],
  [/^(?:parallelogram|trapezoid|mxgraph\.flowchart\.(?:data|manual_input))$/, 'data'],
  [/^(?:document|mxgraph\.flowchart\.(?:document2?|multi-document))$/, 'document'],
  [/^(?:process|mxgraph\.flowchart\.predefined_process)$/, 'subprocess'],
  [/^(?:cylinder[23]?|mxgraph\.flowchart\.(?:database|direct_data|stored_data))$/, 'database'],
  [/^(?:mxgraph\.flowchart\.(?:terminator|start_[12]))$/, 'terminator'],
  [/^mxgraph\.flowchart\.on-page_reference$/, 'connector'],
  [/^(?:datastore|dataStorage)$/, 'cache'],
  [/^(?:umlActor|actor|mxgraph\.basic\.(?:person|smiley))$/, 'actor'],
  [/^mxgraph\.c4\.person2?$/, 'c4person'],
  [/^(?:note2?|postit|mxgraph\.(?:basic\.note|sketch.*))$/i, 'note'],
  [/^folder$/, 'package'],
  [/^umlFrame$/, 'boundary'],
  [/^(?:cube|isoCube2?)$/, 'server'],
  [/^(?:module|component)$/, 'service'],
  [/^internalStorage$/, 'webapp'],
  [/^ext$/, 'external'],
  [/^endState$/, 'final'],
  [/^startState$/, 'initial'],
  [/^line$/, 'bar'],
  [/^mxgraph\.bpmn\.task2?$/, 'action'],
];
const C4_TYPE = /\[[^\]]*(person|system|sistema|contenedor|container|componente?nt?)[^\]]*\]/i;
/** Where their text goes is part of the figure. */
const OWN_ALIGN = new Set<ShapeKind>(['note', 'package', 'state', 'actor', 'initial', 'final', 'bar', 'startEvent', 'messageEvent', 'timerEvent', 'endEvent', 'gateway', 'parallel', ...C4_SHAPES, ...CONTAINER_SHAPES]);
const OWN_BOLD = new Set<ShapeKind>(['package', 'mindroot', ...CONTAINER_SHAPES]);

const ER_ENDS: Record<string, Cardinality> = { ERone: 'one', ERmandOne: 'one', ERzeroToOne: 'zero-one', ERmany: 'many', ERoneToMany: 'many', ERzeroToMany: 'zero-many' };
const CARD_TEXT: Record<Cardinality, string> = { one: '1', 'zero-one': '0..1', many: '1..*', 'zero-many': '0..*' };

const KEYS = /^\s*((?:(?:PK|FK|UK|U|AK)\d*[\s,;/]*)+)(?=\s|$)/i;
const TYPE_WORD = /^(?:(?:big|small|tiny|medium)?int(?:eger)?\d?|(?:n?var)?char2?|n?text|string|str|number|numeric|decimal|float|double|real|money|bool(?:ean)?|bit|date(?:time2?)?|time(?:stamp)?(?:tz)?|uuid|guid|uniqueidentifier|[bc]?lob|blob|bytea|raw|json[b]?|xml|serial|long|enum)(?:\(.*\))?$/i;

/** Reads a field as people write it: "PK id : INT", "name VARCHAR(20) NOT NULL", "int id". */
function readField(text: string, keyText = ''): { column: Column; unique: boolean } {
  const inside = keyText ? '' : (KEYS.exec(text)?.[1] ?? '');
  const keys = (keyText || inside).toUpperCase();
  let rest = text.slice(inside && KEYS.exec(text) ? KEYS.exec(text)![0].length : 0).replace(/\s+/g, ' ').trim();
  const required = /\s(?:NOT NULL|NN)$/i.test(rest);
  rest = rest.replace(/\s(?:NOT NULL|NN|NULL)$/i, '').trim();
  let [name, type] = [rest, ''];
  const colon = rest.indexOf(':');
  if (colon > 0) [name, type] = [rest.slice(0, colon).trim(), rest.slice(colon + 1).trim()];
  else {
    const [first, ...others] = rest.split(' ');
    const after = others.join(' ');
    if (after && TYPE_WORD.test(first) && !TYPE_WORD.test(others[0])) [name, type] = [after, first];
    else if (after && (TYPE_WORD.test(others[0]) || others[0].includes('('))) [name, type] = [first, after];
  }
  const pk = keys.includes('PK');
  return { column: { ...newColumn(name, type), pk, fk: keys.includes('FK'), nullable: !pk && !required }, unique: /\b(?:UK|U|AK)\d*\b/.test(keys) };
}

const isKey = (text: string) => !text.trim() || KEYS.exec(`${text} `)?.[0].trim() === text.trim();
const isMember = (line: string) => /^[+\-#~]\s*\S/.test(line) || /^\w+\([^)]*\)/.test(line);

class PageReader {
  private readonly nodes: AppNode[] = [];
  private readonly edges: AppEdge[] = [];
  private readonly places = new Map<string, Place>();
  private readonly used = new Set<string>();
  private readonly vertices: Cell[];
  private readonly connected = new Set<string>();
  private readonly votes = new Map<DiagramKind, number>();
  private readonly style = { ...DEFAULT_STYLE, relationNotation: 'crow' as const };
  private loose = 0;
  private icons = 0;

  constructor(private readonly page: Page) {
    this.vertices = page.cells.filter((c) => c.vertex && !c.isLabel);
    for (const e of page.cells) if (e.edge) for (const end of [e.source, e.target]) if (end) this.connected.add(end);
  }

  warnings(): string[] {
    return [
      ...(this.loose ? [`${plural(this.loose, 'línea suelta', 'líneas sueltas')} no se ${this.loose === 1 ? 'trajo' : 'trajeron'}: aquí cada línea une dos elementos.`] : []),
      ...(this.icons ? [`${plural(this.icons, 'ícono o imagen quedó como caja', 'íconos o imágenes quedaron como cajas')} con su nombre.`] : []),
    ];
  }

  private vote(kind: DiagramKind, points = 1): void {
    this.votes.set(kind, (this.votes.get(kind) ?? 0) + points);
  }

  read(): { kind: DiagramKind; nodes: AppNode[]; edges: AppEdge[]; style: typeof DEFAULT_STYLE } {
    this.commonLook();
    // First the ones that may take as theirs a text beside them.
    const first = this.vertices.filter((c) => c.figure === 'umlLifeline' || c.figure === 'table');
    for (const c of [...first, ...this.vertices]) if (!this.used.has(c.id)) this.readVertex(c);
    for (const c of this.page.cells) if (c.edge) this.readEdge(c);
    const { fontSize } = this.style;
    // Frames are drawn behind what they hold: the big ones first.
    const size = new Map(this.nodes.map((n) => [n.id, area({ x: 0, y: 0, ...tableSize(n, fontSize) })]));
    const isFrame = (n: AppNode) => n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape);
    const frames = this.nodes.filter(isFrame).sort((a, b) => size.get(b.id)! - size.get(a.id)!);
    const nodes = [...frames, ...this.nodes.filter((n) => !isFrame(n))];
    return { kind: this.kind(), nodes, edges: orientEdges(nodes, this.edges, fontSize), style: this.style };
  }

  /** The letter and the line color used the most become those of the diagram. */
  private commonLook(): void {
    const most = (values: (string | undefined)[]) => {
      const count = new Map<string, number>();
      for (const v of values) if (v) count.set(v, (count.get(v) ?? 0) + 1);
      return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    };
    const cells = this.page.cells.filter((c) => c.value);
    this.style.fontSize = Math.min(40, Math.max(8, Number(most(cells.map((c) => c.style.get('fontSize') ?? '12')) ?? 12)));
    this.style.fontFamily = most(cells.map((c) => c.style.get('fontFamily') ?? 'Arial')) ?? DEFAULT_STYLE.fontFamily;
    this.style.edgeColor = most(this.page.cells.filter((c) => c.edge).map((c) => c.color('strokeColor') ?? '#000000')) ?? DEFAULT_STYLE.edgeColor;
    if (this.page.background && HEX.test(this.page.background)) this.style.background = this.page.background;
  }

  private letter(c: Cell): { fontFamily: string; fontSize?: number } {
    const size = Number(c.style.get('fontSize') ?? 12);
    const family = c.style.get('fontFamily') ?? 'Arial';
    return { fontFamily: family === this.style.fontFamily ? '' : family, ...(size === this.style.fontSize ? {} : { fontSize: size }) };
  }

  private add(node: AppNode, cells: Cell[]): void {
    const group = cells[0].group;
    if (group) node.data = { ...node.data, format: { ...node.data.format, group } } as AppNode['data'];
    this.nodes.push(node);
    for (const c of cells) {
      this.used.add(c.id);
      if (!this.places.has(c.id)) this.places.set(c.id, { node });
    }
  }

  // ---------- Elements ----------

  private readVertex(c: Cell): void {
    if (c.figure === 'group' || c.isGroup) return;
    if (c.figure === 'umlLifeline') return this.readLifeline(c);
    if (c.figure === 'table') return this.readGrid(c);
    if (c.figure === 'swimlane' && c.style.get('childLayout') === 'stackLayout' && c.style.get('horizontal') !== '0' && !c.children.some((k) => k.figure === 'swimlane')) return this.readList(c);
    if (/<table\b/i.test(c.html) && c.html) return this.readHtmlTable(c);
    if (/<hr\b/i.test(c.html)) return this.readHtmlClass(c);
    this.readShape(c);
  }

  private readLifeline(c: Cell): void {
    const actor = /actor/i.test(c.style.get('participant') ?? '');
    const center = c.x + c.width / 2;
    const width = Math.max(c.width, LIFELINE_WIDTH);
    let label = c.text;
    const cells = [c, ...c.descendants()];
    if (!label) {
      // The name under a stick figure is a text of its own.
      const name = this.vertices.find((v) => !this.used.has(v.id) && v.text && v.figure === 'text' && Math.abs(v.x + v.width / 2 - center) < 12 && v.y >= c.y && v.y < c.y + 110);
      if (name) {
        label = name.text;
        cells.push(name);
      }
    }
    const node: LifelineNode = newLifeline({ x: Math.round(center - width / 2), y: c.y }, actor, label);
    node.width = width;
    node.height = Math.max(120, c.height);
    node.data = { ...node.data, ...this.colors(c), ...this.letter(c) };
    this.vote('sequence', 5);
    this.add(node, cells);
  }

  /** Fill, border and text colors; draw.io's usual are white and black. */
  private colors(c: Cell): { fill: string; stroke: string; textColor: string } {
    return { fill: c.color('fillColor') ?? '#ffffff', stroke: c.color('strokeColor') ?? '#000000', textColor: c.color('fontColor') ?? '#000000' };
  }

  private header(c: Cell): { headerColor?: string; headerTextColor?: string } {
    const fill = c.color('fillColor');
    if (!fill) return {};
    return { headerColor: fill, headerTextColor: c.color('fontColor') ?? (isDark(fill) ? '#ffffff' : '#000000') };
  }

  /** A title with rows under it: an ER table or a class. */
  private readList(c: Cell): void {
    const rows = c.children.filter((k) => k.vertex);
    const texts = rows.map((r) => r.text);
    const lines = texts.flatMap((t) => t.split('\n'));
    const separated = rows.some((r) => r.figure === 'line');
    const isClass = separated || /«.*»|<<.*>>/.test(c.text) || texts.some((t) => t.includes('\n')) || lines.some(isMember) || (rows.length > 0 && !lines.some((l) => l.trim()));
    if (!isClass) return this.addTable(c, rows.map((r) => {
        // Older tables have the keys in a cell inside the row.
        const inner = r.children.filter((k) => k.vertex).map((k) => k.text);
        return { cell: r, ...(inner.length && isKey(inner[0]) ? readField(r.text || inner.slice(1).join(' '), inner[0].trim() || ' ') : readField(r.text)) };
      }), rows.flatMap((r) => [r, ...r.descendants()]));
    const sections: string[][] = [[]];
    for (const r of rows) {
      // What is written in separate cells without a line between them goes one section each.
      if (r.figure === 'line' || (!separated && sections[sections.length - 1].length && r.text.includes('\n'))) sections.push([]);
      if (r.figure !== 'line') sections[sections.length - 1].push(...r.text.split('\n'));
    }
    this.addClass(c, c.text, sections, rows);
  }

  private addClass(c: Cell, title: string, sections: string[][], rows: Cell[]): void {
    const heads = title.split('\n').map((l) => l.trim()).filter(Boolean);
    const said = heads.map((l) => /^(?:«|<<)\s*(.*?)\s*(?:»|>>)$/.exec(l)?.[1].toLowerCase()).find(Boolean) ?? '';
    const italic = (Number(c.style.get('fontStyle') ?? 0) & 2) > 0;
    const stereotype = said.startsWith('interf') ? 'interface' : said.startsWith('enum') ? 'enumeration' : said.startsWith('abst') || italic ? 'abstract' : '';
    const node: ClassNode = newClass({ x: c.x, y: c.y }, stereotype, heads.filter((l) => !/^(?:«|<<).*(?:»|>>)$/.test(l)).join(' '));
    const attributes: string[] = [];
    const methods: string[] = [];
    sections.forEach((section, i) => {
      for (const line of section) if (line.trim()) (stereotype !== 'enumeration' && (i > 0 || /^[^:]*\w\s*\(/.test(line)) ? methods : attributes).push(line.trim());
    });
    const format: Format = c.width > 180 ? { minWidth: Math.round(c.width) } : {};
    node.data = { ...node.data, attributes: attributes.join('\n'), methods: methods.join('\n'), ...this.header(c), ...this.letter(c), format };
    this.vote('class', 3);
    this.add(node, [c, ...rows]);
  }

  private addTable(c: Cell, fields: { cell?: Cell; column: Column; unique: boolean }[], cells: Cell[], title = c.text): void {
    const node: TableNode = newTable({ x: c.x, y: c.y }, title.replace(/\s*\n\s*/g, ' ') || 'TABLA');
    const columns = fields.filter((f) => f.column.name);
    for (const { cell, column } of columns) {
      const color = cell?.color('fontColor');
      // The colors this editor gives to what is added or removed.
      if (color === '#16a34a') column.status = 'new';
      if (color === '#dc2626') column.status = 'remove';
    }
    const uniques = columns.filter((f) => f.unique).map((f) => ({ id: newId('u'), name: '', columnIds: [f.column.id] }));
    node.data = {
      ...node.data,
      columns: columns.map((f) => f.column),
      ...this.header(c),
      ...this.letter(c),
      ...(uniques.length ? { uniques } : {}),
      ...(c.style.get('dashed') === '1' ? { external: true } : {}),
      ...(c.collapsed ? { collapsed: true } : {}),
    };
    this.vote('er', columns.some((f) => f.column.pk || f.column.fk || f.column.type) ? 4 : 1);
    this.add(node, [c, ...cells]);
    for (const { cell, column } of columns) if (cell) for (const part of [cell, ...cell.descendants()]) this.places.set(part.id, { node, column });
  }

  /** draw.io's own tables: entities with their keys in the first column, or any other table. */
  private readGrid(c: Cell): void {
    const rows = c.children.filter((r) => r.vertex);
    const grid = rows.map((r) => r.children.filter((k) => k.vertex).sort((a, b) => a.x - b.x));
    const texts = grid.map((r) => r.map((k) => k.text));
    const all = rows.flatMap((r) => [r, ...r.descendants()]);
    const isEntity = !!c.text && texts.length > 0 && texts.every((r) => r.length >= 2 && isKey(r[0])) && texts.some((r) => r[0].trim());
    if (isEntity) {
      const fields = texts.map((r, i) => ({ cell: rows[i], ...readField(r.slice(1).join(' '), r[0].trim() || ' ') }));
      return this.addTable(c, fields, all);
    }
    const above = c.text ? undefined : this.vertices.find((v) => !this.used.has(v.id) && v.figure === 'text' && v.text && Math.abs(v.x - c.x) < 2 && Math.abs(v.width - c.width) < 2 && Math.abs(v.y + v.height - c.y) < 3);
    this.addDataTable(c, texts, c.text || above?.text || '', above ? [...all, above] : all, above?.y ?? c.y, rows[0], grid[0]?.[0]);
  }

  private addDataTable(c: Cell, texts: string[][], title: string, cells: Cell[], y: number, head?: Cell, headCell?: Cell): void {
    const [columns = [''], ...rows] = texts;
    const fill = head?.color('fillColor');
    const flagColumn = guessFlagColumn(columns, rows);
    const node: DataTableNode = newDataTable({ x: c.x, y }, { title, columns, rows, flagColumn, ...this.letter(c) });
    if (flagColumn === undefined) delete node.data.flagColumn;
    if (fill) node.data = { ...node.data, headerColor: fill, headerTextColor: headCell?.color('fontColor') ?? (isDark(fill) ? '#ffffff' : '#000000') };
    this.vote('tables', 2);
    this.add(node, [c, ...cells]);
  }

  /** Labels that are a whole HTML table. */
  private readHtmlTable(c: Cell): void {
    const at = c.html.search(/<table\b/i);
    const title = c.plain(c.html.slice(0, at));
    const texts = c.html
      .slice(at)
      .split(/<tr\b[^>]*>/i)
      .slice(1)
      .map((row) => row.split(/<t[dh]\b[^>]*>/i).slice(1).map((cell) => c.plain(cell.replace(/<\/t[dh]>[\s\S]*$/i, ''))));
    const isEntity = !!title && texts.some((r) => KEYS.test(`${r[0] ?? ''} `)) && texts.every((r) => r.length >= 2);
    if (isEntity) this.addTable(c, texts.map((r) => readField(r.slice(1).join(' '), r[0].trim() || ' ')), [], title);
    else this.addDataTable(c, texts, title, [], c.y);
  }

  /** Classes written in one label, with lines between their sections. */
  private readHtmlClass(c: Cell): void {
    const [title, ...sections] = c.html.split(/<hr\b[^>]*>/i).map((part) => c.plain(part));
    this.addClass(c, title, sections.map((s) => s.split('\n')), []);
  }

  // ---------- Figures ----------

  private holds(c: Cell): boolean {
    if (c.children.some((k) => k.vertex && !k.isLabel && k.figure !== 'text')) return true;
    return this.vertices.some((v) => v !== c && area(v) * 1.5 < area(c) && v.parent === c.parent && v.figure !== 'text' && within(v, c));
  }

  private shapeOf(c: Cell): ShapeKind {
    const { figure, style } = c;
    const small = c.width <= 62 && Math.abs(c.width - c.height) <= 12;
    const text = c.text;
    if (c.c4Type || (C4_TYPE.test(text.split('\n')[1] ?? '') && !this.holds(c))) return this.c4Shape(c, text);
    if (/^mxgraph\.bpmn\./.test(figure) && !/task/.test(figure)) return this.bpmnShape(c);
    if (figure === 'ellipse' || figure === 'doubleEllipse') {
      if (small && !text && isDark(c.color('fillColor') ?? '#ffffff')) return 'initial';
      return small ? 'connector' : 'usecase';
    }
    if (figure === 'swimlane') return this.swimlane(c);
    const known = FIGURES.find(([name]) => name.test(figure))?.[1];
    if (known === 'database' && (style.get('direction') === 'south' || style.get('direction') === 'north' || Number(style.get('rotation') ?? 0) % 180)) return 'queue';
    if (known === 'server' && (this.connected.has(c.id) || !this.holds(c))) return 'service';
    if (known === 'boundary' && this.connected.has(c.id)) return 'composite';
    if (known) return known;
    if (figure !== 'text' && this.holds(c)) return this.connected.has(c.id) ? 'composite' : 'zone';
    if (style.get('rounded') === '1') {
      const arc = Number(style.get('arcSize') ?? 15);
      if (style.get('verticalAlign') === 'top' && text.includes('\n')) return 'state';
      if (style.get('absoluteArcSize') === '1') return 'action';
      return arc >= 40 ? 'terminator' : 'action';
    }
    // Filled without text and very thin: the bar of an activity diagram.
    if (!text && Math.min(c.width, c.height) <= 20 && Math.max(c.width, c.height) >= 60 && isDark(c.color('fillColor') ?? '#ffffff')) return 'bar';
    return 'process';
  }

  private swimlane(c: Cell): ShapeKind {
    const { style } = c;
    if (style.get('horizontal') === '0' && !c.children.some((k) => k.figure === 'swimlane')) return 'lane';
    return style.get('rounded') === '1' || this.connected.has(c.id) ? 'composite' : 'boundary';
  }

  private c4Shape(c: Cell, text: string): ShapeKind {
    const type = (c.c4Type ?? C4_TYPE.exec(text)?.[0] ?? '').toLowerCase();
    if (/boundary|l[íi]mite/.test(type)) return 'zone';
    if (/person/.test(c.figure) || /person/.test(type)) return 'c4person';
    if (/cylinder|datastore/.test(c.figure)) return 'c4store';
    if (/component/.test(type)) return 'c4component';
    if (/contenedor|container/.test(type)) return 'c4container';
    const fill = c.color('fillColor');
    // External systems are gray.
    const [r, g, b] = fill ? [1, 3, 5].map((i) => parseInt(fill.slice(i, i + 2), 16)) : [0, 0, 255];
    return /extern/.test(type) || Math.max(r, g, b) - Math.min(r, g, b) < 40 ? 'c4external' : 'c4system';
  }

  private bpmnShape(c: Cell): ShapeKind {
    const get = (key: string) => c.style.get(key) ?? '';
    const symbol = `${get('symbol')} ${get('gwType')}`;
    if (/gateway/.test(c.figure) || get('background') === 'gateway' || /Gw/.test(symbol)) return /parallel/i.test(symbol) ? 'parallel' : 'gateway';
    if (get('outline') === 'end' || /terminate/.test(symbol)) return 'endEvent';
    if (/message/.test(symbol)) return 'messageEvent';
    if (/timer/.test(symbol)) return 'timerEvent';
    if (/data/.test(c.figure)) return 'document';
    return 'startEvent';
  }

  private format(c: Cell, shape: ShapeKind): Format {
    const get = (key: string) => c.style.get(key);
    const font = Number(get('fontStyle') ?? 0);
    const isText = c.figure === 'text';
    const [align, valign] = [get('align') ?? (isText ? 'left' : 'center'), get('verticalAlign') ?? (isText ? 'top' : 'middle')];
    const outside = !!get('verticalLabelPosition') && get('verticalLabelPosition') !== 'middle';
    const dashed = get('dashed') === '1' && (/^1\b/.test(get('dashPattern') ?? '') ? 'dotted' : 'dashed');
    const width = Number(get('strokeWidth') ?? 1);
    const turned = shape === 'queue' ? 0 : Number(get('rotation') ?? 0);
    return {
      ...(isText || get('fillColor') === 'none' ? { noFill: true } : {}),
      ...((isText && !c.color('strokeColor')) || get('strokeColor') === 'none' ? { noStroke: true } : {}),
      ...(c.color('gradientColor') ? { gradient: c.color('gradientColor') } : {}),
      ...(width > 1 ? { strokeWidth: width } : {}),
      ...(dashed ? { strokeStyle: dashed } : {}),
      ...(get('shadow') === '1' ? { shadow: true } : {}),
      ...(get('opacity') ? { opacity: Number(get('opacity')) } : {}),
      ...(font & 1 && !OWN_BOLD.has(shape) ? { bold: true } : {}),
      ...(font & 2 ? { italic: true } : {}),
      ...(font & 4 ? { underline: true } : {}),
      ...(turned ? { rotation: turned } : {}),
      ...(get('flipH') === '1' ? { flipH: true } : {}),
      ...(get('flipV') === '1' ? { flipV: true } : {}),
      ...(OWN_ALIGN.has(shape) || outside ? {} : { ...(align === 'center' ? {} : { align: align as Format['align'] }), ...(valign === 'middle' ? {} : { valign: valign as Format['valign'] }) }),
    };
  }

  private readShape(c: Cell): void {
    const isStencil = c.figure === 'image' || /^(?:label|mxgraph\.(?!bpmn|c4|flowchart|basic))/.test(c.figure);
    // The frames of a cloud or a network are stencils too.
    const isPicture = isStencil && !this.holds(c);
    const label = c.text || (isPicture ? c.iconName : '');
    const pool = c.figure === 'swimlane' && c.children.some((k) => k.figure === 'swimlane');
    if (c.figure === 'text' && !label) return;
    // A pool without a name only frames its lanes.
    if (pool && !label) return;
    const shape = pool ? 'zone' : isPicture ? 'service' : this.shapeOf(c);
    if (isPicture) this.icons++;
    let box: Box = { x: c.x, y: c.y, width: c.width, height: c.height };
    const around = (width: number, height = box.height) => ({ x: box.x - (width - box.width) / 2, y: box.y, width, height });
    const longest = Math.max(0, ...label.split('\n').map((l) => l.length));
    if (pool) box = { ...box, y: box.y - 30, height: box.height + 30 };
    // The name of these goes under the figure, and here it is part of the element.
    else if (shape === 'actor' && label) box = around(Math.max(box.width, Math.min(180, longest * 7 + 8)), box.height + Number(c.style.get('fontSize') ?? 12) * 1.8);
    else if (isPicture) box = around(Math.max(box.width, Math.min(180, longest * 7 + 40)), Math.max(box.height, 48));
    const node: ShapeNode = newShape(shape, { x: Math.round(box.x), y: Math.round(box.y) }, label);
    node.width = Math.max(8, Math.round(box.width));
    node.height = Math.max(shape === 'bar' ? 4 : 16, Math.round(box.height));
    const format = isPicture ? {} : this.format(c, shape);
    if (shape === 'zone' && !format.strokeStyle && !format.noStroke) format.strokeStyle = 'solid';
    const colors = this.colors(c);
    // Pictures bring their colors inside: the box keeps the usual ones.
    const look = isPicture ? {} : { ...colors, ...(shape === 'bar' && !c.color('fillColor') ? { fill: colors.stroke } : {}) };
    node.data = { ...node.data, ...look, ...this.letter(c), format };
    this.voteShape(c, shape);
    this.add(node, [c]);
  }

  private voteShape(c: Cell, shape: ShapeKind): void {
    if (C4_SHAPES.has(shape)) this.vote('c4', 4);
    else if (/^mxgraph\.bpmn/.test(c.figure)) this.vote('bpmn', 4);
    else if (shape === 'lane') this.vote('bpmn', 2);
    else if (shape === 'usecase') this.vote('usecase', 2);
    else if (shape === 'actor') this.vote('usecase');
    else if (shape === 'initial' || shape === 'final' || shape === 'bar') this.vote('activity', 2);
    else if (shape === 'state' || (shape === 'composite' && c.figure === 'swimlane' && c.style.get('rounded') === '1')) this.vote('state', 8);
    else if (shape === 'package') this.vote('class');
    else if (['service', 'webapp', 'queue', 'cache', 'external', 'server', 'zone', 'composite'].includes(shape)) this.vote('architecture', 2);
    else if (['decision', 'data', 'document', 'subprocess', 'terminator', 'connector'].includes(shape)) this.vote('flow', 2);
  }

  private kind(): DiagramKind {
    const best = [...this.votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'flow';
    const topics = this.nodes.filter((n) => n.type === 'shape');
    const isTree = topics.length > 2 && this.edges.length === topics.length - 1 && this.edges.every((e) => e.type === 'link' && e.data?.path === 'curve' && e.data.endMarker === 'none');
    if (!isTree || topics.length !== this.nodes.length) return best;
    const targets = new Set(this.edges.map((e) => e.target));
    for (const n of topics) n.data = { ...n.data, shape: targets.has(n.id) ? 'topic' : 'mindroot' };
    return 'mindmap';
  }

  // ---------- Lines ----------

  /** The element at the end of a line: what it is tied to, what holds that, or what its point touches. */
  private placeOf(c: Cell, end: 'source' | 'target'): Place | undefined {
    for (let at = this.page.byId.get(c[end] ?? ''); at; at = this.page.byId.get(at.parent)) {
      const place = this.places.get(at.id);
      if (place) return place;
    }
    const point = c.ends[end];
    if (!point) return undefined;
    let best: Place | undefined;
    let nearest = 20;
    for (const node of this.nodes) {
      if (node.type === 'shape' && CONTAINER_SHAPES.has(node.data.shape)) continue;
      const { width, height } = tableSize(node, this.style.fontSize);
      const { x, y } = node.position;
      const away =
        node.type === 'lifeline'
          ? Math.abs(point.x - x - width / 2) + (point.y < y || point.y > y + height + 20 ? 100 : 0)
          : Math.hypot(Math.max(x - point.x, 0, point.x - x - width), Math.max(y - point.y, 0, point.y - y - height));
      if (away < nearest) {
        nearest = away;
        best = { node };
      }
    }
    return best;
  }

  private marker(c: Cell, end: 'start' | 'end'): { kind: MarkerKind; card?: Cardinality } {
    const arrow = c.style.get(`${end}Arrow`) ?? (end === 'end' ? 'classic' : 'none');
    const filled = c.style.get(`${end}Fill`) !== '0';
    if (Object.hasOwn(ER_ENDS, arrow)) return { kind: 'none', card: ER_ENDS[arrow] };
    if (arrow === 'none' || !arrow) return { kind: 'none' };
    if (/^diamond/.test(arrow)) return { kind: filled ? 'diamond-filled' : 'diamond' };
    if (/^open/.test(arrow)) return { kind: 'open-arrow' };
    if (/^block/.test(arrow) && !filled) return { kind: 'triangle' };
    return { kind: 'arrow' };
  }

  private readEdge(c: Cell): void {
    const source = this.placeOf(c, 'source');
    const target = this.placeOf(c, 'target');
    if (!source || !target || (source.node === target.node && !c.source)) {
      // Nothing at one of its ends (or a decoration inside a single element).
      if (!source || !target || source.node.type !== 'lifeline') {
        this.loose++;
        return;
      }
    }
    const labels = c.children.filter((k) => k.isLabel && k.text);
    const near = (from: number, to: number) => labels.filter((k) => k.at >= from && k.at < to).map((k) => k.text).join(' ');
    const [startLabel, middle, endLabel] = [near(-2, -0.5), near(-0.5, 0.5), near(0.5, 2)];
    const label = [c.text, middle].filter(Boolean).join('\n');
    const color = c.color('strokeColor') ?? '#000000';
    const strokeWidth = Number(c.style.get('strokeWidth') ?? 1);
    const look = { ...(color === this.style.edgeColor ? {} : { color }), ...(strokeWidth > 1 ? { width: strokeWidth } : {}) };
    const dashed = c.style.get('dashed') === '1';
    const [start, end] = [this.marker(c, 'start'), this.marker(c, 'end')];

    if (source.node.type === 'lifeline' && target.node.type === 'lifeline') {
      const kind = dashed ? 'reply' : end.kind === 'open-arrow' ? 'async' : 'sync';
      this.edges.push({ id: newId('e'), type: 'message', source: source.node.id, sourceHandle: 'h', target: target.node.id, targetHandle: 'h', data: { label, kind, y: this.messageHeight(c, source.node), ...look } });
      return;
    }
    if (source.node.type === 'table' && target.node.type === 'table') {
      this.relate(source as Place & { node: TableNode }, target as Place & { node: TableNode }, start, end, label, look);
      return;
    }
    const text = (said: string, card: Cardinality | undefined) => said || (card ? CARD_TEXT[card] : '');
    const [first, last] = [text(startLabel, start.card), text(endLabel, end.card)];
    const data: LinkData = {
      label,
      dashed,
      startMarker: start.kind,
      endMarker: end.kind,
      path: c.style.get('curved') === '1' ? 'curve' : c.style.has('edgeStyle') && c.style.get('edgeStyle') !== 'none' ? 'step' : 'straight',
      ...look,
      ...(first ? { startLabel: first } : {}),
      ...(last ? { endLabel: last } : {}),
      ...(c.at && Math.abs(c.at) < 0.95 ? { textAt: Math.round((c.at + 1) * 50) / 100 } : {}),
    };
    const edge: AppEdge = { id: newId('e'), type: 'link', source: source.node.id, sourceHandle: 'r', target: target.node.id, targetHandle: 'l', data };
    const [facing] = orientLinks(this.nodes, [edge], this.style.fontSize);
    this.edges.push({
      ...edge,
      sourceHandle: this.sideOf(c, 'exit', source, target.node) ?? facing.sourceHandle,
      targetHandle: this.sideOf(c, 'entry', target, source.node) ?? facing.targetHandle,
    });
  }

  /** The side of the element the line is tied to, when the file says it. */
  private sideOf(c: Cell, prefix: 'exit' | 'entry', { node, column }: Place, other: AppNode): string | undefined {
    if (node.type === 'table') {
      const at = column ?? node.data.columns[0];
      return at && `${at.id}-${other.position.x > node.position.x ? 'r' : 'l'}`;
    }
    if (node.type === 'lifeline') return 'h';
    const [x, y] = [c.style.get(`${prefix}X`), c.style.get(`${prefix}Y`)].map((v) => (v === undefined ? NaN : Number(v)));
    if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
    const away = { l: x, r: 1 - x, t: y, b: 1 - y };
    const side = (['r', 't', 'b'] as const).reduce<keyof typeof away>((a, b) => (away[b] < away[a] ? b : a), 'l');
    // draw.io turns the connection points of the queue with it.
    return node.type === 'shape' && node.data.shape === 'queue' ? { l: 't', t: 'r', r: 'b', b: 'l' }[side] : side;
  }

  private messageHeight(c: Cell, from: LifelineNode): number {
    const tied = this.page.byId.get(c.source ?? '');
    const exit = c.style.get('exitY');
    const y =
      tied && exit !== undefined
        ? tied.y + Number(exit) * tied.height + Number(c.style.get('exitDy') ?? 0)
        : (c.ends.points[0]?.y ?? c.ends.source?.y ?? c.ends.target?.y);
    if (y !== undefined && Number.isFinite(y)) return Math.round(y);
    // Without a height they go one under another.
    const last = this.edges.reduce((max, e) => (e.type === 'message' ? Math.max(max, e.data?.y ?? 0) : max), from.position.y + 60);
    return last + 40;
  }

  private relate(source: Place & { node: TableNode }, target: Place & { node: TableNode }, start: { kind: MarkerKind; card?: Cardinality }, end: { kind: MarkerKind; card?: Cardinality }, label: string, look: { color?: string; width?: number }): void {
    // Without crow's feet, the arrow points to the referenced table.
    const pointsBack = start.kind !== 'none' && end.kind === 'none';
    const isChild = (p: Place) => !!p.column?.fk && !p.column.pk;
    const childIsTarget = pointsBack || (isChild(target) && !isChild(source));
    const sourceCard = start.card ?? (end.card || childIsTarget ? 'one' : 'zero-many');
    const targetCard = end.card ?? (start.card || !childIsTarget ? 'one' : 'zero-many');
    if (!source.column && !target.column) {
      for (const edge of joinTables({ source: source.node, target: target.node, sourceCard, targetCard, label }, new Set(this.edges.flatMap((e) => (e.type === 'relation' ? [e.sourceHandle, e.targetHandle].map((h) => h?.replace(/-[lr]$/, '') ?? '') : [])))))
        this.edges.push({ ...edge, data: { ...edge.data, ...look } } as AppEdge);
      return;
    }
    const match = (p: Place & { node: TableNode }, other: Column) => {
      const { columns } = p.node.data;
      if (!columns.length) columns.push({ ...newColumn('ID', other.type), pk: true, nullable: false });
      return columns.find((col) => col.name.toUpperCase() === other.name.toUpperCase()) ?? columns.find((col) => (other.pk ? col.fk : col.pk)) ?? columns[0];
    };
    const a = source.column ?? match(source, target.column!);
    const b = target.column ?? match(target, source.column!);
    if (a === b) return;
    // The many side holds the foreign key.
    const child = /many/.test(sourceCard) && !/many/.test(targetCard) ? a : /many/.test(targetCard) && !/many/.test(sourceCard) ? b : isChild(source) || b.pk ? a : b;
    if (!a.fk && !b.fk) child.fk = true;
    this.edges.push({ id: newId('e'), type: 'relation', source: source.node.id, sourceHandle: `${a.id}-r`, target: target.node.id, targetHandle: `${b.id}-l`, data: { sourceCard, targetCard, label, ...look } });
  }
}
