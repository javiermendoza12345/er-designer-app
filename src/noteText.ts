import { isColor } from './tableLook';
import type { NoteBlock, NoteRun, ShapeData } from './types';

/** Letter sizes, as times the size of the note. */
export const NOTE_SIZES: [factor: number, label: string][] = [
  [0.8, 'Pequeño'],
  [1, 'Normal'],
  [1.4, 'Grande'],
  [2, 'Muy grande'],
  [2.8, 'Enorme'],
];
const MAX_LEVEL = 5;

const FLAGS = ['bold', 'italic', 'underline', 'strike'] as const;

/** A run with only what it has, always in the same order: that way the same text is always saved the same. */
function cleanRun(v: unknown): NoteRun | null {
  const r = v as Record<string, unknown> | null;
  if (!r || typeof r !== 'object' || typeof r.text !== 'string' || !r.text) return null;
  const run: NoteRun = { text: r.text };
  for (const key of FLAGS) if (r[key] === true) run[key] = true;
  if (isColor(r.color)) run.color = r.color.toLowerCase();
  if (isColor(r.mark)) run.mark = r.mark.toLowerCase();
  if (r.size !== 1 && NOTE_SIZES.some(([factor]) => factor === r.size)) run.size = r.size as number;
  return run;
}

const sameLook = (a: NoteRun, b: NoteRun) => JSON.stringify({ ...a, text: '' }) === JSON.stringify({ ...b, text: '' });

/** Formatted text from a file or from the editor, with only valid values. */
export function cleanBlocks(value: unknown): NoteBlock[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((b): NoteBlock[] => {
    if (!b || typeof b !== 'object' || !Array.isArray(b.runs)) return [];
    const runs: NoteRun[] = [];
    for (const item of b.runs) {
      const run = cleanRun(item);
      const last = runs.at(-1);
      if (run && last && sameLook(run, last)) last.text += run.text;
      else if (run) runs.push(run);
    }
    const block: NoteBlock = { runs };
    if (b.list === 'bullet' || b.list === 'number') block.list = b.list;
    if (Number.isInteger(b.level) && b.level >= 0) block.level = Math.min(MAX_LEVEL, b.level);
    if (block.list) block.level ??= 0;
    return [block];
  });
}

export const plainText = (blocks: NoteBlock[]) => blocks.map((b) => b.runs.map((r) => r.text).join('')).join('\n');

export const isFormatted = (blocks: NoteBlock[]) => blocks.some((b) => b.list || b.level !== undefined || b.runs.some((r) => Object.keys(r).length > 1));

/* Plain text may also carry its format as marks: **bold**, __underline__ and lines that start with "* " or "- ". */
const ITEM = /^(\s*)[*•-]\s+(.*)$/;
// The marks must touch the text, and `__` is not one inside a name such as TX__TYPE.
const MARKED = /\*\*(?=\S)(.+?)(?<=\S)\*\*|(?<!\w)__(?=\S)(.+?)(?<=\S)__(?!\w)/;

function parseRuns(text: string, look: Omit<NoteRun, 'text'> = {}): NoteRun[] {
  const found = MARKED.exec(text);
  if (!found) return text ? [{ text, ...look }] : [];
  return [
    ...parseRuns(text.slice(0, found.index), look),
    ...parseRuns(found[1] ?? found[2], { ...look, ...(found[1] === undefined ? { underline: true } : { bold: true }) }),
    ...parseRuns(text.slice(found.index + found[0].length), look),
  ];
}

export const fromMarks = (text: string): NoteBlock[] =>
  cleanBlocks(
    text.split(/\r?\n/).map((line) => {
      const item = ITEM.exec(line);
      return item ? { list: 'bullet', level: Math.floor(item[1].length / 2), runs: parseRuns(item[2]) } : { runs: parseRuns(line) };
    }),
  );

type NoteData = Pick<ShapeData, 'label' | 'rich'>;

