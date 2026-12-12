/**
 * Where the texts go when their usual place is taken: the ones of the relations between tables and the
 * titles of the frames. It is worked out when drawing, so it also holds while something is being moved.
 */
import { CONTAINER_SHAPES } from './diagramKinds';
import { frameTitleWidth, tableSize } from './layout';
import { grow, linkPath, overlap, passes, pathPoints, pointAt, POSITIONS, type Point, type Rect, type Side } from './routes';
import type { AppEdge, AppNode } from './types';

/** A line as it is drawn; `text` is the size of its text, when it has one. */
export type DrawnLine = { id: string; points: Point[]; middle: Point; text?: { width: number; height: number } };

/** What each defect costs. Being covered by a table is the worst: the text cannot be read. */
const COST = { box: 1000, text: 60, struck: 30, end: 20, beside: 1.5 };
/** Fractions of the line to try, from the middle outwards. */
const PLACES = Array.from({ length: 17 }, (_, i) => 0.1 + i * 0.05)
  .map((place) => ({ place, extra: 1 + Math.abs(place - 0.5) * 6 }))
  .sort((a, b) => a.extra - b.extra);
/** Room next to each table for the cardinality symbols. */
const END = { along: 30, across: 8 };

const around = (points: Point[]): Rect => ({
  left: Math.min(...points.map((p) => p[0])),
  right: Math.max(...points.map((p) => p[0])),
  top: Math.min(...points.map((p) => p[1])),
  bottom: Math.max(...points.map((p) => p[1])),
});
const rectAt = ([x, y]: Point, width: number, height: number): Rect => ({ left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 });

/** The center of the text of each line that cannot have it in the middle. `boxes` are drawn over the lines. */
export function placeTexts(lines: DrawnLine[], boxes: Rect[]): Map<string, Point> {
  const places = new Map<string, Point>();
  const ends = lines.flatMap(({ points }) =>
    [points[0], points[points.length - 1]].map(([x, y], i): Rect => {
      const inwards = i === 0 ? points[1] : points[points.length - 2];
      const to = x + (Math.sign(inwards[0] - x) || 1) * END.along;
      return { left: Math.min(x, to), right: Math.max(x, to), top: y - END.across, bottom: y + END.across };
    }),
  );
  const areas = lines.map((l) => around(l.points));
  // Their segments go across or down, so the box around each one is the segment itself.
  const segments = lines.map(({ points }) => points.slice(1).map((p, i) => around([points[i], p])));
  const taken: Rect[] = [];
  lines.forEach((line, index) => {
    if (!line.text) return;
    const { width, height } = line.text;
    // Only what is near this line can be in the way.
    const reach = grow(areas[index], width + 8);
    const isNear = (r: Rect) => overlap(r, reach);
    const near = boxes.filter(isNear);
    const texts = taken.filter(isNear);
    const marks = ends.filter(isNear);
    const others = segments.map((own, i) => (i === index ? [] : own.filter(isNear))).filter((own) => own.length);
    /** Stops counting at `limit`: it is already no better. */
    const judge = (center: Point, extra: number, limit: number) => {
      const rect = rectAt(center, width, height);
      let cost = extra;
      const count = (rects: Rect[], each: number) => {
        for (const r of rects) if (cost < limit && overlap(rect, r)) cost += each;
      };
      count(near, COST.box);
      count(texts, COST.text);
      count(marks, COST.end);
      for (const own of others) {
        if (cost >= limit) break;
        if (own.some((r) => overlap(rect, r))) cost += COST.struck;
      }
      return cost;
    };
    let best = { at: line.middle, cost: judge(line.middle, 0, Infinity) };
    if (best.cost > 0) {
      const side = width / 2 + 5;
      for (const { place, extra } of PLACES) {
        if (extra >= best.cost) break; // the next ones are farther from the middle
        const [x, y] = pointAt(line.points, place);
        // Beside the line too: next to a table there is no room for the text to be over a vertical line.
        for (const dx of [0, -side, side]) {
          const cost = judge([x + dx, y], extra + (dx ? COST.beside : 0), best.cost);
          if (cost < best.cost) best = { at: [x + dx, y], cost };
        }
      }
    }
    taken.push(rectAt(best.at, width, height));
    if (best.at !== line.middle) places.set(line.id, best.at);
  });
  return places;
}

/** Room for the title of a frame, from its left and right borders, when a line goes through its usual place. */
export type TitlePlace = { left: number; right: number; lines: number };

const TITLE_HEIGHT = 30;
const MIN_TITLE = 60;

