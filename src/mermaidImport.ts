/**
 * Reads Mermaid text (alone or inside the ```mermaid blocks of a Markdown file) and turns each diagram into one of
 * this editor: ER, flowchart, classes, states, sequence, mind map and Gantt. Mermaid has no positions, so
 * everything is arranged afterwards. Flowcharts are read in mermaidFlow.ts.
 */
import { arrange } from './arrange';
import { KIND_INFO, LIFELINE_WIDTH, lifelineHeaderHeight, newClass, newLifeline, newShape } from './diagramKinds';
import { cleanLinks, dayOf, newGantt, newTask, textOf, today } from './gantt';
import { layoutTables, orientEdges } from './layout';
import { CREATE_MARK, KIND_MARK, TASK_MARK } from './mermaid';
import { STYLE_LINE, directionFrom, link, placed, readFlow, shapeFor, textFrom, type Content, type Direction, type Line, type Reader } from './mermaidFlow';
import { BRANCHES } from './mindmap';
import {
  DEFAULT_STYLE,
  newColumn,
  newId,
  newTable,
  type AppEdge,
  type AppNode,
  type Cardinality,
  type ClassNode,
  type ClassStereotype,
  type Column,
  type DiagramFile,
  type DiagramKind,
  type GanttTask,
  type LifelineNode,
  type MarkerKind,
  type MessageKind,
  type ShapeKind,
  type ShapeNode,
  type TableNode,
} from './types';

export type MermaidResult = { files: DiagramFile[]; warnings: string[] };

const HEADERS: [RegExp, Reader][] = [
  [/^erDiagram\b/, readEr],
  [/^(?:flowchart|graph)\b/, readFlow],
  [/^classDiagram(?:-v2)?\b/, readClasses],
  [/^stateDiagram(?:-v2)?\b/, readStates],
  [/^sequenceDiagram\b/, readSequence],
  [/^mindmap\b/, readMindmap],
  [/^gantt\b/, readGantt],
];
const OTHERS = /^(pie|journey|gitGraph|quadrantChart|requirementDiagram|timeline|C4\w+|sankey|xychart|block|packet|architecture|kanban|radar|treemap|zenuml)(?:-beta)?\b/;

/** Whether a text looks like Mermaid, alone or in a Markdown block. */
export const isMermaid = (text: string) => blocksOf(text).some((b) => b.fenced || hasHeader(b.text));

