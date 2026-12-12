/**
 * Writes a diagram as Mermaid text, which GitHub, GitLab, Notion and others draw inside a document.
 * Positions are lost (Mermaid places everything by itself); what it has no way to write is told in `warnings`.
 * mermaidImport.ts reads this text back.
 */
import { framesOf } from './arrange';
import { columnIdFromHandle, parentSide } from './ddl';
import { CONTAINER_SHAPES, SHAPE_DEFAULTS } from './diagramKinds';
import { dayOf, progressOf, spansOf } from './gantt';
import { tableSize } from './layout';
import { mindTree } from './mindmap';
import { plainNote } from './noteText';
import {
  isLink,
  isMessage,
  isRelation,
  isTable,
  type AppEdge,
  type AppNode,
  type Cardinality,
  type ClassNode,
  type DataTableNode,
  type DiagramFile,
  type DiagramKind,
  type GanttNode,
  type LifelineNode,
  type LinkEdge,
  type MarkerKind,
  type MessageKind,
  type ShapeKind,
  type ShapeNode,
} from './types';

export type MermaidText = {
  /** The diagram; empty when there are only data tables. */
  code: string;
  /** The data tables, as Markdown tables. */
  tables: string;
  warnings: string[];
};

/** First line of the text, so it opens here as the same kind of diagram. */
export const KIND_MARK = '%% er-designer:';

const isShape = (n: AppNode): n is ShapeNode => n.type === 'shape';
const isNote = (n: AppNode): n is ShapeNode => isShape(n) && n.data.shape === 'note';

/** Characters Mermaid would take as its own, as the codes it understands. */
export function escapeText(text: string): string {
  return (
    text
      .trim()
      .replace(/[#"<>;`\\]/g, (c) => `#${c.charCodeAt(0)};`)
      // "1. Something" and "- something" would be read as a list, which labels do not support.
      .replace(/^(\d+)([.)])(?=\s)/gm, (_, n: string, dot: string) => `${n}#${dot.charCodeAt(0)};`)
      .replace(/^[-*+](?=\s)/gm, (c) => `#${c.charCodeAt(0)};`)
      .replace(/\s*\r?\n\s*/g, '<br/>')
  );
}
const quoted = (text: string) => `"${escapeText(text) || ' '}"`;
/** A text nobody sees, where Mermaid needs one. */
const BLANK = '#8203;';
/** For the places where a text has no quotes and ends with the line. */
const plain = (text: string) => escapeText(text).replace(/:/g, '#58;');

/** Short names for the elements: what the user wrote may have spaces or words Mermaid reserves. */
function namer(prefix: string) {
  const ids = new Map<string, string>();
  return (id: string) => {
    if (!ids.has(id)) ids.set(id, `${prefix}${ids.size + 1}`);
    return ids.get(id)!;
  };
}

export function toMermaid(file: DiagramFile): MermaidText {
  const kind = file.kind ?? 'er';
  const warnings: string[] = [];
  const body = drawings[kind](file, warnings);
  const tables = file.nodes
    .filter((n): n is DataTableNode => n.type === 'dataTable')
    .map(markdownTable)
    .join('\n\n');
  const code = body.length ? `${KIND_MARK} ${kind}\n${body.join('\n')}\n` : '';
  return { code, tables: tables && `${tables}\n`, warnings };
}

/** What goes in a README: the diagram in its block and the data tables after it. */
export const toReadme = ({ code, tables }: MermaidText) => [code && `\`\`\`mermaid\n${code}\`\`\`\n`, tables].filter(Boolean).join('\n');

function markdownTable({ data }: DataTableNode): string {
  const cell = (text: string) => text.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/</g, '&lt;').replace(/\s*\r?\n\s*/g, '<br>').trim();
  const line = (cells: string[]) => `| ${cells.map(cell).join(' | ')} |`;
  return [...(data.title ? [`**${cell(data.title)}**`, ''] : []), line(data.columns), `|${data.columns.map(() => ' --- |').join('')}`, ...data.rows.map(line)].join('\n');
}

type Drawing = (file: DiagramFile, warnings: string[]) => string[];

