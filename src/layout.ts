import dagre from '@dagrejs/dagre';
import { CONTAINER_SHAPES, LABEL_ABOVE, LABEL_OUTSIDE } from './diagramKinds';
import { dataTableLayout } from './dataTable';
import { ganttLayout } from './gantt';
import type { AppEdge, AppNode, DiagramKind } from './types';

/** Horizontal room two tables need between them to be joined on their facing sides. */
const MIN_FACING_GAP = 60;

type Size = { width: number; height: number };

/**
 * Size of an element: the rendered size when React Flow has measured it, otherwise its set size or an estimate.
 * `expanded` estimates a collapsed table as if it were open.
 */
export function tableSize(node: AppNode, fontSize: number, expanded = false): Size {
  if (node.measured?.width && node.measured?.height) {
    return { width: node.measured.width, height: node.measured.height };
  }
  if (node.width && node.height) return { width: node.width, height: node.height };
  const scale = (node.data.fontSize ?? fontSize) / 13;
  if (node.type === 'umlClass') {
    const lines = [node.data.name, ...node.data.attributes.split('\n'), ...node.data.methods.split('\n')];
    return {
      width: Math.max(160, Math.max(...lines.map((l) => l.length)) * 7.2 * scale + 24),
      height: (40 + lines.length * 20) * scale,
    };
  }
  if (node.type === 'dataTable') {
    const { width, height } = dataTableLayout(node.data, node.data.fontSize ?? fontSize);
    return { width, height };
  }
  if (node.type === 'gantt') {
    const { width, height } = ganttLayout(node.data, node.data.fontSize ?? fontSize);
    return { width, height };
  }
  if (node.type !== 'table') return { width: 160, height: 70 };
  if (node.data.collapsed && !expanded) {
    return { width: Math.max(80, node.data.name.length * 8.5 * scale + 60), height: 36 * scale };
  }
  const longest = Math.max(
    node.data.name.length * 1.1,
    ...node.data.columns.map((c) => c.name.length + c.type.length + 4),
  );
  return {
    width: Math.max(180, longest * 7.4 * scale + 50),
    height: (34 + Math.max(1, node.data.columns.length) * 26) * scale,
  };
}

/** Room the longest text of a link needs between two elements side by side, with its arrow; 0 without texts. */
export function textRoom(nodes: AppNode[], edges: AppEdge[], fontSize: number): number {
  const ids = new Set(nodes.map((n) => n.id));
  const longest = Math.max(0, ...edges.map((e) => (e.type !== 'message' && ids.has(e.source) && ids.has(e.target) ? (e.data?.label?.trim().length ?? 0) : 0)));
  // Relations have their cardinality symbols at both ends.
  const ends = edges.some((e) => e.type === 'relation') ? 76 : 44;
  return longest && Math.min(longest * fontSize * 0.5, 180) + ends;
}

/** Width of the title of a frame written in one line. */
export function frameTitleWidth(node: AppNode, fontSize: number): number {
  if (node.type !== 'shape') return 0;
  return Math.max(...node.data.label.split('\n').map((l) => l.trim().length)) * (node.data.fontSize || fontSize) * 0.58;
}

/**
 * Arranges tables left to right following the relations (referenced tables first),
 * using dagre. Returns new node objects with updated positions.
 */
