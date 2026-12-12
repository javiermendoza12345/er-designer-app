import type { Edge, Node } from '@xyflow/react';
import { NEW_TYPES, type Dialect } from './dialects';

/** Change marker for a column: highlighted green (new) or red (about to be removed). */
export type ColumnStatus = 'normal' | 'new' | 'remove';

export type Column = {
  id: string;
  name: string;
  type: string;
  pk: boolean;
  fk: boolean;
  nullable: boolean;
  /** Optional so diagrams saved before this field existed still load. */
  status?: ColumnStatus;
  /** COMMENT ON COLUMN text. */
  comment?: string;
  /** DEFAULT expression, as written in SQL (e.g. SYSDATE, 0, 'A'). */
  defaultValue?: string;
  /** The database numbers the rows by itself (IDENTITY, AUTO_INCREMENT, SERIAL). */
  identity?: boolean;
};

/** UNIQUE constraint: `columnIds` point to columns of the same table. */
export type UniqueConstraint = { id: string; name: string; columnIds: string[] };

/** CHECK constraint: the expression is kept as written in SQL. */
export type CheckConstraint = { id: string; name: string; expression: string };

export type OnDeleteAction = '' | 'CASCADE' | 'SET NULL';

export const COLUMN_STATUS_LABELS: Record<ColumnStatus, string> = {
  normal: 'Normal',
  new: 'Nuevo',
  remove: 'Por eliminar',
};

export type TableData = {
  format?: Format;
  /** Missing means "use the diagram font size". */
  fontSize?: number;
  name: string;
  columns: Column[];
  headerColor: string;
  headerTextColor: string;
  /** Empty means "use the diagram font". */
  fontFamily: string;
  /** Table that lives outside this script (only referenced): drawn dashed and left out of the SQL. */
  external?: boolean;
  /** COMMENT ON TABLE text. */
  comment?: string;
  /** Short note shown under the columns (e.g. "+ audit fields"); not part of the SQL. */
  footer?: string;
  /** Primary key constraint name; empty means generated (PK_<TABLE>). */
  pkName?: string;
  /** Shrunk to its header to save space; relations then meet at the header. */
  collapsed?: boolean;
  uniques?: UniqueConstraint[];
  checks?: CheckConstraint[];
  look?: TableLook;
};

export type TableNode = Node<TableData, 'table'>;

/** Crow's foot cardinality drawn at one end of a relation. */
export type Cardinality = 'one' | 'zero-one' | 'many' | 'zero-many';

export type RelationData = {
  /** Own color and thickness; missing means as the diagram. */
  color?: string;
  width?: number;
  sourceCard: Cardinality;
  targetCard: Cardinality;
  label: string;
  /** Foreign key constraint name; empty means generated (FK_<CHILD>_<PARENT>). */
  constraintName?: string;
  onDelete?: OnDeleteAction;
  /**
   * Relations that share this value form one composite foreign key
   * (one edge per column pair).
   */
  fkGroup?: string;
};

export type RelationEdge = Edge<RelationData, 'relation'>;

/** How ER relations are drawn: an arrow pointing at the referenced table, or crow's foot cardinality. */
export type RelationNotation = 'arrow' | 'crow';

/** Which lines a table draws between its cells. */
export type GridLines = 'rows' | 'columns' | 'all' | 'header' | 'none';
export type LineKind = 'solid' | 'dashed' | 'dotted' | 'double';
export type CellPadding = 'compact' | 'normal' | 'wide';

/** Borders, spacing and colors of one table. Whatever is missing comes from the diagram's theme. */
export type TableLook = {
  lines?: GridLines;
  /** Border around the table; on unless it is false. */
  outer?: boolean;
  borderWidth?: number;
  lineWidth?: number;
  borderLine?: LineKind;
  /** Roundness of the corners, in pixels. */
  radius?: number;
  padding?: CellPadding;
  headerAlign?: 'left' | 'center';
  borderColor?: string;
  /** Lines between cells. */
  lineColor?: string;
  bodyColor?: string;
  altColor?: string;
  textColor?: string;
};