function blocksOf(text: string): { text: string; offset: number; fenced: boolean }[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  const blocks: { text: string; offset: number; fenced: boolean }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const fence = /^\s*(`{3,}|~{3,})\s*mermaid\b/.exec(lines[i])?.[1];
    if (!fence) continue;
    let end = i + 1;
    while (end < lines.length && !lines[end].trim().startsWith(fence)) end++;
    blocks.push({ text: lines.slice(i + 1, end).join('\n'), offset: i + 1, fenced: true });
    i = end;
  }
  return blocks.length ? blocks : [{ text: lines.join('\n'), offset: 0, fenced: false }];
}

const isComment = (l: Line) => l.text.trim().startsWith('%%');

/** The lines with content, without the header with options (--- ... ---) or comments. */
function linesOf(text: string): { lines: Line[]; title?: string; kind?: DiagramKind } {
  const all = text.split('\n').map((t, i) => ({ text: t.replace(/\t/g, '    ').trimEnd(), number: i + 1 }));
  let start = all.findIndex((l) => l.text.trim());
  let title: string | undefined;
  if (all[start]?.text.trim() === '---') {
    const end = all.findIndex((l, i) => i > start && l.text.trim() === '---');
    if (end > 0) {
      title = all.slice(start, end).map((l) => /^\s*title:\s*(.*)$/.exec(l.text)?.[1].trim().replace(/^(["'])(.*)\1$/, '$2')).find(Boolean);
      start = end + 1;
    }
  }
  const mark = all.map((l) => l.text.trim()).find((l) => l.startsWith(KIND_MARK))?.slice(KIND_MARK.length).trim();
  const kind = mark && Object.hasOwn(KIND_INFO, mark) ? (mark as DiagramKind) : undefined;
  // This editor's own comments about a task are for whoever reads the plan.
  const lines = all.slice(Math.max(0, start)).filter((l) => l.text.trim() && (!isComment(l) || l.text.trim().startsWith(TASK_MARK)));
  return { lines, title, kind };
}

function hasHeader(text: string): boolean {
  const line = linesOf(text).lines.find((l) => !isComment(l))?.text.trim() ?? '';
  // Alone in its line or followed by what its syntax allows: "graph" may also start a sentence.
  return (HEADERS.some(([header]) => header.test(line)) || OTHERS.test(line)) && line.split(/\s+/).length <= 3;
}

export function parseMermaid(text: string, name = 'mermaid'): MermaidResult {
  const files: DiagramFile[] = [];
  const warnings: string[] = [];
  const unknown: number[] = [];
  const blocks = blocksOf(text);
  const many = blocks.length > 1;
  blocks.forEach((block, i) => {
    const { lines, title, kind } = linesOf(block.text);
    const at = lines.findIndex((l) => !isComment(l));
    const header = lines[at]?.text.trim() ?? '';
    const read = HEADERS.find(([h]) => h.test(header))?.[1];
    const which = many ? ` del bloque ${i + 1}` : '';
    if (!read) {
      const other = OTHERS.exec(header)?.[1];
      warnings.push(other ? `Los diagramas «${other}» de Mermaid no tienen equivalente aquí.` : `No se reconoció el tipo de diagrama${which}: la primera línea debe decir flowchart, erDiagram, sequenceDiagram…`);
      return;
    }
    const content = read(lines.slice(at), (line) => unknown.push(line.number + block.offset), kind);
    if (!content.nodes.length) {
      warnings.push(`El diagrama${which} no tiene elementos.`);
      return;
    }
    files.push({ app: 'er-designer', version: 1, name: title || (many ? `${name} ${i + 1}` : name), style: { ...DEFAULT_STYLE }, ...content });
  });
  if (unknown.length) {
    const list = `${unknown.slice(0, 12).join(', ')}${unknown.length > 12 ? '…' : ''}`;
    warnings.push(unknown.length === 1 ? `No se entendió la línea ${list}; se dejó fuera.` : `No se entendieron las líneas ${list}; se dejaron fuera.`);
  }
  return { files, warnings };
}

// ---------------------------------------------------------------------------
// Entity-relationship
// ---------------------------------------------------------------------------

const CARDS: Record<string, Cardinality> = { '||': 'one', '|o': 'zero-one', 'o|': 'zero-one', '}|': 'many', '|{': 'many', '}o': 'zero-many', 'o{': 'zero-many' };
const ENTITY = String.raw`("[^"]+"|[\p{L}\p{N}_][\p{L}\p{N}_.-]*)(?:\s*\[\s*("[^"]+"|[^\]]+)\s*\])?`;
const ER_LINE = new RegExp(String.raw`^${ENTITY}\s*(\|\||\|o|\}\||\}o)(?:--|\.\.|-\.|\.-)(\|\||o\||\|\{|o\{)\s*${ENTITY}\s*(?::\s*(.*))?$`, 'u');
const ER_OPEN = new RegExp(String.raw`^${ENTITY}(?::::[\w-]+)?\s*(\{)?\s*(\})?$`, 'u');

/** NUMBER(12_2) is NUMBER(12,2), and TIMESTAMP_WITH_TIME_ZONE has spaces. */
const erType = (word: string) =>
  word === 'sin_tipo'
    ? ''
    : word
        .replace(/(\d)_(\d+\))/g, '$1,$2')
        .replace(/_(?=(?:WITH|WITHOUT|LOCAL|TIME|ZONE|PRECISION|VARYING|UNSIGNED|CHAR|BYTE)(?![A-Z0-9]))/gi, ' ');

function readColumn(text: string): { column: Column; unique: boolean } | null {
  const m = /^(\S+)\s+\*?([^\s",]+)\s*((?:(?:PK|FK|UK)\b[\s,]*)*)(?:"([^"]*)")?$/.exec(text);
  if (!m) return null;
  const [, type, name, keys, said = ''] = m;
  // "NN" in front of the comment is ours: the column is required.
  const [, required, comment] = /^(?:(NN)(?::\s*|$))?([\s\S]*)$/.exec(said.trim())!;
  const pk = keys.includes('PK');
  const column: Column = { ...newColumn(name, erType(type)), pk, fk: keys.includes('FK'), nullable: !pk && !required };
  if (comment) column.comment = textFrom(comment);
  return { column, unique: keys.includes('UK') };
}

type Relation = { source: TableNode; target: TableNode; sourceCard: Cardinality; targetCard: Cardinality; label: string };

function readEr(lines: Line[], warn: (line: Line) => void): Content {
  const tables = new Map<string, TableNode>();
  const entity = (raw: string, alias?: string) => {
    const key = textFrom(raw);
    let table = tables.get(key);
    if (!table) {
      table = newTable({ x: 0, y: 0 }, key);
      table.data.columns = [];
      tables.set(key, table);
    }
    if (alias) table.data.name = textFrom(alias);
    return table;
  };
  const relations: Relation[] = [];
  let open: TableNode | null = null;
  for (const line of lines.slice(1)) {
    const text = line.text.trim();
    if (open) {
      const read = text === '}' ? null : readColumn(text);
      if (text === '}') open = null;
      else if (!read) warn(line);
      else {
        open.data.columns.push(read.column);
        if (read.unique) open.data.uniques = [...(open.data.uniques ?? []), { id: newId('u'), name: '', columnIds: [read.column.id] }];
      }
      continue;
    }
    const r = ER_LINE.exec(text);
    if (r) {
      relations.push({ source: entity(r[1], r[2]), target: entity(r[5], r[6]), sourceCard: CARDS[r[3]], targetCard: CARDS[r[4]], label: textFrom(r[7] ?? '') });
      continue;
    }
    if (/^(?:direction|style|class|classDef|title|accTitle|accDescr)\b/.test(text)) continue;
    const e = ER_OPEN.exec(text);
    if (!e) {
      warn(line);
      continue;
    }
    const table = entity(e[1], e[2]);
    if (e[3] && !e[4]) open = table;
  }
  const taken = new Set<string>();
  const edges = relations.flatMap((r) => joinTables(r, taken));
  const nodes = layoutTables([...tables.values()], edges, DEFAULT_STYLE.fontSize);
  return { nodes, edges: orientEdges(nodes, edges, DEFAULT_STYLE.fontSize), kind: 'er' };
}

const isOne = (c: Cardinality) => c === 'one' || c === 'zero-one';
const same = (a: string, b: string) => a.toUpperCase() === b.toUpperCase();

/** Lines join columns here: the key of one table with the column that points to it in the other, which is looked for or added. */
export function joinTables({ source, target, sourceCard, targetCard, label }: Relation, taken: Set<string>): AppEdge[] {
  const hasFk = (t: TableNode) => t.data.columns.some((c) => c.fk);
  const childIsSource = isOne(targetCard) && (!isOne(sourceCard) || (!hasFk(target) && hasFk(source)));
  const [child, parent] = childIsSource ? [source, target] : [target, source];
  if (!parent.data.columns.length) parent.data.columns.push({ ...newColumn('ID', 'NUMBER(10)'), pk: true, nullable: false });
  const keys = parent.data.columns.filter((c) => c.pk);
  // This editor writes the columns of the foreign key as the text of the line.
  const named = label.split(/\s*,\s*/).map((n) => child.data.columns.find((c) => same(c.name, n)));
  const explicit = label && named.every((c) => c) ? (named as Column[]) : null;
  const parentColumns = explicit && explicit.length === keys.length ? keys : [keys[0] ?? parent.data.columns[0]];
  const childColumns = explicit ? explicit.slice(0, parentColumns.length) : [foreignColumn(child, parent, parentColumns[0], taken) ?? addForeign(child, parent, parentColumns[0], sourceCard === 'zero-one' || targetCard === 'zero-one')];
  const fkGroup = childColumns.length > 1 ? newId('g') : undefined;
  return childColumns.map((column, i) => {
    column.fk = true;
    taken.add(column.id);
    const [a, b] = childIsSource ? [column, parentColumns[i]] : [parentColumns[i], column];
    return {
      id: newId('e'),
      type: 'relation',
      source: source.id,
      sourceHandle: `${a.id}-r`,
      target: target.id,
      targetHandle: `${b.id}-l`,
      data: { sourceCard, targetCard, label: explicit ? '' : label, ...(fkGroup ? { fkGroup } : {}) },
    };
  });
}

/** The column of `child` that most likely points to `parent`. */
function foreignColumn(child: TableNode, parent: TableNode, key: Column, taken: Set<string>): Column | undefined {
  const free = child.data.columns.filter((c) => !taken.has(c.id) && c !== key);
  const fks = free.filter((c) => c.fk);
  const singular = parent.data.name.replace(/e?s$/i, '').toUpperCase();
  const mentions = (c: Column) => c.name.toUpperCase().includes(singular);
  return (
    fks.find((c) => same(c.name, key.name)) ??
    fks.find(mentions) ??
    free.find((c) => !c.pk && mentions(c) && /id/i.test(c.name)) ??
    fks[0] ??
    // A name as plain as ID says nothing about the other table.
    (key.name.length > 3 ? free.find((c) => same(c.name, key.name)) : undefined)
  );
}

function addForeign(child: TableNode, parent: TableNode, key: Column, nullable: boolean): Column {
  const base = key.name.length > 3 && child !== parent ? key.name : `${parent.data.name}_${key.name}`;
  let name = base;
  for (let i = 2; child.data.columns.some((c) => same(c.name, name)); i++) name = `${base}_${i}`;
  const column: Column = { ...newColumn(name, key.type), nullable };
  child.data.columns.push(column);
  return column;
}

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

const CLASS_NAME = '(`[^`]+`|[\\p{L}\\p{N}_.]+(?:~[^~]*~)?)';
const CLASS_LINE = new RegExp(String.raw`^${CLASS_NAME}\s*(?:"([^"]*)")?\s*(<\||<|\*|o|\(\))?(--|\.\.)(\|>|>|\*|o(?=[\s"])|\(\))?\s*(?:"([^"]*)")?\s*${CLASS_NAME}\s*(?::\s*(.*))?$`, 'u');
const CLASS_OPEN = new RegExp(String.raw`^class\s+${CLASS_NAME}\s*(?:\[\s*"?([^\]"]*)"?\s*\])?\s*(?::::\s*[\w-]+)?\s*(?:<<([^>]+)>>)?\s*(\{)?\s*(\})?$`, 'u');
const CLASS_MEMBER = new RegExp(String.raw`^${CLASS_NAME}\s*:\s*(.+)$`, 'u');
const CLASS_ALONE = new RegExp(`^${CLASS_NAME}$`, 'u');
const CLASS_ENDS: Record<string, MarkerKind> = { '<|': 'triangle', '|>': 'triangle', '<': 'open-arrow', '>': 'open-arrow', '*': 'diamond-filled', o: 'diamond', '()': 'none' };
const angled = (text: string) => text.replace(/~([^~]*)~/g, '<$1>');

/** <<interface>>, <<abstract>> and <<enumeration>>; others have no place here. */
function setStereotype(c: ClassNode, text: string): void {
  const kind = text.trim().toLowerCase();
  const known = (['interface', 'abstract', 'enumeration'] as ClassStereotype[]).find((k) => kind.startsWith(k.slice(0, 4)));
  if (known) c.data = { ...c.data, stereotype: known, headerColor: newClass({ x: 0, y: 0 }, known).data.headerColor };
}

function addMember(c: ClassNode, raw: string): void {
  const text = raw.trim();
  const stereotype = /^<<(.+)>>$/.exec(text)?.[1];
  if (stereotype) {
    setStereotype(c, stereotype);
    return;
  }
  if (!text) return;
  // A final * or $ means abstract or static.
  let line = angled(textFrom(text)).replace(/[*$]$/, '').replace(/^([-+#~])\s*/, '$1 ');
  const close = line.lastIndexOf(')');
  const isMethod = line.includes('(') && close > 0;
  if (isMethod) {
    const returned = line.slice(close + 1).replace(/^[*$]/, '').replace(/^\s*:?\s*/, '');
    line = `${line.slice(0, close + 1)}${returned && `: ${returned}`}`;
  }
  const key = isMethod ? 'methods' : 'attributes';
  c.data[key] += `${c.data[key] && '\n'}${line}`;
}

function readClasses(lines: Line[], warn: (line: Line) => void): Content {
  const classes = new Map<string, ClassNode>();
  const nodes: AppNode[] = [];
  const edges: AppEdge[] = [];
  const owners = new Map<string, string>();
  const packages = new Set<string>();
  let space: string | undefined;
  let open: ClassNode | null = null;
  let direction: Direction = 'TB';
  const classOf = (raw: string) => {
    const name = raw.replace(/`/g, '');
    const key = name.replace(/~.*$/, '');
    let c = classes.get(key);
    if (!c) {
      c = newClass({ x: 0, y: 0 }, '', angled(name));
      c.data = { ...c.data, attributes: '', methods: '' };
      classes.set(key, c);
      nodes.push(c);
      if (space) owners.set(c.id, space);
    } else if (name.includes('~')) c.data.name = angled(name);
    return c;
  };
  /** Reads a line; false when it is not understood. */
  const read = (text: string): boolean => {
    if (text === '}') {
      space = undefined;
      return true;
    }
    const pack = /^namespace\s+([^\s{[]+)\s*(?:\[\s*"?([^\]"]*)"?\s*\])?\s*\{$/.exec(text);
    if (pack) {
      const node = newShape('package', { x: 0, y: 0 }, pack[2] || pack[1].replace(/_/g, ' '));
      packages.add(node.id);
      nodes.push(node);
      space = node.id;
      return true;
    }
    if (/^direction\b/.test(text)) {
      direction = directionFrom(text) ?? direction;
      return true;
    }
    const note = /^note\s+(?:for\s+(\S+)\s+)?"([^"]*)"$/.exec(text);
    if (note) {
      const node = shapeFor('note', textFrom(note[2]));
      nodes.push(node);
      if (note[1]) edges.push(link(node.id, classOf(note[1]).id, { dashed: true, path: 'straight' }));
      return true;
    }
    if (STYLE_LINE.test(text) || /^(?:style|callback|link|cssClass)\s/.test(text)) return true;
    const relation = CLASS_LINE.exec(text);
    if (relation) {
      const [, a, startLabel, start = '', body, end = '', endLabel, b, label = ''] = relation;
      edges.push(
        link(classOf(a).id, classOf(b).id, {
          dashed: body === '..',
          startMarker: CLASS_ENDS[start] ?? 'none',
          endMarker: CLASS_ENDS[end] ?? 'none',
          label: textFrom(label),
          ...(startLabel ? { startLabel: textFrom(startLabel) } : {}),
          ...(endLabel ? { endLabel: textFrom(endLabel) } : {}),
        }),
      );
      return true;
    }
    const declared = CLASS_OPEN.exec(text);
    if (declared) {
      const c = classOf(declared[1]);
      if (declared[2]) c.data.name = textFrom(declared[2]);
      if (declared[3]) setStereotype(c, declared[3]);
      if (declared[4] && !declared[5]) open = c;
      return true;
    }
    const tagged = /^<<([^>]+)>>\s*(\S+)$/.exec(text);
    if (tagged) {
      setStereotype(classOf(tagged[2]), tagged[1]);
      return true;
    }
    const outside = CLASS_MEMBER.exec(text);
    if (outside) addMember(classOf(outside[1]), outside[2]);
    else if (CLASS_ALONE.test(text)) classOf(text);
    else return false;
    return true;
  };
  for (const line of lines.slice(1)) {
    const text = line.text.trim();
    if (open) {
      const ends = text.endsWith('}');
      addMember(open, ends ? text.slice(0, -1) : text);
      if (ends) open = null;
    } else if (!read(text)) warn(line);
  }
  // Packages are not frames for the usual arrangement: here they are, for a moment.
  const as = (n: AppNode, shape: ShapeKind) => (packages.has(n.id) ? ({ ...n, data: { ...n.data, shape } } as AppNode) : n);
  const result = placed(nodes.map((n) => as(n, 'zone')), edges, owners, 'class', direction);
  return { ...result, nodes: result.nodes.map((n) => as(n, 'package')) };
}

// ---------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------

function readStates(lines: Line[], warn: (line: Line) => void): Content {
  const states = new Map<string, { texts: string[]; shape?: ShapeKind }>();
  const parents = new Map<string, string>();
  const stack: string[] = [];
  const links: [source: string, target: string, label: string][] = [];
  const notes: { state: string; text: string }[] = [];
  let direction: Direction = 'TB';
  let note: { state: string; text: string } | null = null;
  const state = (id: string) => {
    let s = states.get(id);
    if (!s) {
      s = { texts: [] };
      states.set(id, s);
      if (stack.length) parents.set(id, stack[stack.length - 1]);
    }
    return s;
  };
  /** [*] is the start or the end of the state it is in. */
  const end = (raw: string, isSource: boolean) => {
    const id = raw.replace(/:::[\w-]+$/, '');
    const key = id === '[*]' ? `${stack[stack.length - 1] ?? ''}[*]${isSource ? 'i' : 'f'}` : id;
    const s = state(key);
    if (id === '[*]') s.shape = isSource ? 'initial' : 'final';
    return key;
  };
  const read = (text: string): boolean => {
    if (text === '}') {
      stack.pop();
      return true;
    }
    if (text === '--' || STYLE_LINE.test(text) || /^(?:class|style|hide|scale)\s/.test(text)) return true;
    if (/^direction\b/.test(text)) {
      if (!stack.length) direction = directionFrom(text) ?? direction;
      return true;
    }
    const arrow = /^(\S+)\s*-->\s*([^\s:]+(?::::[\w-]+)?)\s*(?::\s*(.*))?$/.exec(text);
    if (arrow) {
      links.push([end(arrow[1], true), end(arrow[2], false), textFrom(arrow[3] ?? '')]);
      return true;
    }
    const declared = /^state\s+(?:"([^"]*)"\s+as\s+)?([^\s{"]+)\s*(?:<<(\w+)>>|\[\[(\w+)\]\])?\s*(\{)?$/.exec(text);
    if (declared) {
      const s = state(declared[2]);
      if (declared[1]) s.texts.push(textFrom(declared[1]));
      const special = declared[3] ?? declared[4];
      if (special) s.shape = special === 'choice' ? 'decision' : 'bar';
      if (declared[5]) {
        s.shape = 'composite';
        stack.push(declared[2]);
      }
      return true;
    }
    const described = /^([^\s:]+)(?::::[\w-]+)?\s*(?::\s*(.+))?$/.exec(text);
    if (!described) return false;
    const s = state(described[1]);
    if (described[2]) s.texts.push(textFrom(described[2]));
    return true;
  };
  for (const line of lines.slice(1)) {
    const text = line.text.trim();
    if (note) {
      if (/^end note$/i.test(text)) {
        notes.push(note);
        note = null;
      } else note.text += `${note.text && '\n'}${textFrom(text)}`;
      continue;
    }
    const noted = /^note\s+(?:right|left)\s+of\s+([^\s:]+)\s*(?::\s*(.*))?$/i.exec(text);
    if (noted?.[2]) notes.push({ state: noted[1], text: textFrom(noted[2]) });
    else if (noted) note = { state: noted[1], text: '' };
    else if (!read(text)) warn(line);
  }

  const ids = new Map([...states.keys()].map((id) => [id, newId('s')]));
  const nodes: AppNode[] = [...states].map(([id, s]) => {
    const label = s.texts.join('\n') || id;
    const shape = s.shape ?? (label.includes('\n') ? 'state' : 'action');
    const silent = shape === 'initial' || shape === 'final' || ((shape === 'bar' || shape === 'decision') && !s.texts.length);
    return { ...shapeFor(shape, silent ? '' : label), id: ids.get(id)! };
  });
  const edges = links.map(([a, b, label]) => link(ids.get(a)!, ids.get(b)!, { endMarker: 'open-arrow', label }));
  const owners = new Map([...parents].map(([id, parent]) => [ids.get(id)!, ids.get(parent)!]));
  for (const { state: id, text } of notes) {
    const node = shapeFor('note', text);
    nodes.push(node);
    const about = ids.get(id);
    if (about) edges.push(link(node.id, about, { dashed: true, path: 'straight' }));
    const parent = ids.get(parents.get(id) ?? '');
    if (parent) owners.set(node.id, parent);
  }
  return placed(nodes, edges, owners, 'state', direction);
}

// ---------------------------------------------------------------------------
// Sequence
// ---------------------------------------------------------------------------

const ARROWS = ['<<-->>', '<<->>', '-->>', '->>', '--x', '-x', '--)', '-)', '-->', '->'];
const STEP = 46;

type Message = { source: LifelineNode; target: LifelineNode; label: string; kind: MessageKind };
type SideNote = { note: string; over: LifelineNode[]; side: -1 | 0 | 1 };

/** Separates `A->>+B: text` in its parts. */
function splitMessage(text: string): { from: string; arrow: string; to: string; label: string } | null {
  const colon = text.indexOf(':');
  const ends = colon < 0 ? text : text.slice(0, colon);
  // The leftmost arrow, and the longest of those that start there.
  const found = ARROWS.map((a) => ({ a, at: ends.indexOf(a) })).filter((f) => f.at > 0).sort((x, y) => x.at - y.at || y.a.length - x.a.length)[0];
  if (!found) return null;
  const from = ends.slice(0, found.at).trim();
  const to = ends.slice(found.at + found.a.length).trim().replace(/^[+-]\s*/, '');
  return from && to ? { from, arrow: found.a, to, label: colon < 0 ? '' : text.slice(colon + 1) } : null;
}

function readSequence(lines: Line[], warn: (line: Line) => void): Content {
  const people = new Map<string, LifelineNode>();
  const person = (key: string, actor = false, name = key) => {
    const p = people.get(key) ?? newLifeline({ x: 0, y: 0 }, actor, name);
    people.set(key, p);
    return p;
  };
  const steps: (Message | SideNote)[] = [];
  const read = (text: string): boolean => {
    const declared = /^(?:create\s+)?(participant|actor)\s+(.+)$/i.exec(text);
    if (declared) {
      const [key, ...alias] = declared[2].replace(/@\{[^}]*\}/, '').split(/\s+as\s+/);
      person(key.trim(), declared[1].toLowerCase() === 'actor', textFrom(alias.join(' as ') || key));
      return true;
    }
    const note = /^note\s+(right of|left of|over)\s+([^:]+):(.*)$/i.exec(text);
    if (note) {
      const where = note[1].toLowerCase();
      steps.push({ note: textFrom(note[3]), over: note[2].split(',').map((k) => person(k.trim())), side: where === 'over' ? 0 : where === 'left of' ? -1 : 1 });
      return true;
    }
    // Blocks have no frame here: their condition goes as a note at that height.
    const block = /^(loop|alt|else|opt|par|and|critical|option|break)\b(.*)$/i.exec(text);
    if (block && !splitMessage(text)) {
      steps.push({ note: `[${block[1].toLowerCase()}] ${textFrom(block[2])}`.trim(), over: [], side: -1 });
      return true;
    }
    const m = splitMessage(text);
    if (!m) return /^(?:autonumber|activate|deactivate|destroy|end|rect|box|links?|title|accTitle|accDescr|properties|details)\b/i.test(text);
    const label = textFrom(m.label);
    const create = label.startsWith(CREATE_MARK);
    const kind = m.arrow.includes('--') ? 'reply' : m.arrow === '-)' || m.arrow === '->' ? 'async' : 'sync';
    steps.push({ source: person(m.from), target: person(m.to), label: create ? label.slice(CREATE_MARK.length).trim() : label, kind: create ? 'create' : kind });
    return true;
  };
  for (const line of lines.slice(1)) if (!read(line.text.trim())) warn(line);
  return placeSequence([...people.values()], steps);
}

function placeSequence(people: LifelineNode[], steps: (Message | SideNote)[]): Content {
  // Each pair of neighbors as far apart as the longest text between them needs.
  const index = new Map(people.map((p, i) => [p, i]));
  const gaps = people.map(() => 200);
  for (const s of steps) {
    if ('note' in s) continue;
    const [a, b] = [index.get(s.source)!, index.get(s.target)!].sort((x, y) => x - y);
    const span = Math.max(1, b - a);
    for (let i = a; i < a + span; i++) gaps[i] = Math.min(420, Math.max(gaps[i], (s.label.length * 7 + 40) / span));
  }
  let x = 0;
  people.forEach((p, i) => {
    p.position = { x: Math.round(x), y: 0 };
    x += gaps[i];
  });
  const center = (p: LifelineNode) => p.position.x + LIFELINE_WIDTH / 2;
  const notes: AppNode[] = [];
  const edges: AppEdge[] = [];
  let y = Math.max(0, ...people.map((p) => lifelineHeaderHeight(p.data.actor))) + 46;
  for (const s of steps) {
    if (!('note' in s)) {
      edges.push({ id: newId('e'), type: 'message', source: s.source.id, sourceHandle: 'h', target: s.target.id, targetHandle: 'h', data: { label: s.label, kind: s.kind, y: Math.round(y) } });
      y += s.source === s.target ? STEP + 26 : STEP;
      continue;
    }
    const node = shapeFor('note', s.note);
    const height = s.note.includes('\n') || s.note.length > 22 ? Math.max(56, node.height! - 24) : 38;
    if (!s.over.length) {
      // Beside the diagram, so it takes less room.
      notes.push({ ...node, position: { x: -node.width! - 40, y: Math.round(y - 16) }, height });
      y += height;
      continue;
    }
    const [first, last] = [s.over[0], s.over[s.over.length - 1]].map(center).sort((a, b) => a - b);
    const width = s.side ? node.width! : Math.max(node.width!, last - first + 100);
    const left = s.side > 0 ? last + 14 : s.side < 0 ? first - width - 14 : (first + last - width) / 2;
    notes.push({ ...node, position: { x: Math.round(left), y: Math.round(y - 16) }, width, height });
    y += height + 22;
  }
  for (const p of people) p.height = Math.max(200, Math.round(y + 20));
  return { nodes: [...people, ...notes], edges, kind: 'sequence' };
}

// ---------------------------------------------------------------------------
// Mind map
// ---------------------------------------------------------------------------

const TOPIC_SHAPES: [open: string, close: string][] = [['((', '))'], ['{{', '}}'], ['))', '(('], [')', '('], ['(', ')'], ['[', ']']];

/** The text of a topic, without its name or the drawing around it: id((Text)). */
function topicText(text: string): string {
  const at = text.search(/[([{)]/);
  const shape = at >= 0 && !/\s/.test(text.slice(0, at)) ? TOPIC_SHAPES.find(([open, close]) => text.startsWith(open, at) && text.endsWith(close) && text.length >= at + open.length + close.length) : undefined;
  return textFrom(shape ? text.slice(at + shape[0].length, -shape[1].length) : text);
}

function readMindmap(lines: Line[], warn: (line: Line) => void): Content {
  const nodes: ShapeNode[] = [];
  const edges: AppEdge[] = [];
  const open: { indent: number; node: ShapeNode }[] = [];
  let branches = 0;
  for (const line of lines.slice(1)) {
    const text = line.text.trim();
    // Icons and classes of the topic above.
    if (text.startsWith('::')) continue;
    const indent = line.text.length - line.text.trimStart().length;
    while (open.length && open[open.length - 1].indent >= indent) open.pop();
    const parent = open[open.length - 1]?.node;
    if (!parent && nodes.length) {
      warn(line);
      continue;
    }
    const node = shapeFor(parent ? 'topic' : 'mindroot', topicText(text));
    node.position = { x: open.length * 250, y: nodes.length * 50 };
    if (parent) {
      const main = open.length === 1;
      const [fill, stroke] = main ? BRANCHES[branches++ % BRANCHES.length] : [parent.data.fill, parent.data.stroke];
      node.data = { ...node.data, fill, stroke };
      edges.push(link(parent.id, node.id, { path: 'curve', color: stroke, width: main ? 3 : 2 }));
    }
    nodes.push(node);
    open.push({ indent, node });
  }
  return { ...arrange('mind', nodes, edges, { fontSize: DEFAULT_STYLE.fontSize, kind: 'mindmap', spacing: 'normal' }), kind: 'mindmap' };
}

// ---------------------------------------------------------------------------
// Gantt
// ---------------------------------------------------------------------------

const UNITS: Record<string, number> = { d: 1, w: 7, M: 30, y: 365, h: 1 / 24, m: 1 / 1440, s: 1 / 86400, ms: 1 / 86400000 };

/** Reads a date written as `dateFormat` says, in days. */
function dateFrom(text: string, format: string): number | null {
  const parts: string[] = [];
  const pattern = format.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/YYYY|YY|MM?|DD?|HH?|mm|ss/g, (token) => {
    parts.push(token[0] === 'm' || token[0] === 's' ? token : token[0]);
    return token === 'YYYY' ? '(\\d{4})' : '(\\d{1,2})';
  });
  const m = new RegExp(`^${pattern}`).exec(text);
  if (!m) return dayOf(text.slice(0, 10));
  const value = (part: string, usual: string) => (parts.includes(part) ? m[parts.indexOf(part) + 1] : usual).padStart(2, '0');
  const year = value('Y', String(new Date().getFullYear()));
  return dayOf(`${year.length === 2 ? `20${year}` : year}-${value('M', '1')}-${value('D', '1')}`);
}

function readGantt(lines: Line[], warn: (line: Line) => void): Content {
  let title = '';
  let format = 'YYYY-MM-DD';
  let inclusive = false;
  const tasks: GanttTask[] = [];
  const byKey = new Map<string, GanttTask>();
  let previous: GanttTask | undefined;
  /** First day a task that waits for this one can start. */
  const endOf = (t: GanttTask | undefined) => (t ? (t.kind === 'milestone' ? dayOf(t.start)! : dayOf(t.end)! + 1) : today());

  const readOption = (text: string): boolean => {
    const option = /^(title|dateFormat|section|axisFormat|tickInterval|excludes|includes|todayMarker|weekday|weekend|inclusiveEndDates|topAxis|displayMode|click|accTitle|accDescr)\b(.*)$/.exec(text);
    if (!option) return false;
    const value = option[2].trim();
    if (option[1] === 'title') title = textFrom(value);
    if (option[1] === 'dateFormat') format = value;
    if (option[1] === 'inclusiveEndDates') inclusive = true;
    if (option[1] === 'section') tasks.push(newTask(today(), 1, textFrom(value), { kind: 'phase' }));
    return true;
  };
  /** What this editor adds in a comment: progress and what the task waits for. */
  const readMark = (text: string) => {
    const m = /(\S+):\s*(\d+)%(?:\s+después de\s+(.+))?$/.exec(text);
    const task = byKey.get(m?.[1] ?? '');
    if (!m || !task) return;
    task.progress = Math.min(100, Number(m[2]));
    task.after.push(...(m[3]?.split(/\s+/) ?? []).flatMap((k) => byKey.get(k)?.id ?? []));
  };
  const readTask = (text: string): boolean => {
    const at = text.indexOf(':');
    if (at < 0) return false;
    const parts = text.slice(at + 1).split(',').map((p) => p.trim()).filter(Boolean);
    const tags = new Set<string>();
    while (/^(?:done|active|crit|milestone|vert)$/.test(parts[0] ?? '')) tags.add(parts.shift()!);
    // [id,] [start,] end or length
    const last = parts.pop() ?? '1d';
    const start = parts.pop();
    const key = parts.pop();
    const after = start?.startsWith('after ') ? start.slice(6).trim().split(/\s+/).flatMap((k) => byKey.get(k) ?? []) : [];
    const first = !start ? endOf(previous) : start.startsWith('after ') ? Math.max(...(after.length ? after : [previous]).map(endOf)) : dateFrom(start, format);
    if (first === null) return false;
    const length = /^(\d+(?:\.\d+)?)(ms|[dwMyhms])$/.exec(last);
    const until = length ? null : dateFrom(last, format);
    if (!length && until === null) return false;
    const days = Math.max(1, length ? Math.ceil(Number(length[1]) * UNITS[length[2]]) : until! - first + (inclusive ? 1 : 0));
    if (first < 0 || days > 40_000 || dayOf(textOf(first + days)) === null) return false;
    const milestone = tags.has('milestone');
    const task = newTask(first, milestone ? 1 : days, textFrom(text.slice(0, at)), {
      kind: milestone ? 'milestone' : 'task',
      progress: tags.has('done') ? 100 : tags.has('active') ? 50 : 0,
      after: after.map((t) => t.id),
    });
    tasks.push(task);
    if (key) byKey.set(key, task);
    previous = task;
    return true;
  };
  for (const line of lines.slice(1)) {
    const text = line.text.trim();
    if (text.startsWith(TASK_MARK)) readMark(text);
    else if (!readOption(text) && !readTask(text)) warn(line);
  }
  if (!tasks.length) return { nodes: [], edges: [], kind: 'gantt' };
  return { nodes: [newGantt({ x: 0, y: 0 }, { title, tasks: cleanLinks(tasks) })], edges: [], kind: 'gantt' };
}
