import { NOTE_SIZES, cleanBlocks } from './noteText';
import type { NoteBlock, NoteRun } from './types';

type Look = Omit<NoteRun, 'text'>;
/** What the note's own text looks like: runs with the same color or size do not need to say so. */
export type Base = { color: string; fill: string; size: number };

const BLOCKS = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'TABLE', 'TBODY', 'THEAD', 'TR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const SKIP = new Set(['STYLE', 'SCRIPT', 'HEAD', 'TITLE', 'META', 'LINK', 'TEMPLATE', 'NOSCRIPT']);
/** Sizes the browser writes for its `fontSize` command. */
const KEYWORDS: Record<string, number> = { 'x-small': 0.8, small: 0.8, medium: 1, large: 1.4, 'x-large': 1.4, 'xx-large': 2, 'xxx-large': 2.8, '-webkit-xxx-large': 2.8 };

const nearest = (factor: number) => NOTE_SIZES.reduce((best, [f]) => (Math.abs(f - factor) < Math.abs(best - factor) ? f : best), 1);

/** #rrggbb from what the browser gives (`rgb(…)` or hex); '' when transparent or not understood. */
function toHex(value: string): string {
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) return `#${[...v.slice(1)].map((c) => c + c).join('')}`;
  const rgb = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+)%?)?\s*\)$/.exec(v);
  if (!rgb || (rgb[4] !== undefined && Number(rgb[4]) === 0)) return '';
  return `#${rgb.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}`;
}

function sizeOf(value: string, base: Base): number | undefined {
  const own = /--note-size\)\s*\*\s*([\d.]+)/.exec(value) ?? /([\d.]+)\s*\*\s*var\(--note-size/.exec(value);
  if (own) return nearest(Number(own[1]));
  if (value in KEYWORDS) return KEYWORDS[value];
  const px = /^([\d.]+)(px|pt)$/.exec(value);
  return px ? nearest((Number(px[1]) * (px[2] === 'pt' ? 4 / 3 : 1)) / base.size) : undefined;
}

function lookOf(el: HTMLElement, from: Look, base: Base): Look {
  const look = { ...from };
  const { tagName: tag, style } = el;
  if (tag === 'B' || tag === 'STRONG' || /^H[1-6]$/.test(tag)) look.bold = true;
  if (tag === 'I' || tag === 'EM') look.italic = true;
  if (tag === 'U') look.underline = true;
  if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') look.strike = true;
  if (style.fontWeight) look.bold = style.fontWeight === 'bold' || Number(style.fontWeight) >= 600;
  if (style.fontStyle) look.italic = style.fontStyle === 'italic';
  const line = style.textDecorationLine || style.textDecoration;
  if (line.includes('underline')) look.underline = true;
  if (line.includes('line-through')) look.strike = true;
  const color = toHex(style.color || el.getAttribute('color') || '');
  if (color) look.color = color === base.color.toLowerCase() ? undefined : color;
  if (style.backgroundColor) {
    const mark = toHex(style.backgroundColor);
    look.mark = !mark || mark === base.fill.toLowerCase() ? undefined : mark;
  }
  const size = style.fontSize && sizeOf(style.fontSize, base);
  if (size) look.size = size;
  return look;
}

/**
 * Reads formatted text from the page: the editor's content or something pasted from another program.
 * Only letters and known formats are taken; `pasted` joins line breaks that are only in the HTML source.
 */
export function readBlocks(root: Node, base: Base, pasted = false): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  let current: NoteBlock | null = null;
  /** The list item that has not got its line yet. */
  let item: Pick<NoteBlock, 'list' | 'level'> | null = null;
  let depth = 0;

  const open = (): NoteBlock => {
    if (!current) {
      current = { ...(item ?? (depth ? { level: depth - 1 } : {})), runs: [] };
      item = null;
      blocks.push(current);
    }
    return current;
  };
  const close = () => {
    current = null;
  };

  const readText = (value: string, look: Look) => {
    let text = value.replace(/[​﻿]/g, '');
    if (pasted) {
      text = text.replace(/[ \t\r\n]+/g, ' ');
      if (!current) text = text.replace(/^ /, '');
    }
    text
      .replace(/ /g, ' ')
      .split(/\r?\n/)
      .forEach((part, i) => {
        if (i) {
          open();
          close();
        }
        if (part) open().runs.push({ text: part, ...look });
      });
  };

  const visit = (node: Node, from: Look, list: NoteBlock['list']) => {
    if (node.nodeType === 3) {
      readText(node.nodeValue ?? '', from);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    const tag = el.tagName;
    if (SKIP.has(tag)) return;
    if (tag === 'BR') {
      open();
      close();
      return;
    }
    // The root is the note itself: its own colors are the base, not a format.
    const look = node === root ? from : lookOf(el, from, base);
    const visitAll = (inside: NoteBlock['list']) => el.childNodes.forEach((child) => visit(child, look, inside));
    const block = BLOCKS.has(tag);
    if (block) close();
    if (tag === 'UL' || tag === 'OL') {
      depth++;
      visitAll(tag === 'OL' ? 'number' : 'bullet');
      depth--;
    } else if (tag === 'LI') {
      const waiting: typeof item = { list: list ?? 'bullet', level: Math.max(0, depth - 1) };
      item = waiting;
      visitAll(list);
      if (item === waiting) open(); // an empty item
      item = null;
    } else {
      visitAll(list);
      if ((tag === 'TD' || tag === 'TH') && current) open().runs.push({ text: '  ' });
    }
    if (block) close();
  };
  visit(root, {}, undefined);
  return cleanBlocks(blocks);
}
