import { CONTAINER_SHAPES, SHAPE_DEFAULTS } from './diagramKinds';
import { cleanLook, compact, isColor, tablePaint, withoutColors } from './tableLook';
import { DEFAULT_STYLE, TABLE_HEADER_COLOR, newId, type AppNode, type DataTableData, type DiagramStyle, type TableData, type Theme } from './types';

export type { Theme } from './types';

const light = { body: '#ffffff', bodyAlt: '#f7f9fb', bodyText: '#1f2937', shapeText: '#1f2937', onCanvas: '#334155', fk: '#2b5fc4' };

export const THEMES: Theme[] = [
  { id: 'classic', label: 'Clásico', background: '#ffffff', edge: DEFAULT_STYLE.edgeColor, header: TABLE_HEADER_COLOR, headerText: '#ffffff', border: '#cbd5e1', ...light },
  { id: 'mono', label: 'Blanco y negro', background: '#ffffff', edge: '#111827', header: '#ffffff', headerText: '#111827', border: '#111827', fill: '#ffffff', stroke: '#111827', ...light, bodyAlt: '#ffffff', fk: '#111827' },
  { id: 'peach', label: 'Durazno', background: '#ffffff', edge: '#d97757', header: '#f6d7ae', headerText: '#5b3a1e', border: '#e6a07c', fill: '#f6d7ae', stroke: '#e07a5f', ...light, bodyAlt: '#fdf6ee' },
  { id: 'teal', label: 'Verde azulado', background: '#ffffff', edge: '#2f7f86', header: '#457b82', headerText: '#ffffff', border: '#a8c4c9', fill: '#d5e8ea', stroke: '#457b82', ...light, bodyAlt: '#f2f8f8' },
  { id: 'slate', label: 'Pizarra', background: '#ffffff', edge: '#56738f', header: '#4b5d70', headerText: '#ffffff', border: '#b6c2cf', fill: '#dfe6ee', stroke: '#4b5d70', ...light },
  { id: 'lavender', label: 'Lavanda', background: '#ffffff', edge: '#8b7fc7', header: '#8da2bf', headerText: '#1f2a3d', border: '#c3c9e0', fill: '#e4e2f5', stroke: '#8b7fc7', ...light, bodyAlt: '#f8f7fd' },
  { id: 'sage', label: 'Salvia', background: '#ffffff', edge: '#7f93ad', header: '#c6d6c0', headerText: '#2f4630', border: '#a3b5c9', fill: '#dce8d7', stroke: '#7f9c78', ...light, bodyAlt: '#f6faf4' },
  { id: 'candy', label: 'Caramelo', background: '#ffffff', edge: '#f2789f', header: '#fbe88b', headerText: '#5d4b00', border: '#f2a3bd', fill: '#fdf2bd', stroke: '#f2789f', ...light, bodyAlt: '#fffdf0' },
  { id: 'coral', label: 'Coral', background: '#ffffff', edge: '#3e9aa3', header: '#ef7d83', headerText: '#ffffff', border: '#7dbcc2', fill: '#fbd5d7', stroke: '#3e9aa3', ...light, bodyAlt: '#fff6f6' },
  { id: 'blueprint', label: 'Plano azul', background: '#1b4b8f', edge: '#dbeafe', header: '#143a70', headerText: '#ffffff', border: '#93b8ea', fill: '#235aa8', stroke: '#dbeafe', body: '#235aa8', bodyAlt: '#2a63b4', bodyText: '#ffffff', shapeText: '#ffffff', onCanvas: '#ffffff', fk: '#ffe08a' },
  { id: 'night', label: 'Noche', background: '#111827', edge: '#94a3b8', header: '#334155', headerText: '#f8fafc', border: '#475569', fill: '#1f2937', stroke: '#94a3b8', body: '#1f2937', bodyAlt: '#253244', bodyText: '#e5e7eb', shapeText: '#e5e7eb', onCanvas: '#e5e7eb', fk: '#93c5fd' },
];

