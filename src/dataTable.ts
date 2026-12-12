import { PADDING_SIZE, type TablePaint } from './tableLook';
import { TABLE_HEADER_COLOR, newId, type DataTableData, type DataTableNode } from './types';

/** A bigger paste is cut: the table is meant for documents, and every cell is an editable field. */
export const MAX_ROWS = 500;
export const MAX_COLUMNS = 40;

export const MONO_FONT = 'Consolas';
/** Widest a column gets before its text wraps, in pixels. */
export const DEFAULT_CELL_WIDTH = 320;

/** Lower case, without accents or spaces around. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const ON = new Set(['1', 'y', 's', 'si', 'yes', 'true', 'activo', 'activa', 'active', 'enabled']);
const OFF = new Set(['0', 'n', 'no', 'false', 'inactivo', 'inactiva', 'inactive', 'disabled']);

/** Reads an active/inactive value; '' when the text is something else. */
export function flagOf(value: string | undefined): 'on' | 'off' | '' {
  const text = plain(value ?? '');
  return ON.has(text) ? 'on' : OFF.has(text) ? 'off' : '';
}

/** Column that tells active rows from inactive ones, judging by its name and values; undefined when none does. */
export function guessFlagColumn(columns: string[], rows: string[][]): number | undefined {
  const found = columns.findIndex(
    (name, c) => /(^|_|\s)(activ[eoa]s?|enabled|habilitad[oa]|is_active)($|_|\s)/.test(plain(name)) && rows.some((r) => flagOf(r[c])) && rows.every((r) => !r[c]?.trim() || flagOf(r[c])),
  );
  return found < 0 ? undefined : found;
}

/** Makes every row as long as the header, and the header as long as the longest row. */
export function squared(columns: string[], rows: string[][]): { columns: string[]; rows: string[][] } {
  const width = Math.max(1, columns.length, ...rows.map((r) => r.length));
  const fill = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? '');
  return { columns: fill(columns), rows: rows.map(fill) };
}

const moved = <T>(list: T[], from: number, to: number): T[] => {
  const rest = list.filter((_, i) => i !== from);
  return [...rest.slice(0, to), list[from], ...rest.slice(to)];
};

export const moveRow = (data: DataTableData, from: number, to: number): DataTableData => ({ ...data, rows: moved(data.rows, from, to) });

/** Moves a column with its cells; the active/inactive column is still the same one afterwards. */
export function moveColumn(data: DataTableData, from: number, to: number): DataTableData {
  const order = moved(data.columns.map((_, i) => i), from, to);
  return {
    ...data,
    columns: order.map((i) => data.columns[i]),
    rows: data.rows.map((r) => order.map((i) => r[i])),
    flagColumn: data.flagColumn === undefined ? undefined : order.indexOf(data.flagColumn),
  };
}

export function newDataTable(position: { x: number; y: number }, patch: Partial<DataTableData> = {}): DataTableNode {
  return {
    id: newId('d'),
    type: 'dataTable',
    position,
    data: {
      title: '',
      columns: ['ID', 'NOMBRE', 'DESCRIPCIÓN', 'ACTIVO'],
      rows: [
        ['1', 'Ejemplo A', 'Doble clic para editar', '1'],
        ['2', 'Ejemplo B', 'Una fila inactiva', '0'],
      ],
      headerColor: TABLE_HEADER_COLOR,
      headerTextColor: '#ffffff',
      fontFamily: MONO_FONT,
      zebra: true,
      flagColumn: 3,
      ...patch,
    },
  };
}

/** Estimated column widths and row heights, for when the table has not been drawn (and for draw.io). */
export function dataTableLayout(data: DataTableData, fontSize: number, spacing = data.look?.padding ?? 'normal') {
  const charWidth = fontSize * 0.58;
  const [above, beside] = PADDING_SIZE[spacing];
  const padding = fontSize * beside * 2;
  const widest = data.cellWidth ?? DEFAULT_CELL_WIDTH;
  const linesOf = (text: string) => text.split('\n');
  const widths = data.columns.map((name, c) => {
    const longest = Math.max(1, name.length * 1.04, ...data.rows.flatMap((r) => linesOf(r[c] ?? '').map((l) => l.length)));
    return Math.ceil(Math.min(widest, longest * charWidth) + padding);
  });
  const heights = [data.columns, ...data.rows].map((row) => {
    const lines = Math.max(1, ...row.map((text) => linesOf(text).reduce((sum, l) => sum + Math.max(1, Math.ceil((l.length * charWidth) / widest)), 0)));
    return Math.ceil(lines * fontSize * 1.45 + fontSize * (above * 2 + 0.05));
  });
  const title = data.title ? Math.ceil(fontSize * 2.4) : 0;
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  return { widths, heights, title, width: sum(widths), height: sum(heights) + title };
}

/* ---------- Reading pasted text ---------- */

/** Splits text by a separator, respecting "quoted" values that may hold separators, quotes or line breaks. */
function splitDelimited(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === separator) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) rows.push([...row, cell]);
  return rows;
}

/** Output of SQL*Plus and similar: a line of dashes marks where each column starts and ends. */
function splitByDashes(lines: string[]): string[][] | null {
  const at = lines.findIndex((l, i) => i > 0 && /^\s*-{2,}(\s+-+)*\s*$/.test(l));
  if (at < 0) return null;
  const spans = [...lines[at].matchAll(/-+/g)].map((m) => m.index);
  const cut = (line: string) => spans.map((from, i) => line.slice(i ? from : 0, spans[i + 1]).trim());
  return [lines[at - 1], ...lines.slice(at + 1)].map(cut);
}