const drawings: Record<DiagramKind, Drawing> = {
  er: erDiagram,
  flow: flowchart,
  bpmn: flowchart,
  usecase: flowchart,
  activity: flowchart,
  architecture: flowchart,
  c4: flowchart,
  class: classDiagram,
  state: stateDiagram,
  sequence: sequenceDiagram,
  mindmap: mindmap,
  gantt: gantt,
  tables: (file) => (file.nodes.some((n) => isNote(n)) || file.edges.length ? flowchart({ ...file, nodes: file.nodes.filter((n) => n.type !== 'dataTable') }, []) : []),
};

/** LR when the lines go mostly across, TB when they go mostly down. */
function directionOf(file: DiagramFile): 'LR' | 'TB' {
  const center = new Map(
    file.nodes.map((n) => {
      const { width, height } = tableSize(n, file.style.fontSize);
      return [n.id, [n.position.x + width / 2, n.position.y + height / 2]] as const;
    }),
  );
  let across = 0;
  let down = 0;
  for (const e of file.edges) {
    const [a, b] = [center.get(e.source), center.get(e.target)];
    if (!a || !b) continue;
    across += Math.abs(a[0] - b[0]);
    down += Math.abs(a[1] - b[1]);
  }
  return across > down ? 'LR' : 'TB';
}

// ---------------------------------------------------------------------------
// Entity-relationship
// ---------------------------------------------------------------------------

const LEFT: Record<Cardinality, string> = { one: '||', 'zero-one': '|o', many: '}|', 'zero-many': '}o' };
const RIGHT: Record<Cardinality, string> = { one: '||', 'zero-one': 'o|', many: '|{', 'zero-many': 'o{' };

