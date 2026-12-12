import dagre from '@dagrejs/dagre';
import { CONTAINER_SHAPES } from './diagramKinds';
import { dataTableLayout } from './dataTable';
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
  graph.setGraph({
    rankdir: vertical ? 'TB' : 'LR',
    nodesep: (kind === 'er' ? 50 : 60) * spacing,
    ranksep: (kind === 'er' ? 140 : 80) * spacing,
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
      .filter((n) => n.type === 'shape' || n.type === 'umlClass' || n.type === 'dataTable')
      .map((n) => {
        const size = tableSize(n, fontSize);
        return [n.id, { x: n.position.x + size.width / 2, y: n.position.y + size.height / 2, ...size }] as const;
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
    const [sourceHandle, targetHandle] =
      Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? ['r', 'l'] : ['l', 'r']) : dy >= 0 ? ['b', 't'] : ['t', 'b'];
    if (sourceHandle === edge.sourceHandle && targetHandle === edge.targetHandle) return edge;
    changed = true;
    return { ...edge, sourceHandle, targetHandle };
  });
  return changed ? next : edges;
}