export function themeOf(style: Pick<DiagramStyle, 'theme' | 'customTheme'>): Theme {
  if (style.customTheme && style.customTheme.id === style.theme) return style.customTheme;
  return THEMES.find((t) => t.id === style.theme) ?? THEMES[0];
}

const CLASS_HEADERS: Record<string, string> = { interface: '#0f766e', enumeration: '#7c3aed' };

/** Paints one element with the theme's colors. */
export function themeNode<N extends AppNode>(node: N, theme: Theme): N {
  const paint = (): Partial<AppNode['data']> => {
    switch (node.type) {
      case 'table':
      case 'dataTable':
        return {
          headerColor: theme.header,
          headerTextColor: theme.headerText,
          // The included themes only set colors, so the table keeps its own borders.
          ...(node.data.look ? { look: theme.custom ? undefined : withoutColors(node.data.look) } : {}),
          ...(node.type === 'dataTable' && theme.tableFont ? { fontFamily: theme.tableFont } : {}),
        };
      case 'gantt':
        return { headerColor: theme.header, headerTextColor: theme.headerText, barColor: theme.stroke ?? '#2563eb' };
      case 'umlClass':
        return theme.id === 'classic'
          ? { headerColor: CLASS_HEADERS[node.data.stereotype] ?? '#1e40af', headerTextColor: '#ffffff' }
          : { headerColor: theme.header, headerTextColor: theme.headerText };
      case 'lifeline':
        return theme.fill && theme.stroke
          ? { fill: theme.fill, stroke: theme.stroke, textColor: node.data.actor ? theme.onCanvas : theme.shapeText }
          : { fill: '#e0f2fe', stroke: '#0369a1', textColor: '#1f2937' };
      case 'shape': {
        const { shape } = node.data;
        const d = SHAPE_DEFAULTS[shape] ?? SHAPE_DEFAULTS.process;
        if (!theme.fill || !theme.stroke) return { fill: d.fill, stroke: d.stroke, textColor: d.textColor };
        const solid = shape === 'initial' || shape === 'final' || shape === 'bar';
        const onCanvas = solid || shape === 'actor' || CONTAINER_SHAPES.has(shape);
        return { fill: solid ? theme.stroke : theme.fill, stroke: theme.stroke, textColor: onCanvas ? theme.onCanvas : theme.shapeText };
      }
    }
  };
  return { ...node, data: { ...node.data, ...paint() } } as N;
}

/** Style fields a theme sets. */
export const themeStyle = (theme: Theme): Partial<DiagramStyle> => ({
  theme: theme.id,
  background: theme.background,
  edgeColor: theme.edge,
  customTheme: theme.custom ? theme : undefined,
  ...(theme.custom
    ? {
        fontFamily: theme.fontFamily ?? DEFAULT_STYLE.fontFamily,
        fontSize: theme.fontSize ?? DEFAULT_STYLE.fontSize,
        rounded: !!theme.rounded,
        sketch: !!theme.sketch,
        shadow: !!theme.shadow,
      }
    : {}),
});

/** Paints a single table with a theme, whatever the diagram's theme is. */
export function themeTable<D extends TableData | DataTableData>(data: D, theme: Theme, diagramTheme: Theme): Partial<TableData & DataTableData> {
  const er = !('rows' in data);
  const paint = tablePaint(theme, { headerColor: theme.header }, er);
  return {
    headerColor: theme.header,
    headerTextColor: theme.headerText,
    look:
      theme.id === diagramTheme.id
        ? undefined
        : compact({ ...theme.table, borderColor: paint.border, lineColor: paint.line, bodyColor: paint.body, altColor: paint.alt, textColor: paint.text }),
    ...(!er && theme.tableFont ? { fontFamily: theme.tableFont } : {}),
  };
}

