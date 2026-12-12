import type { CSSProperties } from 'react';
import { CONTAINER_SHAPES, SHAPE_DEFAULTS } from './diagramKinds';
import { isColor } from './tableLook';
import { themeNode } from './themes';
import type { AppNode, Format, ShapeData, Theme } from './types';

export const MAX_STROKE = 10;
export const FONT_SIZES: [min: number, max: number] = [6, 72];

const FLAGS = ['shadow', 'bold', 'italic', 'underline', 'noFill', 'noStroke', 'flipH', 'flipV', 'keepRatio', 'locked'] as const;
/** What belongs to one element and is not part of its style. */
const OWN = ['rotation', 'flipH', 'flipV', 'keepRatio', 'locked', 'group', 'minWidth'] as const;

const within = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : undefined);

/** Only the valid fields that change something; undefined when nothing is left. */
export function cleanFormat(value: unknown): Format | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const v = value as Record<string, unknown>;
  const f: Format = {};
  for (const key of FLAGS) if (v[key] === true) f[key] = true;
  const opacity = within(v.opacity, 10, 100);
  if (opacity !== undefined && opacity < 100) f.opacity = opacity;
  const rotation = within(v.rotation, -3600, 3600);
  if (rotation !== undefined && rotation % 360) f.rotation = ((rotation % 360) + 360) % 360;
  const strokeWidth = within(v.strokeWidth, 1, MAX_STROKE);
  if (strokeWidth !== undefined) f.strokeWidth = strokeWidth;
  const padding = within(v.padding, 0, 60);
  if (padding) f.padding = padding;
  const minWidth = within(v.minWidth, 40, 3000);
  if (minWidth !== undefined) f.minWidth = minWidth;
  if (v.strokeStyle === 'dashed' || v.strokeStyle === 'dotted') f.strokeStyle = v.strokeStyle;
  if (isColor(v.gradient)) f.gradient = v.gradient;
  if (v.align === 'left' || v.align === 'center' || v.align === 'right') f.align = v.align;
  if (v.valign === 'top' || v.valign === 'middle' || v.valign === 'bottom') f.valign = v.valign;
  if (typeof v.group === 'string' && v.group) f.group = v.group.slice(0, 60);
  return Object.keys(f).length ? f : undefined;
}

export const validFontSize = (v: unknown) => within(v, ...FONT_SIZES) || undefined;

/** The element with those changes in its format. */
export function withFormat<N extends AppNode>(node: N, patch: Format): N {
  const { format: old, ...data } = node.data;
  const format = cleanFormat({ ...old, ...patch });
  return { ...node, data: format ? { ...data, format } : data } as N;
}

export const isLocked = (n: AppNode) => !!n.data.format?.locked;
export const canRotate = (n: AppNode) => n.type === 'shape' && !CONTAINER_SHAPES.has(n.data.shape);

/* ---------- On the canvas ---------- */

const shown = new WeakMap<AppNode, AppNode>();

/** The element as React Flow draws it: what all types have in common goes on its wrapper. Kept, so nothing is drawn twice. */
export function displayNode(node: AppNode): AppNode {
  const { format: f, fontSize } = node.data;
  if (!f && !fontSize) return node;
  const known = shown.get(node);
  if (known) return known;
  const style = {
    ...(fontSize ? { '--er-font-size': `${fontSize}px` } : {}),
    ...(f?.opacity ? { opacity: f.opacity / 100 } : {}),
    ...(f?.bold ? { fontWeight: 700 } : {}),
    ...(f?.italic ? { fontStyle: 'italic' } : {}),
    // Not a fixed width: the content always fits.
    ...(f?.minWidth && (node.type === 'umlClass' || (node.type === 'table' && !node.data.collapsed)) ? { minWidth: f.minWidth } : {}),
  } as CSSProperties;
  const className = [f?.shadow && 'with-shadow', f?.underline && 'with-underline', f?.locked && 'is-locked'].filter(Boolean).join(' ');
  const result = { ...node, style, className, ...(f?.locked ? { draggable: false, deletable: false } : {}) } as AppNode;
  shown.set(node, result);
  return result;
}

const ALIGN = { left: 'flex-start', center: 'center', right: 'flex-end' };
const VALIGN = { top: 'flex-start', middle: 'safe center', bottom: 'safe flex-end' };

/** Alignment and space of the text inside a shape. */
export function labelStyle(f: Format | undefined): CSSProperties {
  return {
    ...(f?.align ? { textAlign: f.align, justifyContent: ALIGN[f.align] } : {}),
    ...(f?.valign ? { alignItems: VALIGN[f.valign] } : {}),
    ...(f?.padding ? { padding: f.padding } : {}),
  };
}

export const dashOf = (f: Format | undefined): string | undefined => {
  const w = f?.strokeWidth ?? 1.5;
  return f?.strokeStyle === 'dashed' ? `${w * 4} ${w * 2.5}` : f?.strokeStyle === 'dotted' ? `${w} ${w * 2}` : undefined;
};

