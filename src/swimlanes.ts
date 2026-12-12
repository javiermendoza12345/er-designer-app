import { LABEL_OUTSIDE, LANE_HEAD } from './diagramKinds';
import { layoutTables, tableSize } from './layout';
import { SPACING_FACTOR, type Spacing } from './spacing';
import type { AppEdge, AppNode, ShapeNode } from './types';

export const isLane = (n: AppNode): n is ShapeNode => n.type === 'shape' && n.data.shape === 'lane';

const middleOf = (n: AppNode, fontSize: number) => n.position.y + tableSize(n, fontSize).height / 2;

/** The lanes, from top to bottom. */
export const lanesOf = (nodes: AppNode[], fontSize: number) => nodes.filter(isLane).sort((a, b) => middleOf(a, fontSize) - middleOf(b, fontSize));

/** The lane each element is in, by its center. */
export function laneOwners(nodes: AppNode[], fontSize: number): Map<string, string> {
  const lanes = lanesOf(nodes, fontSize).map((n) => ({ id: n.id, ...n.position, ...tableSize(n, fontSize) }));
  const owners = new Map<string, string>();
  for (const n of nodes) {
    if (isLane(n)) continue;
    const { width, height } = tableSize(n, fontSize);
    const [x, y] = [n.position.x + width / 2, n.position.y + height / 2];
    const lane = lanes.find((l) => x >= l.x && x <= l.x + l.width && y >= l.y && y <= l.y + l.height);
    if (lane) owners.set(n.id, lane.id);
  }
  return owners;
}

/**
 * Puts the lanes one right under the other, all as wide as `like`, in the order they are now.
 * The elements in `owners` go with their lane. `top` is where the first one starts.
 */
export function stackLanes(nodes: AppNode[], owners: Map<string, string>, fontSize: number, like?: string, top?: number): AppNode[] {
  const lanes = lanesOf(nodes, fontSize);
  if (lanes.length < 2) return nodes;
  const model = lanes.find((l) => l.id === like) ?? lanes[0];
  const { width } = tableSize(model, fontSize);
  const { x } = model.position;
  let y = top ?? Math.min(...lanes.map((l) => l.position.y));
  const moves = new Map<string, { dx: number; dy: number }>();
  const placed = new Map<string, AppNode>();
  for (const lane of lanes) {
    const { height } = tableSize(lane, fontSize);
    moves.set(lane.id, { dx: x - lane.position.x, dy: y - lane.position.y });
    placed.set(lane.id, { ...lane, dragging: false, resizing: false, position: { x, y }, width, height, measured: { width, height } });
    y += height;
  }
  return nodes.map((n) => {
    const lane = placed.get(n.id);
    if (lane) return lane;
    const move = moves.get(owners.get(n.id) ?? '');
    return move && (move.dx || move.dy) ? { ...n, position: { x: n.position.x + move.dx, y: n.position.y + move.dy } } : n;
  });
}

const PAD = 30;

/** Orders the process from left to right, with every element in its own lane. */
export function arrangeLanes(nodes: AppNode[], edges: AppEdge[], options: { fontSize: number; spacing: Spacing }): AppNode[] {
  const { fontSize } = options;
  const factor = SPACING_FACTOR[options.spacing];
  const lanes = lanesOf(nodes, fontSize);
  const owners = laneOwners(nodes, fontSize);
  const steps = nodes.filter((n) => !isLane(n));
  if (!steps.length) return stackLanes(nodes, owners, fontSize);

  // The order comes from the usual flow: what it puts in the same step shares a column.
  const flow = layoutTables(steps, edges, fontSize, 'bpmn', { vertical: false, spacing: factor });
  const centers = flow.map((n) => n.position.x + tableSize(n, fontSize).width / 2);
  const columns: number[] = [];
  for (const c of [...centers].sort((a, b) => a - b)) if (!columns.length || c - columns[columns.length - 1] > 4) columns.push(c);
  const columnOf = new Map(flow.map((n, i) => [n.id, columns.findIndex((c) => Math.abs(c - centers[i]) <= 4)]));

  // Texts under or over a figure also need their place.
  const room = (n: AppNode) => {
    const { width, height } = tableSize(n, fontSize);
    const outside = n.type === 'shape' && LABEL_OUTSIDE.has(n.data.shape) && !!n.data.label;
    return { width: outside ? Math.max(width, 110) : width, height: height + (outside ? fontSize * 3.4 : 0) };
  };
  const widths = columns.map((_, c) => Math.max(...steps.filter((n) => columnOf.get(n.id) === c).map((n) => room(n).width)));
  const across = 50 * factor;
  const down = 30 * factor;
  const left = Math.min(...(lanes.length ? lanes : steps).map((n) => n.position.x));
  const start = left + (lanes.length ? LANE_HEAD + PAD : 0);
  const starts = widths.map((_, c) => start + widths.slice(0, c).reduce((sum, w) => sum + w + across, 0));
  const width = LANE_HEAD + PAD * 2 + widths.reduce((sum, w) => sum + w + across, -across);

  const placed = new Map<string, AppNode>();
  let y = Math.min(...(lanes.length ? lanes : steps).map((n) => n.position.y));
  // What is in no lane goes under all of them.
  for (const lane of [...lanes, undefined]) {
    if (!lane && lanes.length) y += PAD;
    const own = steps.filter((n) => owners.get(n.id) === lane?.id);
    const cells = columns.map((_, c) => own.filter((n) => columnOf.get(n.id) === c).sort((a, b) => a.position.y - b.position.y));
    const tall = cells.map((cell) => (cell.length ? cell.reduce((sum, n) => sum + room(n).height + down, -down) : 0));
    const height = Math.max(lane ? 110 : 0, ...tall.map((t) => t + PAD * 1.6));
    cells.forEach((cell, c) => {
      let top = y + (height - tall[c]) / 2;
      for (const n of cell) {
        const size = tableSize(n, fontSize);
        const space = room(n).height;
        placed.set(n.id, { ...n, position: { x: Math.round(starts[c] + (widths[c] - size.width) / 2), y: Math.round(top + (space - size.height) / 2) } });
        top += space + down;
      }
    });
    if (lane) placed.set(lane.id, { ...lane, position: { x: left, y }, width, height, measured: { width, height } });
    y += height;
  }
  return nodes.map((n) => placed.get(n.id)!);
}