/** A set of colors for the whole diagram. Missing fill/stroke means "each shape's usual color". */
export type Theme = {
  id: string;
  label: string;
  background: string;
  edge: string;
  header: string;
  headerText: string;
  /** Table and class body. */
  body: string;
  bodyAlt: string;
  bodyText: string;
  border: string;
  fill?: string;
  stroke?: string;
  shapeText: string;
  /** Text drawn straight on the canvas (line labels, actor names). */
  onCanvas: string;
  /** Name of foreign key columns. */
  fk: string;
  /* The rest is only in themes made by the user. */
  custom?: true;
  /** Lines between the cells of a table. */
  line?: string;
  /** Borders and spacing of the tables (no colors: those are above). */
  table?: TableLook;
  fontFamily?: string;
  fontSize?: number;
  /** Font of the data tables. */
  tableFont?: string;
  rounded?: boolean;
  sketch?: boolean;
  shadow?: boolean;
};

export type DiagramStyle = {
  /** Database the column types are written for; missing means Oracle. */
  dialect?: Dialect;
  /** Optional so diagrams saved before this field existed still load (they get the default). */
  relationNotation?: RelationNotation;
  /** Arrow notation only: writes 1, 0..1, 1..N or 0..N at each end. */
  showCardinality?: boolean;
  /** Shows the color legend (new / removed field, external table) on the canvas and in exports. */
  showLegend?: boolean;
  /** Color theme last applied (see themes.ts); missing means the classic one. */
  theme?: string;
  /** Copy of the user's theme in use, so the file looks the same on another computer. */
  customTheme?: Theme;
  /** Rounder corners on boxes and lines. */
  rounded?: boolean;
  /** Hand-drawn strokes. */
  sketch?: boolean;
  /** Marked shadow under the elements. */
  shadow?: boolean;
  fontFamily: string;
  fontSize: number;
  edgeColor: string;
  background: string;
  showGrid: boolean;
  snapToGrid: boolean;
};

/* ---------- Other diagram kinds (flowchart and UML) ---------- */

export type DiagramKind = 'er' | 'flow' | 'class' | 'usecase' | 'activity' | 'state' | 'sequence' | 'architecture' | 'c4' | 'bpmn' | 'mindmap' | 'gantt' | 'tables';

/** Shapes drawn by the generic `shape` node. */
export type ShapeKind =
  | 'process'
  | 'decision'
  | 'terminator'
  | 'data'
  | 'document'
  | 'subprocess'
  | 'database'
  | 'connector'
  | 'note'
  | 'actor'
  | 'usecase'
  | 'boundary'
  | 'package'
  | 'initial'
  | 'final'
  | 'action'
  | 'bar'
  | 'state'
  | 'service'
  | 'webapp'
  | 'queue'
  | 'cache'
  | 'external'
  | 'zone'
  | 'server'
  | 'lane'
  | 'startEvent'
  | 'messageEvent'
  | 'timerEvent'
  | 'endEvent'
  | 'gateway'
  | 'parallel'
  | 'c4person'
  | 'c4system'
  | 'c4external'
  | 'c4container'
  | 'c4store'
  | 'c4component'
  | 'composite'
  | 'mindroot'
  | 'topic';

export type StrokeStyle = 'solid' | 'dashed' | 'dotted';

/** Look and place options that any element can have. Only what is not the usual is kept. */
export type Format = {
  /** Percentage. */
  opacity?: number;
  shadow?: boolean;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  locked?: boolean;
  /** Elements with the same value are selected and moved together. */
  group?: string;
  /** Tables and classes: their width, unless the content needs more. */
  minWidth?: number;
  keepRatio?: boolean;
  /* The rest is only for shapes. */
  noFill?: boolean;
  noStroke?: boolean;
  /** Second color of the fill, at the bottom. */
  gradient?: string;
  strokeWidth?: number;
  strokeStyle?: StrokeStyle;
  align?: 'left' | 'center' | 'right';
  valign?: 'top' | 'middle' | 'bottom';
  padding?: number;
  /** Degrees, clockwise. */
  rotation?: number;
  flipH?: boolean;
  flipV?: boolean;
};

