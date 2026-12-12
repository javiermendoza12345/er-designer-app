import type { CellPadding, GridLines, LineKind, TableLook, Theme } from './types';

export const GRID_LINES: Record<GridLines, string> = {
  rows: 'Entre filas',
  columns: 'Entre columnas',
  all: 'Todas',
  header: 'Solo bajo el encabezado',
  none: 'Ninguna',
};
export const LINE_KINDS: Record<LineKind, string> = { solid: 'Continua', dashed: 'Guiones', dotted: 'Puntos', double: 'Doble' };
export const PADDINGS: Record<CellPadding, string> = { compact: 'Compacto', normal: 'Normal', wide: 'Amplio' };
/** Space above/below and at the sides of the text of a cell, in font sizes. */
export const PADDING_SIZE: Record<CellPadding, [number, number]> = { compact: [0.25, 0.6], normal: [0.5, 0.95], wide: [0.85, 1.3] };

export const MAX_LINE = 6;
export const MAX_RADIUS = 24;

const LOOK_COLORS = ['borderColor', 'lineColor', 'bodyColor', 'altColor', 'textColor'] as const;

/* ---------- Colors ---------- */

export const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `share` of the first color over the second one. */
export function mix(over: string, under: string, share: number): string {
  if (!isColor(over) || !isColor(under)) return over;
  const b = channels(under);
  return `#${channels(over)
    .map((v, i) => Math.round(v * share + b[i] * (1 - share)).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Whether light text reads better on it. */
export function isDark(color: string): boolean {
  if (!isColor(color)) return false;
  const [r, g, b] = channels(color);
  return r * 0.299 + g * 0.587 + b * 0.114 < 130;
}

/** How well a text can be told from what is behind it: from 1 (not at all) to 21. */
export function contrast(text: string, back: string): number {
  const light = (hex: string) => {
    const [r, g, b] = channels(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [light(text), light(back)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/* ---------- Validation ---------- */

const within = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined);
const oneOf = <K extends string>(v: unknown, options: Record<K, string>) => (typeof v === 'string' && Object.hasOwn(options, v) ? (v as K) : undefined);

/** Keeps the valid fields of a look read from a file; undefined when nothing is left. */
export function cleanLook(value: unknown): TableLook | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const v = value as Record<string, unknown>;
  const look: TableLook = {
    lines: oneOf(v.lines, GRID_LINES),
    outer: typeof v.outer === 'boolean' ? v.outer : undefined,
    borderWidth: within(v.borderWidth, 1, MAX_LINE),
    lineWidth: within(v.lineWidth, 1, MAX_LINE),
    borderLine: oneOf(v.borderLine, LINE_KINDS),
    radius: within(v.radius, 0, MAX_RADIUS),
    padding: oneOf(v.padding, PADDINGS),
    headerAlign: v.headerAlign === 'center' || v.headerAlign === 'left' ? v.headerAlign : undefined,
  };
  for (const key of LOOK_COLORS) if (isColor(v[key])) look[key] = v[key];
  return compact(look);
}

/** Without the fields that are not set; undefined when none is. */
export function compact(look: TableLook | undefined): TableLook | undefined {
  const entries = Object.entries(look ?? {}).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as TableLook) : undefined;
}

/** The look without its colors: borders, spacing and shape. */
export function withoutColors(look: TableLook | undefined): TableLook | undefined {
  return compact(Object.fromEntries(Object.entries(look ?? {}).filter(([k]) => !(LOOK_COLORS as readonly string[]).includes(k))));
}

/* ---------- How a table is finally painted ---------- */

export type TablePaint = {
  lines: GridLines;
  /** Line between the header and the first row. */
  headerLine: boolean;
  outer: boolean;
  borderWidth: number;
  lineWidth: number;
  borderLine: LineKind;
  border: string;
  line: string;
  /** Undefined means "as the diagram". */
  radius?: number;
  padding: CellPadding;
  headerAlign: 'left' | 'center';
  body: string;
  alt: string;
  text: string;
  /** Text of inactive rows. */
  dim: string;
  /** Active flag. */
  on: string;
};

/** The theme's table look with the table's own on top. ER tables keep their own usual line and row colors. */
export function tablePaint(theme: Theme, data: { headerColor: string; look?: TableLook }, er = false): TablePaint {
  const own = compact(data.look) ?? {};
  const look: TableLook = { ...theme.table, ...own };
  const borderLine = look.borderLine ?? 'solid';
  // Thinner than this, a double line looks like a single one.
  const thickness = (w: number | undefined) => Math.max(w ?? 1, borderLine === 'double' ? 3 : 1);
  const body = look.bodyColor ?? theme.body;
  const text = look.textColor ?? theme.bodyText;
  const border = look.borderColor ?? theme.border;
  const lines = look.lines ?? 'rows';
  const soft = mix(text, body, 0.05);
  return {
    lines,
    headerLine: lines === 'header' || ((lines === 'rows' || lines === 'all') && (er || look.lines !== undefined || data.headerColor.toLowerCase() === body.toLowerCase())),
    outer: look.outer !== false,
    borderWidth: thickness(look.borderWidth),
    lineWidth: thickness(look.lineWidth),
    borderLine,
    border,
    line: look.lineColor ?? look.borderColor ?? theme.line ?? (er ? '#e5e7eb' : mix(border, body, 0.55)),
    radius: look.radius,
    padding: look.padding ?? 'normal',
    headerAlign: look.headerAlign ?? 'left',
    body,
    alt: look.altColor ?? (look.bodyColor || (!er && !theme.custom) ? soft : theme.bodyAlt),
    text,
    dim: mix(text, body, 0.48),
    on: isDark(body) ? '#86efac' : '#15803d',
  };
}

/** CSS variables and classes that draw it (see styles.css). */
export function paintStyle(p: TablePaint, own?: TableLook): { vars: Record<string, string>; className: string } {
  const [v, h] = PADDING_SIZE[p.padding];
  return {
    className: `lines-${p.lines}${p.headerLine ? ' head-line' : ''}`,
    vars: {
      '--box-bg': p.body,
      '--box-alt': p.alt,
      '--box-text': p.text,
      '--dim-text': p.dim,
      '--flag-on': p.on,
      '--outer': p.outer ? `${p.borderWidth}px ${p.borderLine} ${p.border}` : '0 solid transparent',
      '--outer-w': p.outer ? `${p.borderWidth}px` : '0px',
      '--line': `${p.lineWidth}px ${p.borderLine} ${p.line}`,
      '--cell-pad': `${v}em ${h}em`,
      '--head-align': p.headerAlign,
      ...(p.radius === undefined ? {} : { '--box-radius': `${p.radius}px` }),
      ...(own?.borderColor ? { '--sketch-color': own.borderColor } : {}),
    },
  };
}