/** The text of a note with its format. The plain `label` wins if something else changed it. */
export const noteBlocks = ({ label, rich }: NoteData): NoteBlock[] => (rich && plainText(rich) === label ? rich : fromMarks(label));

/** What to keep in the note for this text. */
export function noteData(value: NoteBlock[]): NoteData {
  const blocks = cleanBlocks(value);
  const label = plainText(blocks);
  return { label, rich: JSON.stringify(fromMarks(label)) === JSON.stringify(blocks) ? undefined : blocks };
}

export const plainNote = (data: NoteData) => plainText(noteBlocks(data));

/** The bullet or number of each block; '' without one. Numbers start again when something else comes between. */
export function markers(blocks: NoteBlock[]): string[] {
  const counts: number[] = [];
  return blocks.map((b) => {
    const level = b.level ?? -1;
    counts.length = Math.min(counts.length, level + 1);
    // A line without a marker inside a list belongs to the item above.
    if (!b.list) return '';
    for (let i = counts.length; i <= level; i++) counts[i] = 0;
    counts[level] = b.list === 'number' ? counts[level] + 1 : 0;
    return b.list === 'number' ? `${counts[level]}.` : level % 2 ? '◦' : '•';
  });
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** One run as HTML; `size` gives the CSS of a letter size. */
function runHtml(r: NoteRun, size: (factor: number) => string): string {
  const lines = [r.underline && 'underline', r.strike && 'line-through'].filter(Boolean).join(' ');
  const css = [
    r.bold && 'font-weight:700',
    r.italic && 'font-style:italic',
    lines && `text-decoration:${lines}`,
    r.color && `color:${r.color}`,
    r.mark && `background-color:${r.mark}`,
    r.size && `font-size:${size(r.size)}`,
  ].filter(Boolean);
  return css.length ? `<span style="${css.join(';')}">${escapeHtml(r.text)}</span>` : escapeHtml(r.text);
}

/** The text as the HTML of the editor: real lists, so the browser's own editing works on them. */
export function editorHtml(blocks: NoteBlock[]): string {
  let html = '';
  const open: string[] = []; // tags of the lists that are open
  let inItem = false;
  const runs = (b: NoteBlock) => b.runs.map((r) => runHtml(r, (f) => `calc(var(--note-size) * ${f})`)).join('') || '<br>';
  const closeTo = (depth: number) => {
    if (inItem) html += '</li>';
    inItem = false;
    while (open.length > depth) html += `</${open.pop()}>`;
  };
  for (const b of blocks) {
    if (!b.list) {
      if (b.level !== undefined && inItem) {
        html += `<br>${runs(b)}`;
        continue;
      }
      closeTo(0);
      html += `<div>${runs(b)}</div>`;
      continue;
    }
    const tag = b.list === 'number' ? 'ol' : 'ul';
    const depth = (b.level ?? 0) + 1;
    closeTo(depth);
    if (open.length === depth && open[depth - 1] !== tag) closeTo(depth - 1);
    while (open.length < depth) {
      html += `<${tag}>`;
      open.push(tag);
    }
    html += `<li>${runs(b)}`;
    inItem = true;
  }
  closeTo(0);
  return html || '<div><br></div>';
}

/** The text as the HTML of a draw.io label, for letters of `fontSize` pixels. */
export function labelHtml(blocks: NoteBlock[], fontSize: number): string {
  const marks = markers(blocks);
  return blocks
    .map((b, i) => {
      const inner = b.runs.map((r) => runHtml(r, (f) => `${Math.round(fontSize * f)}px`)).join('');
      if (b.level === undefined) return `<div>${inner || '<br>'}</div>`;
      return `<div style="padding-left:${(b.level + 1) * 14}px;text-indent:${marks[i] ? -12 : 0}px">${marks[i] ? `${marks[i]}&nbsp;` : ''}${inner}</div>`;
    })
    .join('');
}
