import { LINK_PRESETS, newShape } from './diagramKinds';
import { tableSize } from './layout';
import { SPACING_FACTOR, type Spacing } from './spacing';
import { themeNode } from './themes';
import { newId, type AppEdge, type AppNode, type ShapeNode, type Theme } from './types';

/** Colors of the main branches, in order. */
export const BRANCHES: [fill: string, stroke: string][] = [
  ['#dbeafe', '#2563eb'],
  ['#dcfce7', '#16a34a'],
  ['#ffedd5', '#ea580c'],
  ['#ede9fe', '#7c3aed'],
  ['#fce7f3', '#db2777'],
  ['#cffafe', '#0891b2'],
  ['#fef9c3', '#ca8a04'],
];

export const isTopic = (n: AppNode | undefined): n is ShapeNode => n?.type === 'shape' && (n.data.shape === 'topic' || n.data.shape === 'mindroot');

type MindTree = { roots: string[]; children: Map<string, string[]>; parent: Map<string, string> };

/** The tree the branches form. Dashed lines only relate topics, and a line that would close a circle is left out. */
export function mindTree(nodes: AppNode[], edges: AppEdge[]): MindTree {
  const topics = nodes.filter(isTopic);
  const ids = new Set(topics.map((n) => n.id));
  const parent = new Map<string, string>();
  const hangsFrom = (id: string, above: string) => {
    for (let p: string | undefined = id; p; p = parent.get(p)) if (p === above) return true;
    return false;
  };
  const central = new Set(topics.filter((n) => n.data.shape === 'mindroot').map((n) => n.id));
  for (const e of edges) {
    if (e.type !== 'link' || e.data?.dashed || !ids.has(e.source) || !ids.has(e.target)) continue;
    // Drawn from a topic to the central one: it is the same branch, backwards.
    const [from, to] = central.has(e.target) && !central.has(e.source) ? [e.target, e.source] : [e.source, e.target];
    if (!parent.has(to) && !hangsFrom(from, to)) parent.set(to, from);
  }
  const children = new Map(topics.map((n) => [n.id, [] as string[]]));
  for (const [child, p] of parent) children.get(p)!.push(child);
  const top = new Map(topics.map((n) => [n.id, n.position.y]));
  for (const list of children.values()) list.sort((a, b) => top.get(a)! - top.get(b)!);
  return { roots: topics.filter((n) => !parent.has(n.id)).map((n) => n.id), children, parent };
}

/** Everything that hangs from a topic. */
export function branchOf(id: string, nodes: AppNode[], edges: AppEdge[]): Set<string> {
  const { children } = mindTree(nodes, edges);
  const found = new Set<string>();
  const queue = [...(children.get(id) ?? [])];
  while (queue.length) {
    const key = queue.pop()!;
    found.add(key);
    queue.push(...(children.get(key) ?? []));
  }
  return found;
}

/**
 * Places every topic. `keep` leaves each main branch on the side where it is, `both` shares them
 * between the two sides and `right` puts them all on the right. The central topic does not move.
 */
export function layoutMind(nodes: AppNode[], edges: AppEdge[], options: { fontSize: number; spacing?: Spacing; sides: 'keep' | 'both' | 'right' }): AppNode[] {
  const factor = SPACING_FACTOR[options.spacing ?? 'normal'];
  const { roots, children } = mindTree(nodes, edges);
  const box = new Map(nodes.filter(isTopic).map((n) => [n.id, { ...n.position, ...tableSize(n, options.fontSize) }]));
  const place = new Map<string, { x: number; y: number }>();
  const across = 64 * factor;
  const gapOf = (depth: number) => (depth <= 1 ? 30 : 14) * factor;

  const heights = new Map<string, number>();
  const tall = (list: string[], depth: number) => list.reduce((sum, k) => sum + heights.get(k)!, 0) + gapOf(depth) * Math.max(0, list.length - 1);
  const measure = (id: string, depth: number) => {
    const kids = children.get(id)!;
    for (const k of kids) measure(k, depth + 1);
    heights.set(id, Math.max(box.get(id)!.height, tall(kids, depth + 1)));
  };
  const stack = (kids: string[], depth: number, edge: number, center: number, dir: 1 | -1) => {
    let y = center - tall(kids, depth) / 2;
    for (const k of kids) {
      const b = box.get(k)!;
      const room = heights.get(k)!;
      const x = dir > 0 ? edge + across : edge - across - b.width;
      place.set(k, { x, y: y + (room - b.height) / 2 });
      stack(children.get(k)!, depth + 1, dir > 0 ? x + b.width : x, y + room / 2, dir);
      y += room + gapOf(depth);
    }
  };

  let floor: number | undefined;
  for (const root of roots) {
    const b = box.get(root)!;
    measure(root, 0);
    const kids = children.get(root)!;
    const isRight = (k: string) => box.get(k)!.x + box.get(k)!.width / 2 >= b.x + b.width / 2;
    let right = kids;
    if (options.sides === 'keep') right = kids.filter(isRight);
    else if (options.sides === 'both') {
      // Half of the height on each side, in the order they are read: first the right, then the left.
      const order = [...kids.filter(isRight), ...kids.filter((k) => !isRight(k))];
      const total = kids.reduce((sum, k) => sum + heights.get(k)!, 0);
      let used = 0;
      right = [];
      for (const k of order) {
        if (right.length && used + heights.get(k)! / 2 > total / 2) break;
        right.push(k);
        used += heights.get(k)!;
      }
    }
    const left = kids.filter((k) => !right.includes(k));
    const height = Math.max(b.height, tall(right, 1), tall(left, 1));
    // Another map of the same diagram goes below the one before.
    let center = b.y + b.height / 2;
    if (floor !== undefined && options.sides !== 'keep') center = floor + 60 * factor + height / 2;
    floor = center + height / 2;
    place.set(root, { x: b.x, y: center - b.height / 2 });
    stack(right, 1, b.x + b.width, center, 1);
    stack(left, 1, b.x, center, -1);
  }
  return nodes.map((n) => {
    const at = place.get(n.id);
    return at ? { ...n, position: { x: Math.round(at.x), y: Math.round(at.y) } } : n;
  });
}