/** A piece of a note's text with the same look. Colors are #rrggbb; `size` is times the size of the note's letters. */
export type NoteRun = { text: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; mark?: string; size?: number };
/** A line of a note. With `level` but no `list` it goes on with the list item above. */
export type NoteBlock = { runs: NoteRun[]; list?: 'bullet' | 'number'; level?: number };

export type ShapeData = {
  format?: Format;
  shape: ShapeKind;
  label: string;
  /** Only notes: the same text as `label`, with its format. */
  rich?: NoteBlock[];
  fill: string;
  stroke: string;
  textColor: string;
  /** Empty means "use the diagram font". */
  fontFamily: string;
  /** 0 or missing means "use the diagram font size". */
  fontSize?: number;
};

export type ShapeNode = Node<ShapeData, 'shape'>;

export type ClassStereotype = '' | 'interface' | 'abstract' | 'enumeration';

/** UML class: attributes and methods are kept as text, one member per line. */
export type ClassData = {
  format?: Format;
  /** Missing means "use the diagram font size". */
  fontSize?: number;
  name: string;
  stereotype: ClassStereotype;
  attributes: string;
  methods: string;
  headerColor: string;
  headerTextColor: string;
  fontFamily: string;
};

export type ClassNode = Node<ClassData, 'umlClass'>;

/** Sequence diagram participant: a box (or stick figure) with a dashed lifeline below. */
export type LifelineData = {
  format?: Format;
  /** Missing means "use the diagram font size". */
  fontSize?: number;
  name: string;
  actor: boolean;
  fill: string;
  stroke: string;
  textColor: string;
  fontFamily: string;
};

export type LifelineNode = Node<LifelineData, 'lifeline'>;

/** Table of plain text cells for documents: every row has as many cells as there are columns. */
export type DataTableData = {
  format?: Format;
  /** Missing means "use the diagram font size". */
  fontSize?: number;
  title: string;
  columns: string[];
  rows: string[][];
  headerColor: string;
  headerTextColor: string;
  fontFamily: string;
  /** Alternate the background of the rows. */
  zebra: boolean;
  /** Column with active/inactive values: inactive rows are drawn dimmed. */
  flagColumn?: number;
  /** Widest a column gets before its text wraps. */
  cellWidth?: number;
  look?: TableLook;
};

export type DataTableNode = Node<DataTableData, 'dataTable'>;

export type GanttScale = 'day' | 'week' | 'month';

export type GanttTask = {
  id: string;
  /** A phase groups the tasks under it, up to the next phase. */
  kind: 'task' | 'phase' | 'milestone';
  name: string;
  /** YYYY-MM-DD, both days included. A phase with tasks takes its dates from them. */
  start: string;
  end: string;
  /** Percentage. */
  progress: number;
  /** Tasks that have to end before this one starts. */
  after: string[];
};

/** Work plan: tasks on a calendar. */
export type GanttData = {
  format?: Format;
  /** Missing means "use the diagram font size". */
  fontSize?: number;
  title: string;
  tasks: GanttTask[];
  scale: GanttScale;
  /** Line on today's date; on unless it is false. */
  showToday?: boolean;
  /** Shaded weekends; on unless it is false. */
  weekends?: boolean;
  headerColor: string;
  headerTextColor: string;
  barColor: string;
  fontFamily: string;
};

export type GanttNode = Node<GanttData, 'gantt'>;

export type AppNode = TableNode | ShapeNode | ClassNode | LifelineNode | DataTableNode | GanttNode;

/** Symbol drawn at one end of a generic link. */
export type MarkerKind = 'none' | 'arrow' | 'open-arrow' | 'triangle' | 'diamond' | 'diamond-filled';

export type LinkPathKind = 'step' | 'straight' | 'curve';

export type LinkData = {
  /** Own color and thickness; missing means as the diagram. */
  color?: string;
  width?: number;
  label: string;
  dashed: boolean;
  startMarker: MarkerKind;
  endMarker: MarkerKind;
  path: LinkPathKind;
  /** Texts next to each end, e.g. multiplicities (1, 0..*). */
  startLabel?: string;
  endLabel?: string;
  /** Where the text goes along the line (0 to 1), when the middle is taken; set when lines are reconnected. */
  textAt?: number;
};

