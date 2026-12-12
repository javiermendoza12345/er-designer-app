import { getBezierPath, getSmoothStepPath, getStraightPath, Position } from '@xyflow/react';
import { CONTAINER_SHAPES, LABEL_ABOVE, LABEL_OUTSIDE } from './diagramKinds';
import { orientLinks, tableSize } from './layout';
import type { AppEdge, AppNode, LinkPathKind } from './types';

export type Point = [x: number, y: number];
export type Rect = { left: number; top: number; right: number; bottom: number };
export type Side = 't' | 'r' | 'b' | 'l';

const SIDES: Side[] = ['t', 'r', 'b', 'l'];
export const POSITIONS: Record<Side, Position> = { t: Position.Top, r: Position.Right, b: Position.Bottom, l: Position.Left };

type PathParams = { sourceX: number; sourceY: number; targetX: number; targetY: number; sourcePosition: Position; targetPosition: Position };

/** SVG path of a link and the place of its text when it has none of its own. */
export function linkPath(kind: LinkPathKind, params: PathParams, rounded = false): [path: string, x: number, y: number] {
  const [path, x, y] = kind === 'straight' ? getStraightPath(params) : kind === 'curve' ? getBezierPath(params) : getSmoothStepPath({ ...params, offset: 24, borderRadius: rounded ? 16 : 6 });
  return [path, x, y];
}

/** The path as straight segments: the corners of a stepped line, or points along a curve. */
export function pathPoints(path: string): Point[] {
  const points: Point[] = [];
  for (const [, command, rest] of path.matchAll(/([MLQC])([^MLQC]*)/g)) {
    const n = (rest.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    if (command === 'C') {
      const [x0, y0] = points[points.length - 1];
      for (let i = 1; i <= 12; i++) {
        const t = i / 12;
        const at = (a: number, b: number, c: number, d: number) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;
        points.push([at(x0, n[0], n[2], n[4]), at(y0, n[1], n[3], n[5])]);
      }
    } else points.push([n[0], n[1]]); // For a rounded corner (Q), the corner itself.
  }
  return points;
}

/** The point at that fraction (0 to 1) of the length of the line. */
export function pointAt(points: Point[], fraction: number): Point {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let left = lengths.reduce((sum, l) => sum + l, 0) * fraction;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) {
      const t = left / lengths[i];
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t];
    }
    left -= lengths[i];
  }
  return points[points.length - 1];
}

export const overlap = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const within = (a: Rect, b: Rect) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
export const grow = (r: Rect, by: number): Rect => ({ left: r.left - by, top: r.top - by, right: r.right + by, bottom: r.bottom + by });

/** Whether a segment goes through a box (Liang-Barsky). */
function cuts([x1, y1]: Point, [x2, y2]: Point, r: Rect): boolean {
  let [from, to] = [0, 1];
  for (const [d, room] of [
    [x1 - x2, x1 - r.left],
    [x2 - x1, r.right - x1],
    [y1 - y2, y1 - r.top],
    [y2 - y1, r.bottom - y1],
  ]) {
    if (d === 0) {
      if (room <= 0) return false;
    } else if (d < 0) from = Math.max(from, room / d);
    else to = Math.min(to, room / d);
  }
  return from < to;
}
export const passes = (points: Point[], r: Rect) => points.some((p, i) => i > 0 && cuts(points[i - 1], p, r));

type Route = { points: Point[]; text?: Rect };
type Choice = Route & { cost: number; sourceHandle: Side; targetHandle: Side; textAt?: number };

/** What each defect costs: a line is only sent another way when that is clearly better. */
const COST = { box: 100, boxText: 40, text: 60, struck: 30, title: 25, border: 10, frame: 5, arrow: 12, cross: 3, change: 6 };
const BAD = 9;
const TEXT_PLACES = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];

/**
 * Connects the links on the sides that face each other, as `orientLinks`. When that way a line goes behind
 * another element, or its text falls on something, it looks for other sides or another place for the text.
 * With `only`, just the links touching those elements are changed.
 */