/** Where a connection point goes when its shape is rotated: its place and the side it looks to. */
export function rotatedSide(side: 't' | 'r' | 'b' | 'l', w: number, h: number, degrees: number): { x: number; y: number; side: 't' | 'r' | 'b' | 'l' } {
  const [dx, dy] = { t: [0, -h / 2], r: [w / 2, 0], b: [0, h / 2], l: [-w / 2, 0] }[side];
  const a = (degrees * Math.PI) / 180;
  const order = ['t', 'r', 'b', 'l'] as const;
  return {
    x: w / 2 + dx * Math.cos(a) - dy * Math.sin(a),
    y: h / 2 + dx * Math.sin(a) + dy * Math.cos(a),
    side: order[(order.indexOf(side) + Math.round(degrees / 90)) % 4],
  };
}

/** Space a box takes when it is rotated around its center. */
export function rotatedBox(box: { x: number; y: number; width: number; height: number }, degrees = 0) {
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  const width = box.width * c + box.height * s;
  const height = box.width * s + box.height * c;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

/* ---------- Copying a style to other elements ---------- */

const COLORS: Record<string, readonly string[]> = {
  shape: ['fill', 'stroke', 'textColor'],
  lifeline: ['fill', 'stroke', 'textColor'],
  table: ['headerColor', 'headerTextColor', 'look'],
  dataTable: ['headerColor', 'headerTextColor', 'look'],
  umlClass: ['headerColor', 'headerTextColor'],
  gantt: ['headerColor', 'headerTextColor', 'barColor'],
};

export type CopiedStyle = { colors: Record<string, unknown>; fontFamily: string; fontSize?: number; format: Format };

export function styleOf(node: AppNode): CopiedStyle {
  const data = node.data as Record<string, unknown>;
  const format = Object.fromEntries(Object.entries(node.data.format ?? {}).filter(([k]) => !(OWN as readonly string[]).includes(k)));
  return {
    colors: Object.fromEntries(COLORS[node.type ?? 'shape'].map((k) => [k, data[k]])),
    fontFamily: node.data.fontFamily,
    fontSize: node.data.fontSize,
    format,
  };
}

/** Gives the element that style. Its text, place, rotation and lock stay. */
export function applyStyle<N extends AppNode>(node: N, style: CopiedStyle): N {
  const own = Object.fromEntries(Object.entries(node.data.format ?? {}).filter(([k]) => (OWN as readonly string[]).includes(k)));
  const keys = COLORS[node.type ?? 'shape'].filter((k) => k in style.colors);
  const { format: _, fontSize: __, ...data } = node.data as ShapeData & Record<string, unknown>;
  for (const key of keys) {
    if (style.colors[key] === undefined) delete data[key];
    else Object.assign(data, { [key]: style.colors[key] });
  }
  const next = { ...data, fontFamily: style.fontFamily, ...(style.fontSize ? { fontSize: style.fontSize } : {}) };
  return withFormat({ ...node, data: next } as unknown as N, { ...own, ...style.format });
}

/** Back to the look the diagram's theme gives. */
export function resetStyle<N extends AppNode>(node: N, theme: Theme): N {
  const plain = applyStyle(node, { colors: 'look' in node.data ? { look: undefined } : {}, fontFamily: '', format: (node.type === 'shape' && SHAPE_DEFAULTS[node.data.shape]?.format) || {} });
  return themeNode(plain, theme);
}

/** The whole groups of the elements in `ids`. */
export function withGroups(nodes: AppNode[], ids: Set<string>): Set<string> {
  const groups = new Set(nodes.filter((n) => ids.has(n.id)).map((n) => n.data.format?.group).filter(Boolean));
  return new Set(nodes.filter((n) => ids.has(n.id) || (n.data.format?.group && groups.has(n.data.format.group))).map((n) => n.id));
}

/** Own color and thickness of a line, as CSS variables. */
export function lineVars(data: { color?: string; width?: number } | undefined): CSSProperties | undefined {
  if (!data?.color && !data?.width) return undefined;
  return { ...(data.color ? { '--edge-color': data.color, '--edge-own': data.color } : {}), ...(data.width ? { '--edge-width': String(data.width) } : {}) } as CSSProperties;
}

/** Drops a wrong color or thickness read from a file. */
export function cleanLine<D extends { color?: string; width?: number }>(data: D): D {
  const next = { ...data };
  if (!isColor(next.color)) delete next.color;
  if (within(next.width, 1, MAX_STROKE) !== next.width || next.width === undefined) delete next.width;
  return next;
}


/** Changes the colors or the font, only where the element has them. */
export function patchStyle<N extends AppNode>(node: N, patch: Record<string, unknown>): N {
  const keys = [...COLORS[node.type ?? 'shape'], 'fontFamily', 'fontSize'];
  const data = { ...node.data } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch)) {
    if (!keys.includes(key)) continue;
    if (value === undefined) delete data[key];
    else data[key] = value;
  }
  return { ...node, data } as unknown as N;
}

/** The element without what `displayNode` adds, for changes that come back from the canvas. */
export function plainNode(node: AppNode): AppNode {
  const { style: _, className: __, draggable: ___, deletable: ____, ...rest } = node;
  return rest as AppNode;
}