/** Each branch leaves through the side that looks at the other topic. */
export function orientMind(nodes: AppNode[], edges: AppEdge[], fontSize = 13): AppEdge[] {
  const middle = new Map(nodes.map((n) => [n.id, n.position.x + tableSize(n, fontSize).width / 2]));
  return edges.map((e) => {
    const [sourceHandle, targetHandle] = middle.get(e.target)! >= middle.get(e.source)! ? ['r', 'l'] : ['l', 'r'];
    return { ...e, sourceHandle, targetHandle };
  });
}

type Added = { id: string; nodes: AppNode[]; edges: AppEdge[] };

/** Adds a topic under the one with that id, or beside it, and makes room for it. */
export function addTopic(nodes: AppNode[], edges: AppEdge[], id: string, how: 'child' | 'sibling', options: { fontSize: number; theme: Theme }): Added | null {
  const { children, parent } = mindTree(nodes, edges);
  if (!children.has(id)) return null;
  // The central topic has nobody beside it.
  const from = how === 'sibling' ? (parent.get(id) ?? id) : id;
  const beside = from !== id;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const above = byId.get(from) as ShapeNode;
  const size = tableSize(above, options.fontSize);
  const middle = (key: string) => byId.get(key)!.position.x + tableSize(byId.get(key)!, options.fontSize).width / 2;
  const kids = children.get(from)!;
  const main = !parent.has(from);

  // A main branch goes to the side with fewer of them; the others follow their parent's side.
  let root = from;
  while (parent.has(root)) root = parent.get(root)!;
  const rights = kids.filter((k) => middle(k) >= middle(from)).length;
  const right = main ? (beside ? middle(id) >= middle(from) : rights <= kids.length - rights) : middle(from) >= middle(root);

  let node = newShape('topic', { x: 0, y: 0 }, '');
  if (!main) node = { ...node, data: { ...node.data, fill: above.data.fill, stroke: above.data.stroke, textColor: above.data.textColor } };
  else if (options.theme.id !== 'classic') node = themeNode(node, options.theme);
  else {
    const used = kids.map((k) => (byId.get(k) as ShapeNode).data.stroke);
    const [fill, stroke] = BRANCHES.find(([, s]) => !used.includes(s)) ?? BRANCHES[kids.length % BRANCHES.length];
    node = { ...node, data: { ...node.data, fill, stroke } };
  }
  // Its place among the others: right after the one it was asked from, or the last.
  node.position = {
    x: right ? above.position.x + size.width + 64 : above.position.x - 64 - node.width!,
    y: beside ? byId.get(id)!.position.y + 0.5 : Math.max(above.position.y, ...kids.map((k) => byId.get(k)!.position.y)) + 1,
  };
  const edge: AppEdge = {
    id: newId('e'),
    type: 'link',
    source: from,
    sourceHandle: right ? 'r' : 'l',
    target: node.id,
    targetHandle: right ? 'l' : 'r',
    data: { ...LINK_PRESETS.mindmap[0].data, color: node.data.stroke, width: main ? 3 : 2 },
  };
  const nextEdges = [...edges, edge];
  const placed = layoutMind([...nodes, node], nextEdges, { fontSize: options.fontSize, sides: 'keep' });
  return { id: node.id, nodes: placed.map((n) => ({ ...n, selected: n.id === node.id })), edges: nextEdges };
}
