import { getSmoothStepPath, Position, type InternalNode } from '@xyflow/react';
import { pathPoints, type Point, type Rect } from './routes';
import { tableSize } from './layout';
import { CONTAINER_SHAPES } from './diagramKinds';
import { placeTexts, type DrawnLine } from './textPlaces';
import type { AppEdge, AppNode, RelationNotation } from './types';

/** Space kept straight next to each table, where the crow's foot symbols sit. */
const END_CLEARANCE = 30;
/** Preferred distance between two parallel vertical segments. */
const LANE_GAP = 14;

/** `centerX`: x of the vertical segment between two facing sides. `offset`: how far a line goes out when both ends are on the same side. */
export type Lane = { centerX?: number; offset?: number };

type Span = { id: string; left: number; right: number; yLeft: number; yRight: number };

function handlePoint(node: InternalNode<AppNode> | undefined, position: { x: number; y: number } | undefined, handleId: string | null | undefined) {
  const bounds = node?.internals.handleBounds;
  const handle = [...(bounds?.source ?? []), ...(bounds?.target ?? [])].find((h) => h.id === handleId);
  if (!position || !handle) return null;
  const { x, y } = position;
  return { x: x + handle.x + handle.width / 2, y: y + handle.y + handle.height / 2 };
}

/**
 * Gives each relation that crosses the space between two tables its own vertical lane, so lines that
 * would run on top of each other are drawn side by side. Returns the x of each lane by edge id;
 * edges not in the map keep the usual path (half way between both ends).
 * Lines that leave and arrive on the same side (tables one above the other) are spread outwards.
 */
export function relationLanes(
  nodes: AppNode[],
  edges: AppEdge[],
  getInternalNode: (id: string) => InternalNode<AppNode> | undefined,
): Map<string, Lane> {
  const sameSide: { id: string; side: 'l' | 'r'; x: number; top: number; bottom: number }[] = [];
  const spans: Span[] = [];
  // Positions come from our nodes: React Flow's internal ones are still the previous ones right after a change.
  const positions = new Map(nodes.map((n) => [n.id, n.position]));
  for (const edge of edges) {
    if (edge.type !== 'relation') continue;
    const from = handlePoint(getInternalNode(edge.source), positions.get(edge.source), edge.sourceHandle);
    const to = handlePoint(getInternalNode(edge.target), positions.get(edge.target), edge.targetHandle);
    if (!from || !to) continue;
    // Only lines that leave one table to the right and enter the other from the left (or the reverse).
    const sourceRight = edge.sourceHandle?.endsWith('-r');
    const targetRight = edge.targetHandle?.endsWith('-r');
    if (sourceRight === targetRight) {
      if (edge.source === edge.target) continue;
      const x = sourceRight ? Math.max(from.x, to.x) : Math.min(from.x, to.x);
      sameSide.push({ id: edge.id, side: sourceRight ? 'r' : 'l', x, top: Math.min(from.y, to.y), bottom: Math.max(from.y, to.y) });
      continue;
    }
    const [leftEnd, rightEnd] = sourceRight ? [from, to] : [to, from];
    if (rightEnd.x - leftEnd.x < END_CLEARANCE * 2 + 8) continue;
    spans.push({ id: edge.id, left: leftEnd.x, right: rightEnd.x, yLeft: leftEnd.y, yRight: rightEnd.y });
  }

  // Lines whose gaps overlap would put their vertical segment in the same place: group them.
  spans.sort((a, b) => a.left - b.left);
  const groups: Span[][] = [];
  for (const span of spans) {
    const group = groups.find((g) => {
      const left = Math.max(...g.map((s) => s.left), span.left);
      const right = Math.min(...g.map((s) => s.right), span.right);
      return right - left >= END_CLEARANCE * 2;
    });
    if (group) group.push(span);
    else groups.push([span]);
  }

  const lanes = new Map<string, Lane>();
  for (const group of groups) {
    if (group.length < 2) continue;
    const left = Math.max(...group.map((s) => s.left)) + END_CLEARANCE;
    const right = Math.min(...group.map((s) => s.right)) - END_CLEARANCE;
    const gap = Math.min(LANE_GAP, (right - left) / (group.length - 1));
    const start = (left + right) / 2 - (gap * (group.length - 1)) / 2;
    // Try a few natural orders and keep the one where the lines cross each other the least.
    const orders = [
      (a: Span, b: Span) => a.yLeft - b.yLeft,
      (a: Span, b: Span) => b.yLeft - a.yLeft,
      (a: Span, b: Span) => a.yRight - b.yRight,
      (a: Span, b: Span) => b.yRight - a.yRight,
      (a: Span, b: Span) => a.yLeft + a.yRight - (b.yLeft + b.yRight),
    ];
    let best: Span[] = group;
    let bestCrossings = Infinity;
    for (const order of orders) {
      const sorted = [...group].sort(order);
      const crossings = countCrossings(sorted.map((span, i) => ({ ...span, lane: start + i * gap })));
      if (crossings < bestCrossings) {
        best = sorted;
        bestCrossings = crossings;
      }
    }
    best.forEach((span, i) => lanes.set(span.id, { centerX: start + i * gap }));
  }

  // Same side: short lines go inside, longer ones outside, skipping lanes already taken at that height.
  const placed: { side: string; top: number; bottom: number; laneX: number }[] = [];
  for (const line of sameSide.sort((a, b) => a.bottom - a.top - (b.bottom - b.top))) {
    const dir = line.side === 'r' ? 1 : -1;
    let offset = END_CLEARANCE + 2;
    const clash = (x: number) =>
      placed.some((p) => p.side === line.side && Math.abs(p.laneX - x) < LANE_GAP - 1 && p.top < line.bottom + 4 && p.bottom > line.top - 4);
    while (clash(line.x + dir * offset)) offset += LANE_GAP;
    placed.push({ side: line.side, top: line.top, bottom: line.bottom, laneX: line.x + dir * offset });
    lanes.set(line.id, { offset });
  }
  return lanes;
}