export function routeLinks(nodes: AppNode[], edges: AppEdge[], fontSize: number, only?: Set<string>): AppEdge[] {
  const oriented = orientLinks(nodes, edges, fontSize, only);
  const boxes = new Map<string, Rect>();
  const texts: Rect[] = [];
  const frames: { id: string; box: Rect; title: Rect }[] = [];
  const topics = new Set<string>();
  for (const n of nodes) {
    const size = tableSize(n, fontSize);
    const box = { left: n.position.x, top: n.position.y, right: n.position.x + size.width, bottom: n.position.y + size.height };
    if (n.type === 'shape') {
      const { shape, label } = n.data;
      const letters = n.data.fontSize || fontSize;
      const width = Math.max(...label.split('\n').map((l) => l.length)) * letters * 0.55;
      if (CONTAINER_SHAPES.has(shape)) {
        // Lanes cover the whole diagram: crossing them is normal.
        if (shape !== 'lane') frames.push({ id: n.id, box, title: { left: box.left, top: box.top, right: shape === 'composite' ? box.right : Math.min(box.right, box.left + width * 1.15 + 20), bottom: box.top + letters * 2.5 } });
        continue;
      }
      if (shape === 'topic' || shape === 'mindroot') topics.add(n.id);
      if (LABEL_OUTSIDE.has(shape) && label.trim()) {
        const height = label.split('\n').length * letters * 1.3;
        const middle = (box.left + box.right) / 2;
        const top = LABEL_ABOVE.has(shape) ? box.top - height - 2 : box.bottom + 2;
        texts.push({ left: middle - width / 2, right: middle + width / 2, top, bottom: top + height });
      }
    }
    boxes.set(n.id, box);
  }

  const routes = new Map<string, Route>();
  const letters = fontSize * 0.9;

  const trace = (e: AppEdge & { type: 'link' }, sourceHandle: Side, targetHandle: Side) => {
    const end = (id: string, side: Side): Point => {
      const b = boxes.get(id)!;
      return [side === 'l' ? b.left : side === 'r' ? b.right : (b.left + b.right) / 2, side === 't' ? b.top : side === 'b' ? b.bottom : (b.top + b.bottom) / 2];
    };
    const [sourceX, sourceY] = end(e.source, sourceHandle);
    const [targetX, targetY] = end(e.target, targetHandle);
    const [path, x, y] = linkPath(e.data?.path ?? 'step', { sourceX, sourceY, targetX, targetY, sourcePosition: POSITIONS[sourceHandle], targetPosition: POSITIONS[targetHandle] });
    return { points: pathPoints(path), middle: [x, y] as Point };
  };

  /** The cost of a route with its best place for the text; stops early once it is worse than `limit`. */
  const judge = (e: AppEdge & { type: 'link' }, sourceHandle: Side, targetHandle: Side, limit: number): Choice | null => {
    const { points, middle } = trace(e, sourceHandle, targetHandle);
    const others = [...routes].flatMap(([id, r]) => (id === e.id ? [] : [r]));
    let cost = 0;
    for (const [id, box] of boxes) if (passes(points, grow(box, id === e.source || id === e.target ? -0.5 : 4))) cost += COST.box;
    if (cost >= limit) return null;
    for (const box of texts) if (passes(points, box)) cost += COST.boxText;
    for (const f of frames) {
      if (f.id === e.source || f.id === e.target) continue;
      if (passes(points, f.title)) cost += COST.title;
      const inside = (id: string) => within(boxes.get(id)!, f.box);
      if (passes(points, f.box) && !inside(e.source) && !inside(e.target)) cost += COST.frame;
    }
    for (let i = 1; i < points.length; i++) cost += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) / 200;
    for (const r of others) {
      if (r.text && passes(points, r.text)) cost += COST.struck;
      if (r.points.some((p, i) => i > 0 && passes(points, grow({ left: Math.min(p[0], r.points[i - 1][0]), right: Math.max(p[0], r.points[i - 1][0]), top: Math.min(p[1], r.points[i - 1][1]), bottom: Math.max(p[1], r.points[i - 1][1]) }, 1)))) cost += COST.cross;
    }
    const label = e.data?.label.trim();
    if (!label) return cost < limit ? { cost, points, sourceHandle, targetHandle } : null;

    const half = [(label.length * letters * 0.55) / 2 + 3, letters * 0.6 + 2];
    const ends = [e.data?.startMarker !== 'none' && points[0], e.data?.endMarker !== 'none' && points[points.length - 1]];
    let best: Choice | null = null;
    for (const at of [undefined, ...TEXT_PLACES]) {
      const [x, y] = at === undefined ? middle : pointAt(points, at);
      const text = { left: x - half[0], right: x + half[0], top: y - half[1], bottom: y + half[1] };
      let total = cost + (at === undefined ? 0 : 1 + Math.abs(at - 0.5) * 6);
      for (const box of boxes.values()) if (overlap(text, box)) total += COST.text;
      for (const box of texts) if (overlap(text, box)) total += COST.text;
      for (const f of frames) {
        if (overlap(text, f.title)) total += COST.title;
        else if (overlap(text, f.box) && !within(text, f.box)) total += COST.border;
      }
      for (const r of others) {
        if (r.text && overlap(text, r.text)) total += COST.text;
        if (passes(r.points, text)) total += COST.struck;
      }
      for (const p of ends) if (p && overlap(text, grow({ left: p[0], right: p[0], top: p[1], bottom: p[1] }, 12))) total += COST.arrow;
      if (total < (best?.cost ?? limit)) best = { cost: total, points, text, sourceHandle, targetHandle, textAt: at };
    }
    return best;
  };

  const isSide = (h: unknown): h is Side => SIDES.includes(h as Side);
  const links = oriented.filter(
    (e): e is AppEdge & { type: 'link' } => e.type === 'link' && e.source !== e.target && boxes.has(e.source) && boxes.has(e.target) && isSide(e.sourceHandle) && isSide(e.targetHandle),
  );
  for (const e of links) {
    const { points, middle: [x, y] } = trace(e, e.sourceHandle as Side, e.targetHandle as Side);
    const label = e.data?.label.trim();
    const [w, h] = [((label?.length ?? 0) * letters * 0.55) / 2 + 3, letters * 0.6 + 2];
    routes.set(e.id, { points, text: label ? { left: x - w, right: x + w, top: y - h, bottom: y + h } : undefined });
  }

  const chosen = new Map<string, Choice>();
  // The second round takes into account where the other lines ended up.
  for (let round = 0; round < 2; round++) {
    for (const e of links) {
      if (only && !only.has(e.source) && !only.has(e.target)) continue;
      const [a, b] = [e.sourceHandle as Side, e.targetHandle as Side];
      let best = judge(e, a, b, Infinity)!;
      const length = best.points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - best.points[i][0], p[1] - best.points[i][1]), 0);
      if (best.cost - length / 200 > BAD && !(topics.has(e.source) && topics.has(e.target))) {
        for (const s of SIDES) {
          for (const t of SIDES) {
            if (s === a && t === b) continue;
            const other = judge(e, s, t, best.cost - COST.change);
            if (other) best = { ...other, cost: other.cost + COST.change };
          }
        }
      }
      chosen.set(e.id, best);
      routes.set(e.id, best);
    }
  }

  let changed = false;
  const next = edges.map((old, i): AppEdge => {
    const e = oriented[i];
    const c = chosen.get(e.id);
    if (!c || e.type !== 'link' || !e.data) {
      changed ||= e !== old;
      return e;
    }
    // Keep the same object when the line stays as it was, to avoid needless re-renders.
    if (c.sourceHandle === old.sourceHandle && c.targetHandle === old.targetHandle && c.textAt === e.data.textAt) return old;
    changed = true;
    const { textAt: _, ...data } = e.data;
    return { ...e, sourceHandle: c.sourceHandle, targetHandle: c.targetHandle, data: c.textAt === undefined ? data : { ...data, textAt: c.textAt } };
  });
  return changed ? next : edges;
}