/** CSS variables that color the canvas. */
export function canvasVars(style: Pick<DiagramStyle, 'fontFamily' | 'fontSize' | 'edgeColor' | 'background'>, theme: Theme): Record<string, string> {
  return {
    '--er-font': `"${style.fontFamily}", "Segoe UI", Arial, sans-serif`,
    '--er-font-size': `${style.fontSize}px`,
    '--edge-color': style.edgeColor,
    '--canvas-bg': style.background,
    background: style.background,
    '--box-bg': theme.body,
    '--box-alt': theme.bodyAlt,
    '--box-text': theme.bodyText,
    '--box-border': theme.border,
    '--fk-color': theme.fk,
    '--label-color': theme.onCanvas,
    // Themes without their own shape colors keep the stylesheet's class border and sketch stroke.
    ...(theme.stroke ? { '--class-border': theme.border, '--sketch-color': theme.stroke } : {}),
  };
}

/* ---------- The user's own themes ---------- */

const COLOR_KEYS = ['background', 'edge', 'header', 'headerText', 'body', 'bodyAlt', 'bodyText', 'border', 'shapeText', 'onCanvas', 'fk'] as const;
const fontName = (v: unknown) => (typeof v === 'string' && v.trim() ? v.replace(/["\\;{}<>]/g, '').trim().slice(0, 60) || undefined : undefined);

/** A theme read from a file or from the browser, with only valid values; null when it is not a theme. */
export function cleanTheme(value: unknown): Theme | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.label !== 'string' || !v.label.trim() || !isColor(v.header)) return null;
  const ownId = typeof v.id === 'string' && /^[\w-]{1,60}$/.test(v.id) && !THEMES.some((t) => t.id === v.id);
  const theme: Theme = { ...THEMES[0], id: ownId ? (v.id as string) : newId('tema'), label: v.label.trim().slice(0, 40), custom: true };
  for (const key of COLOR_KEYS) if (isColor(v[key])) theme[key] = v[key];
  if (isColor(v.fill) && isColor(v.stroke)) Object.assign(theme, { fill: v.fill, stroke: v.stroke });
  if (isColor(v.line)) theme.line = v.line;
  const table = withoutColors(cleanLook(v.table));
  if (table) theme.table = table;
  const fontFamily = fontName(v.fontFamily);
  if (fontFamily) theme.fontFamily = fontFamily;
  const tableFont = fontName(v.tableFont);
  if (tableFont) theme.tableFont = tableFont;
  if (typeof v.fontSize === 'number' && v.fontSize >= 9 && v.fontSize <= 24) theme.fontSize = v.fontSize;
  for (const key of ['rounded', 'sketch', 'shadow'] as const) if (typeof v[key] === 'boolean') theme[key] = v[key];
  return theme;
}

/** A new theme that looks like the open diagram, or like one of its tables. */
export function themeFrom(label: string, style: DiagramStyle, table?: { data: TableData | DataTableData }): Theme {
  const base = themeOf(style);
  const header = table ? { header: table.data.headerColor, headerText: table.data.headerTextColor } : { header: base.header, headerText: base.headerText };
  const er = !!table && !('rows' in table.data);
  const paint = tablePaint(base, { headerColor: header.header, look: table?.data.look }, er);
  const theme: Theme = {
    ...base,
    ...header,
    id: newId('tema'),
    label,
    custom: true,
    background: style.background,
    edge: style.edgeColor,
    body: paint.body,
    bodyAlt: paint.alt,
    bodyText: paint.text,
    border: paint.border,
    line: paint.line,
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    tableFont: (table && !er && table.data.fontFamily) || base.tableFont || 'Consolas',
    rounded: !!style.rounded,
    sketch: !!style.sketch,
    shadow: !!style.shadow,
  };
  const look = withoutColors({ ...base.table, ...compact(table?.data.look) });
  if (look) theme.table = look;
  else delete theme.table;
  return theme;
}