type Ends = { sourceX: number; sourceY: number; sourcePosition: Position; targetX: number; targetY: number; targetPosition: Position };

/** SVG path of a relation and the middle of it. */
export function relationPath(ends: Ends, lane: Lane | undefined, notation: RelationNotation, rounded: boolean): [path: string, x: number, y: number] {
  const [path, x, y] = getSmoothStepPath({
    ...ends,
    centerX: lane?.centerX,
    // Keeps a straight segment next to each table, where the symbols sit.
    offset: lane?.offset ?? (notation === 'arrow' ? 24 : 32),
    borderRadius: rounded ? 16 : notation === 'arrow' ? 3 : 6,
  });
  return [path, x, y];
}

/** Where to write the texts of the relations that would be behind a table or over something else in the middle. */
export function relationTexts(
  nodes: AppNode[],
  edges: AppEdge[],
  lanes: Map<string, Lane>,
  getInternalNode: (id: string) => InternalNode<AppNode> | undefined,
  look: { notation: RelationNotation; rounded: boolean; fontSize: number },
): Map<string, Point> {
  if (!edges.some((e) => e.type === 'relation' && e.data?.label.trim())) return new Map();
  const positions = new Map(nodes.map((n) => [n.id, n.position]));
  const lines = edges.flatMap((e): DrawnLine[] => {
    if (e.type !== 'relation') return [];
    const from = handlePoint(getInternalNode(e.source), positions.get(e.source), e.sourceHandle);
    const to = handlePoint(getInternalNode(e.target), positions.get(e.target), e.targetHandle);
    if (!from || !to) return [];
    const side = (handle: string | null | undefined) => (handle?.endsWith('-r') ? Position.Right : Position.Left);
    const [path, x, y] = relationPath(
      { sourceX: from.x, sourceY: from.y, sourcePosition: side(e.sourceHandle), targetX: to.x, targetY: to.y, targetPosition: side(e.targetHandle) },
      lanes.get(e.id),
      look.notation,
      look.rounded,
    );
    const label = e.data?.label.trim();
    const letters = look.fontSize * 0.9;
    return [{ id: e.id, points: pathPoints(path), middle: [x, y], text: label ? { width: label.length * letters * 0.55 + 6, height: letters * 1.2 + 4 } : undefined }];
  });
  const boxes = nodes
    .filter((n) => !(n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape)))
    .map((n): Rect => {
      const { width, height } = tableSize(n, look.fontSize);
      return { left: n.position.x, right: n.position.x + width, top: n.position.y, bottom: n.position.y + height };
    });
  return placeTexts(lines, boxes);
}

/** Crossings between orthogonal lines: horizontal → vertical lane → horizontal. */
function countCrossings(lines: (Span & { lane: number })[]): number {
  const between = (v: number, a: number, b: number) => v > Math.min(a, b) + 0.5 && v < Math.max(a, b) - 0.5;
  let count = 0;
  for (const a of lines) {
    for (const b of lines) {
      if (a === b) continue;
      // a's two horizontal segments against b's vertical segment.
      if (between(b.lane, a.left, a.lane) && between(a.yLeft, b.yLeft, b.yRight)) count++;
      if (between(b.lane, a.lane, a.right) && between(a.yRight, b.yLeft, b.yRight)) count++;
    }
  }
  return count;
}