/** Reads a table copied from Excel, Word, a web page or a SQL tool, or written as CSV or Markdown. */
export function parseTable(text: string): { rows: string[][]; cut: boolean } {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^\n+|\s+$/g, '');
  const lines = clean.split('\n').filter((l) => l.trim());
  if (!lines.length) return { rows: [], cut: false };
  let rows: string[][];
  const dashed = clean.includes('\t') ? null : splitByDashes(lines);
  if (clean.includes('\t')) rows = splitDelimited(clean, '\t');
  else if (dashed) rows = dashed;
  else if (lines.every((l) => l.includes('|'))) {
    rows = lines
      .filter((l) => !/^[\s|:+-]+$/.test(l)) // the line under a Markdown header
      .map((l) =>
        l
          .trim()
          .replace(/^\||(?<!\\)\|$/g, '')
          .split(/(?<!\\)\|/)
          .map((c) => c.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n')),
      );
  } else {
    // The separator that cuts the most cells in the first line; commas inside quotes do not count.
    const first = lines[0].replace(/"[^"]*"/g, '');
    const separator = first.split(';').length > first.split(',').length ? ';' : ',';
    rows = splitDelimited(clean, separator);
  }
  rows = rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
  const cut = rows.length > MAX_ROWS + 1 || rows.some((r) => r.length > MAX_COLUMNS);
  return { rows: rows.slice(0, MAX_ROWS + 1).map((r) => r.slice(0, MAX_COLUMNS)), cut };
}

/** Text of a file. Excel saves CSV in the Windows encoding, not UTF-8, unless told otherwise. */
export function decodeText(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/* ---------- Copying to other programs ---------- */

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '<br>');

/** The table as HTML with its styles in each cell, which is what Word, Outlook and Google Docs keep when pasting. */
export function toHtml(data: DataTableData, diagramFont: string, paint?: TablePaint): string {
  const font = `font-family:${(data.fontFamily || diagramFont).replace(/[^\p{L}\p{N} _-]/gu, '')},monospace;font-size:9pt;`;
  const color = (value: string) => value.replace(/[^#\w]/g, '');
  const [above, beside] = PADDING_SIZE[paint?.padding ?? 'normal'];
  const space = `padding:${above * 8}pt ${Math.round(beside * 7.4)}pt;vertical-align:top;`;
  /** Borders of a cell (row 0 is the header). Set on each cell, because Word ignores the table's own border. */
  const borders = (r: number, c: number) => {
    if (!paint) return `border:1px solid #d5dbe3;${space}`;
    const outer = paint.outer ? `${paint.borderWidth}px ${paint.borderLine} ${color(paint.border)}` : 'none';
    const inner = `${paint.lineWidth}px ${paint.borderLine} ${color(paint.line)}`;
    const between = (r: number) => (r === 1 ? paint.headerLine : paint.lines === 'rows' || paint.lines === 'all');
    const columns = paint.lines === 'columns' || paint.lines === 'all';
    const last = data.rows.length;
    const sides = [
      r === 0 ? outer : between(r) ? inner : 'none',
      c === data.columns.length - 1 ? outer : columns ? inner : 'none',
      r === last ? outer : between(r + 1) ? inner : 'none',
      c === 0 ? outer : columns ? inner : 'none',
    ];
    return `${['top', 'right', 'bottom', 'left'].map((side, i) => `border-${side}:${sides[i]};`).join('')}${space}`;
  };
  const [body, alt, text, dim, on] = paint ? [paint.body, paint.alt, paint.text, paint.dim, paint.on].map(color) : ['#ffffff', '#f3f5f8', '#1f2937', '#94a3b8', '#15803d'];
  const head = data.columns
    .map((name, c) => `<th bgcolor="${color(data.headerColor)}" style="${borders(0, c)}text-align:${paint?.headerAlign ?? 'left'};${font}background:${color(data.headerColor)};color:${color(data.headerTextColor)};font-weight:bold">${escapeHtml(name)}</th>`)
    .join('');
  const rows = data.rows
    .map((row, r) => {
      const flag = data.flagColumn === undefined ? '' : flagOf(row[data.flagColumn]);
      const back = data.zebra && r % 2 === 0 ? alt : body;
      const cells = row.map((value, c) => {
        const look = flag === 'off' ? `color:${dim};font-style:italic` : flag === 'on' && c === data.flagColumn ? `color:${on};font-weight:bold` : `color:${text}`;
        return `<td bgcolor="${back}" style="${borders(r + 1, c)}text-align:left;${font}background:${back};${look}">${escapeHtml(value)}</td>`;
      });
      return `<tr>${cells.join('')}</tr>`;
    })
    .join('');
  const title = data.title ? `<p style="${font}font-weight:bold">${escapeHtml(data.title)}</p>` : '';
  return `${title}<table cellspacing="0" style="border-collapse:collapse"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** Tab-separated text, for Excel and plain text editors. */
export function toTsv(data: DataTableData): string {
  const cell = (text: string) => (/[\t\n"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text);
  return [data.columns, ...data.rows].map((r) => r.map(cell).join('\t')).join('\n');
}

export async function copyTable(data: DataTableData, diagramFont: string, paint?: TablePaint): Promise<void> {
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/html': new Blob([toHtml(data, diagramFont, paint)], { type: 'text/html' }),
      'text/plain': new Blob([toTsv(data)], { type: 'text/plain' }),
    }),
  ]);
}