const wordOf = (text: string, fallback: string) => {
  const word = text.trim().replace(/[^\p{L}\p{N}_]+/gu, '_');
  return /^[\p{L}_]/u.test(word) ? word : `${fallback}${word}`;
};
function erDiagram(file: DiagramFile, warnings: string[]): string[] {
  const tables = file.nodes.filter(isTable);
  const out = ['erDiagram'];
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const t of tables) {
    const base = t.data.name.replace(/["\r\n%\\]/g, '').trim() || 'TABLA';
    let name = base;
    for (let i = 2; used.has(name); i++) name = `${base}_${i}`;
    used.add(name);
    names.set(t.id, /^[A-Za-z_]\w*$/.test(name) ? name : `"${name}"`);
  }
  for (const t of tables) {
    out.push(`    ${names.get(t.id)} {`);
    for (const c of t.data.columns) {
      const unique = (t.data.uniques ?? []).some((u) => u.columnIds.length === 1 && u.columnIds[0] === c.id);
      const keys = [c.pk && 'PK', c.fk && 'FK', unique && !c.pk && 'UK'].filter(Boolean).join(', ');
      const comment = [!c.nullable && !c.pk && 'NN', c.comment?.replace(/\s+/g, ' ').replace(/"/g, "'").trim()].filter(Boolean).join(': ');
      out.push(`        ${erType(c.type)} ${wordOf(c.name, 'c')}${keys && ` ${keys}`}${comment && ` "${comment}"`}`);
    }
    out.push('    }');
  }
  const byId = new Map(tables.map((t) => [t.id, t]));
  // The columns of a composite key are a single line.
  const groups = new Map<string, AppEdge[]>();
  for (const e of file.edges.filter(isRelation)) {
    const key = e.data?.fkGroup ? `${e.data.fkGroup}|${e.source}|${e.target}` : e.id;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  for (const edges of groups.values()) {
    const [first] = edges;
    const [source, target] = [byId.get(first.source), byId.get(first.target)];
    if (!source || !target || !isRelation(first)) continue;
    const { sourceCard = 'one', targetCard = 'many', label = '' } = first.data ?? {};
    const columns = edges.flatMap((e) => {
      const a = source.data.columns.find((c) => c.id === columnIdFromHandle(e.sourceHandle));
      const b = target.data.columns.find((c) => c.id === columnIdFromHandle(e.targetHandle));
      if (!a || !b) return [];
      return [parentSide(a, b, sourceCard, targetCard) === 'target' ? a.name : b.name];
    });
    out.push(`    ${names.get(source.id)} ${LEFT[sourceCard]}--${RIGHT[targetCard]} ${names.get(target.id)} : "${(label.trim() || columns.join(', ')).replace(/\s+/g, ' ').replace(/"/g, "'")}"`);
  }
  if (file.nodes.some(isNote)) warnings.push('Los diagramas ER de Mermaid no tienen notas: las tuyas se dejaron fuera.');
  return tables.length ? out : [];
}

/** Types have no spaces or commas there: NUMBER(12,2) is written NUMBER(12_2). */
function erType(type: string): string {
  const word = type.trim().replace(/\s*([()[\]])\s*/g, '$1').replace(/[^\p{L}\p{N}_()[\]]+/gu, '_').replace(/\)(?=[\p{L}\p{N}])/gu, ')_');
  if (!word) return 'sin_tipo';
  return /^[\p{L}_]/u.test(word) ? word : `t_${word}`;
}

// ---------------------------------------------------------------------------
// Flowchart: also use cases, activity, architecture, C4 and processes with lanes
// ---------------------------------------------------------------------------

/** How each shape is drawn. Those that share a drawing are told apart by their class, which also carries their colors. */
const FLOW_SHAPES: Partial<Record<ShapeKind, [open: string, close: string]>> = {
  decision: ['{', '}'],
  gateway: ['{', '}'],
  parallel: ['{', '}'],
  terminator: ['([', '])'],
  usecase: ['([', '])'],
  data: ['[/', '/]'],
  subprocess: ['[[', ']]'],
  queue: ['[[', ']]'],
  database: ['[(', ')]'],
  cache: ['[(', ')]'],
  c4store: ['[(', ')]'],
  document: ['>', ']'],
  connector: ['((', '))'],
  initial: ['((', '))'],
  startEvent: ['((', '))'],
  messageEvent: ['((', '))'],
  timerEvent: ['((', '))'],
  final: ['(((', ')))'],
  endEvent: ['(((', ')))'],
  action: ['(', ')'],
  state: ['(', ')'],
  topic: ['(', ')'],
  mindroot: ['([', '])'],
};

/** Drawn before the text in the shapes Mermaid does not have. */
export const ICONS: Partial<Record<ShapeKind, string>> = { actor: '👤', c4person: '👤', messageEvent: '✉', timerEvent: '⏱' };

const HEX = /^#[0-9a-f]{6}$/i;

const labelOf = (n: ShapeNode) => (n.data.shape === 'note' ? plainNote(n.data) : n.data.shape === 'parallel' && !n.data.label ? '+' : n.data.label);

const pointed = (m: MarkerKind | undefined) => !!m && m !== 'none';

function flowLine(e: LinkEdge): { line: string; backwards: boolean } {
  const { dashed, startMarker, endMarker, width } = e.data ?? {};
  const [start, end] = [pointed(startMarker), pointed(endMarker)];
  const arrow = start || end;
  const backwards = start && !end;
  const line = dashed ? (arrow ? '-.->' : '-.-') : (width ?? 0) >= 3 ? (arrow ? '==>' : '===') : arrow ? '-->' : '---';
  return { line: start && end ? `<${line}` : line, backwards };
}

const linkText = (e: LinkEdge) => [e.data?.startLabel, e.data?.label, e.data?.endLabel].map((t) => t?.trim()).filter(Boolean).join(' · ');

function flowchart(file: DiagramFile, warnings: string[]): string[] {
  const shapes = file.nodes.filter(isShape);
  if (!shapes.length) return [];
  const parents = framesOf(shapes, file.style.fontSize);
  const id = namer('n');
  const out = [`flowchart ${directionOf(file)}`];
  const used = new Set<ShapeKind>();
  const styles: string[] = [];
  const write = (parent: string | undefined, indent: string) => {
    for (const n of shapes.filter((s) => parents.get(s.id) === parent)) {
      const { shape, fill, stroke, textColor, format } = n.data;
      used.add(shape);
      const usual = SHAPE_DEFAULTS[shape];
      if (CONTAINER_SHAPES.has(shape)) {
        out.push(`${indent}subgraph ${id(n.id)}[${quoted(n.data.label)}]`);
        write(n.id, `${indent}    `);
        out.push(`${indent}end`);
      } else {
        const [open, close] = FLOW_SHAPES[shape] ?? ['[', ']'];
        const label = [ICONS[shape], labelOf(n).trim()].filter(Boolean).join(' ');
        out.push(`${indent}${id(n.id)}${open}${quoted(label)}${close}:::${shape}`);
      }
      const own = !format?.noFill && [fill, stroke, textColor].every((c) => HEX.test(c)) && (fill !== usual.fill || stroke !== usual.stroke || textColor !== usual.textColor);
      if (own) styles.push(`    style ${id(n.id)} ${colors({ fill: CONTAINER_SHAPES.has(shape) ? 'none' : fill, stroke, textColor })}`);
    }
  };
  write(undefined, '    ');
  for (const e of file.edges.filter(isLink)) {
    if (!shapes.some((s) => s.id === e.source) || !shapes.some((s) => s.id === e.target)) continue;
    const { line, backwards } = flowLine(e);
    const text = linkText(e);
    const [a, b] = backwards ? [e.target, e.source] : [e.source, e.target];
    out.push(`    ${id(a)} ${line}${text && `|${quoted(text)}|`} ${id(b)}`);
  }
  for (const shape of used) {
    const d = SHAPE_DEFAULTS[shape];
    if (CONTAINER_SHAPES.has(shape)) out.push(`    class ${shapes.filter((s) => s.data.shape === shape).map((s) => id(s.id)).join(',')} ${shape}`);
    out.push(`    classDef ${shape} ${colors(CONTAINER_SHAPES.has(shape) ? { ...d, fill: 'none' } : d)}${d.format?.strokeStyle === 'dashed' ? ',stroke-dasharray:6 4' : ''}`);
  }
  out.push(...styles);
  if (file.edges.some((e) => isLink(e) && [e.data?.startMarker, e.data?.endMarker].some((m) => m === 'triangle' || m === 'diamond' || m === 'diamond-filled'))) {
    warnings.push('Los triángulos y rombos de las líneas salen como flechas.');
  }
  return out;
}

const colors = (c: { fill: string; stroke: string; textColor: string }) => `fill:${c.fill},stroke:${c.stroke},color:${c.fill === 'none' ? 'inherit' : c.textColor}`;

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

const generics = (text: string) => {
  // List<Cuenta> is List~Cuenta~; with more than one level Mermaid gets lost, so those keep only the outer one.
  const open = text.indexOf('<');
  const close = text.lastIndexOf('>');
  if (open < 0 || close < open) return text.replace(/[<>]/g, '');
  return `${text.slice(0, open)}~${text.slice(open + 1, close).replace(/[<>]/g, ' ').trim()}~${text.slice(close + 1)}`;
};

/** Words Mermaid would not take as the name of a class. */
const RESERVED = new Set('class style end note namespace direction click link callback default graph call href cssClass classDef'.split(' '));

const CLASS_START: Record<MarkerKind, string> = { none: '', arrow: '<', 'open-arrow': '<', triangle: '<|', diamond: 'o', 'diamond-filled': '*' };
const CLASS_END: Record<MarkerKind, string> = { none: '', arrow: '>', 'open-arrow': '>', triangle: '|>', diamond: 'o', 'diamond-filled': '*' };

function classDiagram(file: DiagramFile, warnings: string[]): string[] {
  const classes = file.nodes.filter((n): n is ClassNode => n.type === 'umlClass');
  const notes = file.nodes.filter(isNote);
  if (!classes.length && !notes.length) return [];
  const out = ['classDiagram', `    direction ${directionOf(file)}`];
  const names = new Map<string, string>();
  const used = new Set<string>();
  for (const c of classes) {
    const simple = c.data.name.trim();
    let name = /^[\p{L}_][\p{L}\p{N}_]*$/u.test(simple) && !RESERVED.has(simple) ? simple : `clase${names.size + 1}`;
    while (used.has(name)) name = `${name}_${names.size + 1}`;
    used.add(name);
    names.set(c.id, name);
  }
  const lines = (text: string) => text.split('\n').map((l) => l.trim()).filter(Boolean);
  const clean = (text: string) => generics(text.replace(/[{}]/g, '').replace(/^([-+#~])\s+/, '$1'));
  const write = (c: ClassNode, indent: string) => {
    const name = names.get(c.id)!;
    const { data } = c;
    const label = data.name.replace(/["\r\n\]]/g, ' ').trim();
    out.push(`${indent}class ${name}${label && label !== name ? `["${label}"]` : ''} {`);
    if (data.stereotype) out.push(`${indent}    <<${data.stereotype}>>`);
    // With parentheses it would go with the methods.
    for (const a of lines(data.attributes)) out.push(`${indent}    ${clean(a).replace(/\(/g, '[').replace(/\)/g, ']')}`);
    // Mermaid adds the ":" of the returned type.
    if (data.stereotype !== 'enumeration') for (const m of lines(data.methods)) out.push(`${indent}    ${clean(m.includes('(') ? m : m.replace(/^([^:]+)/, '$1()')).replace(/\)\s*:\s*/, ') ')}`);
    out.push(`${indent}}`);
  };
  const inPackage = new Map<string, ClassNode[]>();
  const packages = file.nodes.filter((n): n is ShapeNode => isShape(n) && n.data.shape === 'package');
  for (const c of classes) {
    const own = tableSize(c, file.style.fontSize);
    const [x, y] = [c.position.x + own.width / 2, c.position.y + own.height / 2];
    const around = packages
      .map((p) => ({ p, ...p.position, ...tableSize(p, file.style.fontSize) }))
      .filter((b) => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height)
      .sort((a, b) => a.width * a.height - b.width * b.height)[0];
    if (around) inPackage.set(around.p.id, [...(inPackage.get(around.p.id) ?? []), c]);
    else write(c, '    ');
  }
  packages.forEach((p, i) => {
    const inside = inPackage.get(p.id);
    if (!inside) return;
    const name = p.data.label.trim().replace(/[^\p{L}\p{N}_.]+/gu, '_').replace(/^[^\p{L}]+|\.$/gu, '') || `paquete${i + 1}`;
    out.push(`    namespace ${name} {`);
    inside.forEach((c) => write(c, '        '));
    out.push('    }');
  });
  const tied = new Set<string>();
  for (const e of file.edges.filter(isLink)) {
    const [a, b] = [names.get(e.source), names.get(e.target)];
    const note = notes.find((n) => n.id === e.source || n.id === e.target);
    if (note && (a || b)) {
      tied.add(note.id);
      out.push(`    note for ${a ?? b} "${noteText(note)}"`);
      continue;
    }
    if (!a || !b) continue;
    const { startMarker = 'none', endMarker = 'none', dashed, startLabel, endLabel, label } = e.data ?? {};
    const many = (text: string | undefined) => (text?.trim() ? ` "${text.trim().replace(/"/g, "'")}"` : '');
    out.push(`    ${a}${many(startLabel)} ${CLASS_START[startMarker]}${dashed ? '..' : '--'}${CLASS_END[endMarker]}${many(endLabel)} ${b}${label?.trim() ? ` : ${plain(label)}` : ''}`);
  }
  for (const n of notes) if (!tied.has(n.id)) out.push(`    note "${noteText(n)}"`);
  if (packages.some((p) => !inPackage.has(p.id))) warnings.push('Los paquetes sin clases dentro no se escriben.');
  return out;
}

const noteText = (n: ShapeNode) => plainNote(n.data).replace(/"/g, "'").replace(/\s*\r?\n\s*/g, '<br/>').trim() || ' ';

// ---------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------

function stateDiagram(file: DiagramFile, warnings: string[]): string[] {
  const shapes = file.nodes.filter(isShape);
  const notes = shapes.filter(isNote);
  const states = shapes.filter((n) => n.data.shape !== 'note');
  if (!states.length) return [];
  const parents = framesOf(shapes, file.style.fontSize);
  const id = namer('s');
  const out = ['stateDiagram-v2', `    direction ${directionOf(file)}`];
  const byId = new Map(states.map((n) => [n.id, n]));
  const isEnd = (n: ShapeNode) => n.data.shape === 'initial' || n.data.shape === 'final';
  const edges = file.edges.filter(isLink);
  const transitions = (parent: string | undefined, indent: string) => {
    for (const e of edges) {
      const [a, b] = [byId.get(e.source), byId.get(e.target)];
      if (!a || !b) continue;
      // The start and end points belong to the state they are in; the rest is written outside.
      const point = isEnd(a) ? a : isEnd(b) ? b : undefined;
      if ((point && parents.get(point.id)) !== parent) continue;
      const name = (n: ShapeNode) => (isEnd(n) ? '[*]' : id(n.id));
      out.push(`${indent}${name(a)} --> ${name(b)}${linkText(e) && ` : ${plain(linkText(e))}`}`);
    }
  };
  const write = (parent: string | undefined, indent: string) => {
    for (const n of states.filter((s) => parents.get(s.id) === parent && !isEnd(s))) {
      const { shape, label } = n.data;
      const [first = '', ...rest] = label.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (shape === 'decision' || shape === 'bar') {
        out.push(`${indent}state ${id(n.id)} <<${shape === 'bar' ? 'fork' : 'choice'}>>`);
        if (shape === 'decision' && first) warnings.push(`Mermaid no muestra el texto de las elecciones («${first}»).`);
        continue;
      }
      out.push(`${indent}state ${quoted(first)} as ${id(n.id)}`);
      for (const line of rest) out.push(`${indent}${id(n.id)} : ${plain(line)}`);
      if (shape !== 'composite') continue;
      if (!states.some((s) => parents.get(s.id) === n.id)) continue;
      out.push(`${indent}state ${id(n.id)} {`);
      write(n.id, `${indent}    `);
      transitions(n.id, `${indent}    `);
      out.push(`${indent}}`);
    }
  };
  write(undefined, '    ');
  transitions(undefined, '    ');
  for (const note of notes) {
    const line = edges.find((e) => e.source === note.id || e.target === note.id);
    const state = line && byId.get(line.source === note.id ? line.target : line.source);
    if (!state || isEnd(state)) warnings.push('Las notas que no están unidas a un estado se dejaron fuera.');
    else out.push(`    note right of ${id(state.id)}`, ...plainNote(note.data).split(/\r?\n/).map((l) => `        ${escapeText(l)}`), '    end note');
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sequence
// ---------------------------------------------------------------------------

const MESSAGE_ARROWS: Record<MessageKind, string> = { sync: '->>', async: '-)', reply: '-->>', create: '-->>' };
export const CREATE_MARK = '«create»';

function sequenceDiagram(file: DiagramFile, warnings: string[]): string[] {
  const lines = file.nodes.filter((n): n is LifelineNode => n.type === 'lifeline').sort((a, b) => a.position.x - b.position.x);
  if (!lines.length) return [];
  const id = namer('p');
  const out = ['sequenceDiagram'];
  for (const l of lines) out.push(`    ${l.data.actor ? 'actor' : 'participant'} ${id(l.id)} as ${plain(l.data.name) || BLANK}`);
  const center = (n: AppNode) => n.position.x + tableSize(n, file.style.fontSize).width / 2;
  const steps: { y: number; text: string }[] = file.edges.filter(isMessage).map((e) => {
    const kind = e.data?.kind ?? 'sync';
    const label = e.data?.label.trim() ?? '';
    const text = kind === 'create' && !label.includes(CREATE_MARK) ? `${CREATE_MARK} ${label}` : label;
    return { y: e.data?.y ?? 0, text: `    ${id(e.source)}${MESSAGE_ARROWS[kind]}${id(e.target)}: ${plain(text) || BLANK}` };
  });
  for (const note of file.nodes.filter(isNote)) {
    const size = tableSize(note, file.style.fontSize);
    const under = lines.filter((l) => center(l) > note.position.x && center(l) < note.position.x + size.width);
    const near = [...lines].sort((a, b) => Math.abs(center(a) - center(note)) - Math.abs(center(b) - center(note)))[0];
    const where = under.length ? `over ${[under[0], ...(under.length > 1 ? [under[under.length - 1]] : [])].map((l) => id(l.id)).join(',')}` : `${center(note) < center(near) ? 'left' : 'right'} of ${id(near.id)}`;
    steps.push({ y: note.position.y + size.height / 2, text: `    Note ${where}: ${plain(plainNote(note.data)) || BLANK}` });
  }
  out.push(...steps.sort((a, b) => a.y - b.y).map((s) => s.text));
  if (file.nodes.some((n) => n.type === 'shape' && n.data.shape !== 'note')) warnings.push('Solo se escriben los participantes, los mensajes y las notas.');
  return out;
}

// ---------------------------------------------------------------------------
// Mind map
// ---------------------------------------------------------------------------

function mindmap(file: DiagramFile, warnings: string[]): string[] {
  const { roots, children } = mindTree(file.nodes, file.edges);
  if (!roots.length) return [];
  const byId = new Map(file.nodes.map((n) => [n.id, n]));
  const central = roots.find((r) => (byId.get(r) as ShapeNode).data.shape === 'mindroot') ?? roots[0];
  const id = namer('m');
  const out = ['mindmap'];
  const write = (key: string, depth: number) => {
    const label = quoted((byId.get(key) as ShapeNode).data.label);
    out.push(`${'    '.repeat(depth)}${id(key)}${depth === 1 ? `((${label}))` : `[${label}]`}`);
    for (const child of children.get(key) ?? []) write(child, depth + 1);
  };
  write(central, 1);
  // Mermaid only admits one root.
  for (const root of roots) if (root !== central) write(root, 2);
  if (roots.length > 1) warnings.push('Mermaid solo admite un tema central: los temas sueltos cuelgan de él.');
  if (file.edges.some((e) => isLink(e) && e.data?.dashed)) warnings.push('Las relaciones punteadas entre temas no se escriben.');
  if (file.nodes.some(isNote)) warnings.push('Los mapas mentales de Mermaid no tienen notas: las tuyas se dejaron fuera.');
  return out;
}

// ---------------------------------------------------------------------------
// Gantt
// ---------------------------------------------------------------------------

/** Line with what Mermaid does not keep of a task: its progress and what it waits for. */
export const TASK_MARK = '%% tarea';

function gantt(file: DiagramFile, warnings: string[]): string[] {
  const plans = file.nodes.filter((n): n is GanttNode => n.type === 'gantt');
  const plan = plans[0];
  if (!plan) return [];
  if (plans.length > 1) warnings.push(`Solo se escribió el primer plan («${plan.data.title}»).`);
  if (file.nodes.some(isNote)) warnings.push('Los Gantt de Mermaid no tienen notas: las tuyas se dejaron fuera.');
  const name = (text: string) => text.replace(/[:;#,%\r\n]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Tarea';
  const { tasks } = plan.data;
  const id = namer('t');
  const spans = spansOf(tasks);
  const out = ['gantt', ...(plan.data.title.trim() ? [`    title ${name(plan.data.title)}`] : []), '    dateFormat YYYY-MM-DD', '    axisFormat %d/%m'];
  tasks.forEach((t, i) => {
    if (t.kind === 'phase') {
      out.push(`    section ${name(t.name)}`);
      return;
    }
    const { start, end } = spans.get(t.id)!;
    const progress = progressOf(tasks, i, spans);
    const state = t.kind === 'milestone' ? 'milestone, ' : progress >= 100 ? 'done, ' : progress > 0 ? 'active, ' : '';
    const after = t.after.filter((a) => tasks.some((x) => x.id === a));
    out.push(`    ${name(t.name)} :${state}${id(t.id)}, ${t.start}, ${t.kind === 'milestone' ? 0 : end - (dayOf(t.start) ?? start) + 1}d`);
    if (after.length || (progress > 0 && progress < 100)) out.push(`    ${TASK_MARK} ${id(t.id)}: ${progress}%${after.length ? ` después de ${after.map(id).join(' ')}` : ''}`);
  });
  return out;
}