export type LinkEdge = Edge<LinkData, 'link'>;

export type MessageKind = 'sync' | 'async' | 'reply' | 'create';

/** Sequence message: a horizontal arrow at height `y` (flow coordinates) between two lifelines. */
export type MessageData = {
  /** Own color and thickness; missing means as the diagram. */
  color?: string;
  width?: number;
  label: string;
  kind: MessageKind;
  y: number;
};

export type MessageEdge = Edge<MessageData, 'message'>;

export type AppEdge = RelationEdge | LinkEdge | MessageEdge;

export const MARKER_LABELS: Record<MarkerKind, string> = {
  none: 'Ninguno',
  arrow: 'Flecha rellena',
  'open-arrow': 'Flecha abierta',
  triangle: 'Triángulo (herencia)',
  diamond: 'Rombo vacío (agregación)',
  'diamond-filled': 'Rombo relleno (composición)',
};

export const MESSAGE_LABELS: Record<MessageKind, string> = {
  sync: 'Llamada síncrona',
  async: 'Mensaje asíncrono',
  reply: 'Respuesta',
  create: 'Creación',
};

export const STEREOTYPE_LABELS: Record<ClassStereotype, string> = {
  '': 'Clase',
  abstract: 'Clase abstracta',
  interface: 'Interfaz',
  enumeration: 'Enumeración',
};

export const isTable = (n: AppNode): n is TableNode => n.type === 'table';
export const isRelation = (e: AppEdge): e is RelationEdge => e.type === 'relation' || e.type === undefined;
export const isMessage = (e: AppEdge): e is MessageEdge => e.type === 'message';
export const isLink = (e: AppEdge): e is LinkEdge => e.type === 'link';

export type DiagramFile = {
  app: 'er-designer';
  version: 1;
  /** Missing in files saved before other diagram kinds existed: those are ER diagrams. */
  kind?: DiagramKind;
  name: string;
  nodes: AppNode[];
  edges: AppEdge[];
  style: DiagramStyle;
};

export const CARDINALITY_LABELS: Record<Cardinality, string> = {
  one: 'Uno (1)',
  'zero-one': 'Cero o uno (0..1)',
  many: 'Uno o muchos (1..N)',
  'zero-many': 'Cero o muchos (0..N)',
};

export const FONT_SUGGESTIONS = [
  'Segoe UI',
  'Arial',
  'Calibri',
  'Verdana',
  'Tahoma',
  'Trebuchet MS',
  'Georgia',
  'Times New Roman',
  'Consolas',
  'Courier New',
];

export const DEFAULT_STYLE: DiagramStyle = {
  fontFamily: 'Segoe UI',
  fontSize: 13,
  edgeColor: '#475569',
  background: '#ffffff',
  relationNotation: 'crow',
  showLegend: true,
  showGrid: true,
  snapToGrid: true,
};

export function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function newColumn(name = 'columna', type = NEW_TYPES.oracle.text): Column {
  return { id: newId('c'), name, type, pk: false, fk: false, nullable: true };
}

export function newTable(position: { x: number; y: number }, name = 'NUEVA_TABLA', dialect: Dialect = 'oracle'): TableNode {
  return {
    id: newId('t'),
    type: 'table',
    position,
    data: {
      name,
      columns: [{ ...newColumn('ID', NEW_TYPES[dialect].key), pk: true, nullable: false }],
      headerColor: TABLE_HEADER_COLOR,
      headerTextColor: '#ffffff',
      fontFamily: '',
    },
  };
}

/** Default header color of ER tables (dark navy). */
export const TABLE_HEADER_COLOR = '#1e3a5f';
/** Default line color for each relation notation (switching notation swaps one for the other). */
export const NOTATION_EDGE_COLOR: Record<RelationNotation, string> = { crow: '#475569', arrow: '#2f62c4' };