export function layoutTables<N extends AppNode>(
  nodes: N[],
  edges: AppEdge[],
  fontSize: number,
  kind: DiagramKind = 'er',
  options: { vertical?: boolean; spacing?: number } = {},
): N[] {
  const spacing = options.spacing ?? 1;
  const graph = new dagre.graphlib.Graph();
  const vertical = options.vertical ?? (kind === 'flow' || kind === 'activity' || kind === 'class');
  // From left to right, the text of a line needs to fit between two elements, with room for its arrow.
  const text = vertical ? 0 : textRoom(nodes, edges, fontSize);
  graph.setGraph({
    rankdir: vertical ? 'TB' : 'LR',
    nodesep: (kind === 'er' ? 50 : 60) * spacing,
    ranksep: Math.max((kind === 'er' ? 140 : 80) * spacing, text),
    marginx: 20,
    marginy: 20,
  });
  graph.setDefaultEdgeLabel(() => ({}));
  // In class diagrams links go from the child (or part) to the parent: put parents on top.
  const reverse = kind === 'class';

  // Frames (system boundary, partitions) keep their place: they are not part of the flow.
  const fixed = (n: AppNode) => n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape);
  const movable = nodes.filter((n) => !fixed(n));
  const ids = new Set(movable.map((n) => n.id));
  const sizes = new Map(movable.map((n) => [n.id, tableSize(n, fontSize)]));
  for (const node of movable) graph.setNode(node.id, sizes.get(node.id)!);
  for (const edge of edges) {
    if (ids.has(edge.source) && ids.has(edge.target) && edge.source !== edge.target) {
      if (reverse) graph.setEdge(edge.target, edge.source);
      else graph.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(graph);

  return nodes.map((node) => {
    if (!ids.has(node.id)) return node;
    const { x, y } = graph.node(node.id);
    const { width, height } = sizes.get(node.id)!;
    // dagre returns centers; React Flow positions are top-left corners.
    return { ...node, position: { x: Math.round(x - width / 2), y: Math.round(y - height / 2) } };
  });
}

/**
 * Connects each relation on the facing sides of its two tables (right side of the left
 * table to the left side of the right table), keeping the same columns. Tables one above the
 * other have no room between them, so both ends go on the same side.
 */
export function orientEdges<E extends AppEdge>(nodes: AppNode[], edges: E[], fontSize: number): E[] {
  const spans = new Map(
    nodes
      .filter((n) => n.type === 'table')
      .map((n) => [n.id, { left: n.position.x, right: n.position.x + tableSize(n, fontSize).width }] as const),
  );
  let changed = false;
  const next = edges.map((edge) => {
    if (edge.type !== 'relation' && edge.type !== undefined) return edge;
    const s = spans.get(edge.source);
    const t = spans.get(edge.target);
    if (!s || !t || !edge.sourceHandle || !edge.targetHandle) return edge;

    let sides: [string, string];
    if (edge.source === edge.target) sides = ['r', 'r'];
    else if (t.left - s.right >= MIN_FACING_GAP) sides = ['r', 'l'];
    else if (s.left - t.right >= MIN_FACING_GAP) sides = ['l', 'r'];
    else sides = Math.abs(s.right - t.right) <= Math.abs(s.left - t.left) ? ['r', 'r'] : ['l', 'l'];
    const [sourceSide, targetSide] = sides;
    const sourceHandle = edge.sourceHandle.replace(/-(l|r)$/, `-${sourceSide}`);
    const targetHandle = edge.targetHandle.replace(/-(l|r)$/, `-${targetSide}`);
    if (sourceHandle === edge.sourceHandle && targetHandle === edge.targetHandle) return edge;
    changed = true;
    return { ...edge, sourceHandle, targetHandle };
  });
  // Keep the same array when nothing moved sides, to avoid needless re-renders.
  return changed ? next : edges;
}

/**
 * Connects each link between shapes or classes on the sides that face each other.
 * With `only`, just the links touching those elements are changed (the user's choice is kept elsewhere).
 */
export function orientLinks<E extends AppEdge>(nodes: AppNode[], edges: E[], fontSize: number, only?: Set<string>): E[] {
  const boxes = new Map(
    nodes
      .filter((n) => n.type === 'shape' || n.type === 'umlClass' || n.type === 'dataTable' || n.type === 'gantt')
      .map((n) => {
        const size = tableSize(n, fontSize);
        // The branches of a mind map always leave from the sides.
        const topic = n.type === 'shape' && (n.data.shape === 'topic' || n.data.shape === 'mindroot');
        // A text under or over the figure: a line through that side would cross it.
        const written = n.type === 'shape' && LABEL_OUTSIDE.has(n.data.shape) && n.data.label.trim() ? (LABEL_ABOVE.has(n.data.shape) ? 't' : 'b') : '';
        return [n.id, { x: n.position.x + size.width / 2, y: n.position.y + size.height / 2, topic, written, ...size }] as const;
      }),
  );
  let changed = false;
  const next = edges.map((edge) => {
    if (edge.type !== 'link' || edge.source === edge.target) return edge;
    if (only && !only.has(edge.source) && !only.has(edge.target)) return edge;
    const a = boxes.get(edge.source);
    const b = boxes.get(edge.target);
    if (!a || !b) return edge;
    const dx = (b.x - a.x) / (a.width + b.width);
    const dy = (b.y - a.y) / (a.height + b.height);
    const crosses = dy >= 0 ? a.written === 'b' || b.written === 't' : a.written === 't' || b.written === 'b';
    const [sourceHandle, targetHandle] =
      (a.topic && b.topic) || Math.abs(dx) >= Math.abs(dy) || (crosses && Math.abs(dx) > 0.6) ? (dx >= 0 ? ['r', 'l'] : ['l', 'r']) : dy >= 0 ? ['b', 't'] : ['t', 'b'];
    if (sourceHandle === edge.sourceHandle && targetHandle === edge.targetHandle) return edge;
    changed = true;
    return { ...edge, sourceHandle, targetHandle };
  });
  return changed ? next : edges;
}