export function titlePlaces(nodes: AppNode[], edges: AppEdge[], fontSize: number): Map<string, TitlePlace> {
  const places = new Map<string, TitlePlace>();
  const frames = nodes.filter((n) => n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape) && n.data.shape !== 'lane' && n.data.label.trim());
  if (!frames.length) return places;
  const boxes = new Map(nodes.map((n) => [n.id, { x: n.position.x, y: n.position.y, ...tableSize(n, fontSize) }]));
  const end = (id: string, side: unknown): Point | null => {
    const b = boxes.get(id);
    if (!b || !(String(side) in POSITIONS)) return null;
    return [side === 'l' ? b.x : side === 'r' ? b.x + b.width : b.x + b.width / 2, side === 't' ? b.y : side === 'b' ? b.y + b.height : b.y + b.height / 2];
  };
  const lines = edges.flatMap((e) => {
    if (e.type !== 'link') return [];
    const [from, to] = [end(e.source, e.sourceHandle), end(e.target, e.targetHandle)];
    if (!from || !to) return [];
    const [path, x, y] = linkPath(e.data?.path ?? 'step', {
      sourceX: from[0], sourceY: from[1], targetX: to[0], targetY: to[1],
      sourcePosition: POSITIONS[e.sourceHandle as Side], targetPosition: POSITIONS[e.targetHandle as Side],
    });
    const points = pathPoints(path);
    const label = e.data?.label.trim();
    const at = label && e.data?.textAt ? pointAt(points, e.data.textAt) : ([x, y] as Point);
    return [{ points, text: label ? rectAt(at, label.length * fontSize * 0.5 + 6, fontSize * 1.2) : undefined }];
  });

  for (const n of frames) {
    if (n.type !== 'shape') continue;
    const b = boxes.get(n.id)!;
    const bar: Rect = { left: b.x + 8, right: b.x + b.width - 8, top: b.y + 1, bottom: b.y + TITLE_HEIGHT };
    const blocked: [from: number, to: number][] = [];
    for (const { points, text } of lines) {
      if (text && overlap(text, bar)) blocked.push([text.left - 4, text.right + 4]);
      for (let i = 1; i < points.length; i++) {
        if (!passes([points[i - 1], points[i]], bar)) continue;
        const xs = inside(points[i - 1], points[i], bar.top, bar.bottom);
        blocked.push([Math.min(...xs) - 7, Math.max(...xs) + 7]);
      }
    }
    if (!blocked.length) continue;

    const width = frameTitleWidth(n, fontSize);
    const room = bar.right - bar.left;
    const shown = Math.min(width, room);
    const align = n.data.format?.align ?? (n.data.shape === 'zone' || n.data.shape === 'server' ? 'left' : 'center');
    const from = align === 'left' ? bar.left : align === 'right' ? bar.right - shown : bar.left + (room - shown) / 2;
    if (!blocked.some(([l, r]) => l < from + shown && r > from)) continue;

    // What is left free between the lines.
    blocked.sort((a, c) => a[0] - c[0]);
    const free: [number, number][] = [];
    let cursor = bar.left;
    for (const [l, r] of [...blocked, [bar.right, bar.right] as [number, number]]) {
      if (l - cursor >= MIN_TITLE) free.push([cursor, Math.min(l, bar.right)]);
      cursor = Math.max(cursor, r);
    }
    const best = free
      .map(([l, r]) => ({ l, r, lines: width <= r - l ? 1 : width * 1.1 <= (r - l) * 2 ? 2 : 3, away: Math.abs((l + r) / 2 - from - shown / 2) }))
      .sort((a, c) => a.lines - c.lines || (a.lines === 3 ? c.r - c.l - (a.r - a.l) : a.away - c.away))[0];
    if (best) places.set(n.id, { left: Math.round(best.l - b.x), right: Math.round(b.x + b.width - best.r), lines: best.lines });
  }
  return places;
}

/** The x of a segment where it enters and leaves a horizontal strip. */
function inside([x1, y1]: Point, [x2, y2]: Point, top: number, bottom: number): [number, number] {
  if (y1 === y2) return [x1, x2];
  const at = (y: number) => {
    const t = Math.min(1, Math.max(0, (y - y1) / (y2 - y1)));
    return x1 + (x2 - x1) * t;
  };
  return [at(top), at(bottom)];
}

/** The same map while nothing in it changes, so what uses it is not drawn again. */
export function keepSame<T extends object>(before: Map<string, T>, now: Map<string, T>): Map<string, T> {
  if (before.size !== now.size) return now;
  for (const [key, value] of now) {
    const old = before.get(key);
    if (!old || JSON.stringify(old) !== JSON.stringify(value)) return now;
  }
  return before;
}
