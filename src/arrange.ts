import { CONTAINER_SHAPES, NESTED_KINDS } from './diagramKinds';
import { frameTitleWidth, layoutTables, orientEdges, tableSize, textRoom } from './layout';
import { layoutMind } from './mindmap';
import { routeLinks } from './routes';
import { SPACING_FACTOR, type Spacing } from './spacing';
import { arrangeLanes } from './swimlanes';
import type { AppEdge, AppNode, DiagramKind } from './types';

export type ArrangeId = 'tidy' | 'flow-tb' | 'flow-lr' | 'tree-tb' | 'tree-lr' | 'radial' | 'force' | 'circle' | 'grid' | 'lines' | 'lanes' | 'mind' | 'mind-right';
export type { Spacing } from './spacing';

export const ARRANGEMENTS: { id: ArrangeId; label: string; description: string }[] = [
  { id: 'tidy', label: 'Ordenar', description: 'Respeta tu acomodo: alinea lo que está casi alineado y separa lo encimado.' },
  { id: 'flow-lr', label: 'Flujo, de izquierda a derecha', description: 'Sigue las relaciones. Ideal para tablas.' },
  { id: 'flow-tb', label: 'Flujo, de arriba abajo', description: 'Pasos y decisiones. Ideal para procesos.' },
  { id: 'tree-tb', label: 'Árbol, de arriba abajo', description: 'Un padre, muchos hijos.' },
  { id: 'tree-lr', label: 'Árbol, de izquierda a derecha', description: 'El mismo árbol, acostado.' },
  { id: 'radial', label: 'Árbol radial', description: 'Ramas en anillos alrededor de la raíz.' },
  { id: 'force', label: 'Distribuido', description: 'Acerca lo relacionado. Redes sin dirección.' },
  { id: 'circle', label: 'Círculo', description: 'Ciclos y elementos del mismo nivel.' },
  { id: 'grid', label: 'Cuadrícula', description: 'Filas y columnas; aprovecha el espacio.' },
  { id: 'lines', label: 'Solo conectores', description: 'Nada se mueve: cada línea sale por el lado más cercano.' },
];

const ONLY_LINES = ARRANGEMENTS[ARRANGEMENTS.length - 1];

/** The arrangements that make sense for each kind of diagram. */
export function arrangementsFor(kind: DiagramKind): typeof ARRANGEMENTS {
  if (kind === 'bpmn') return [{ id: 'lanes', label: 'Por carriles', description: 'El proceso de izquierda a derecha, con cada paso en su carril.' }, ONLY_LINES];
  if (kind === 'mindmap')
    return [
      { id: 'mind', label: 'A los dos lados', description: 'Reparte las ramas a la izquierda y a la derecha del tema central.' },
      { id: 'mind-right', label: 'Todo a la derecha', description: 'Las ramas en una sola columna, como un esquema.' },
    ];
  return ARRANGEMENTS;
}

type Box = { id: string; x: number; y: number; w: number; h: number };
type Graph = { out: Map<string, string[]>; near: Map<string, string[]> };

function graphOf(boxes: Box[], edges: AppEdge[], reverse: boolean): Graph {
  const out = new Map(boxes.map((b) => [b.id, [] as string[]]));
  const near = new Map(boxes.map((b) => [b.id, [] as string[]]));
  for (const e of edges) {
    const [a, b] = reverse ? [e.target, e.source] : [e.source, e.target];
    if (a === b || !out.has(a) || !out.has(b) || near.get(a)!.includes(b)) continue;
    out.get(a)!.push(b);
    near.get(a)!.push(b);
    near.get(b)!.push(a);
  }
  return { out, near };
}

type Tree = { root: string; children: Map<string, string[]>; depth: Map<string, number> };

/** One breadth-first tree per connected group, starting at its most referenced element. */
function forest(boxes: Box[], graph: Graph): Tree[] {
  const seen = new Set<string>();
  const trees: Tree[] = [];
  const incoming = new Map(boxes.map((b) => [b.id, 0]));
  for (const targets of graph.out.values()) for (const t of targets) incoming.set(t, incoming.get(t)! + 1);
  const roots = [...boxes].sort((a, b) => {
    const score = (id: string) => (incoming.get(id) === 0 ? 1000 : 0) + graph.out.get(id)!.length * 10 + graph.near.get(id)!.length;
    return score(b.id) - score(a.id);
  });
  for (const { id: root } of roots) {
    if (seen.has(root)) continue;
    const tree: Tree = { root, children: new Map(), depth: new Map([[root, 0]]) };
    seen.add(root);
    const queue = [root];
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      const next = graph.near.get(id)!.filter((n) => !seen.has(n));
      tree.children.set(id, next);
      for (const n of next) {
        seen.add(n);
        tree.depth.set(n, tree.depth.get(id)! + 1);
        queue.push(n);
      }
    }
    trees.push(tree);
  }
  return trees;
}

function bounds(boxes: Box[]) {
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  return {
    left,
    top,
    width: Math.max(...boxes.map((b) => b.x + b.w)) - left,
    height: Math.max(...boxes.map((b) => b.y + b.h)) - top,
  };
}

/** Places separate groups side by side, in rows, so they never overlap. */
function pack(groups: Box[][], gap: number): void {
  const sized = groups.map((boxes) => ({ boxes, ...bounds(boxes) })).sort((a, b) => b.height - a.height);
  const area = sized.reduce((sum, g) => sum + (g.width + gap) * (g.height + gap), 0);
  const limit = Math.max(...sized.map((g) => g.width), Math.sqrt(area) * 1.4);
  let x = 0;
  let y = 0;
  let row = 0;
  for (const g of sized) {
    if (x > 0 && x + g.width > limit) {
      x = 0;
      y += row + gap;
      row = 0;
    }
    for (const b of g.boxes) {
      b.x += x - g.left;
      b.y += y - g.top;
    }
    x += g.width + gap;
    row = Math.max(row, g.height);
  }
}

function layoutTree(tree: Tree, byId: Map<string, Box>, vertical: boolean, siblingGap: number, levelGap: number): void {
  const across = (b: Box) => (vertical ? b.w : b.h);
  const along = (b: Box) => (vertical ? b.h : b.w);
  const levels: number[] = [];
  for (const [id, d] of tree.depth) levels[d] = Math.max(levels[d] ?? 0, along(byId.get(id)!));
  const starts = levels.map((_, d) => levels.slice(0, d).reduce((sum, size) => sum + size + levelGap, 0));

  // Room each branch takes across; breadth-first order reversed visits children before parents.
  const breadth = new Map<string, number>();
  for (const id of [...tree.depth.keys()].reverse()) {
    const kids = tree.children.get(id) ?? [];
    const total = kids.reduce((sum, k) => sum + breadth.get(k)!, 0) + siblingGap * Math.max(0, kids.length - 1);
    breadth.set(id, Math.max(across(byId.get(id)!), total));
  }
  const start = new Map([[tree.root, 0]]);
  for (const [id, d] of tree.depth) {
    const box = byId.get(id)!;
    const from = start.get(id)!;
    const a = from + (breadth.get(id)! - across(box)) / 2;
    if (vertical) [box.x, box.y] = [a, starts[d]];
    else [box.x, box.y] = [starts[d], a];
    const kids = tree.children.get(id) ?? [];
    const total = kids.reduce((sum, k) => sum + breadth.get(k)!, 0) + siblingGap * Math.max(0, kids.length - 1);
    let cursor = from + (breadth.get(id)! - total) / 2;
    for (const k of kids) {
      start.set(k, cursor);
      cursor += breadth.get(k)! + siblingGap;
    }
  }
}

const diagonal = (b: Box) => Math.hypot(b.w, b.h);

function layoutRadial(tree: Tree, byId: Map<string, Box>, gap: number): void {
  const leaves = new Map<string, number>();
  for (const id of [...tree.depth.keys()].reverse()) {
    const kids = tree.children.get(id) ?? [];
    leaves.set(id, Math.max(1, kids.reduce((sum, k) => sum + leaves.get(k)!, 0)));
  }
  const rings: string[][] = [];
  for (const [id, d] of tree.depth) (rings[d] ??= []).push(id);
  // Each ring is far enough from the previous one, and long enough for its elements.
  const radius = [0];
  const size = rings.map((ids) => Math.max(...ids.map((id) => diagonal(byId.get(id)!))));
  for (let d = 1; d < rings.length; d++) {
    const total = leaves.get(tree.root)!;
    const tightest = Math.max(...rings[d].map((id) => ((diagonal(byId.get(id)!) + gap) * total) / (leaves.get(id)! * 2 * Math.PI)));
    radius[d] = Math.max(radius[d - 1] + (size[d - 1] + size[d]) / 2 + gap, rings[d].length > 1 ? tightest : 0);
  }
  const angle = new Map([[tree.root, { from: 0, to: 2 * Math.PI }]]);
  for (const [id, d] of tree.depth) {
    const box = byId.get(id)!;
    const { from, to } = angle.get(id)!;
    const mid = (from + to) / 2;
    box.x = radius[d] * Math.cos(mid) - box.w / 2;
    box.y = radius[d] * Math.sin(mid) - box.h / 2;
    let cursor = from;
    for (const k of tree.children.get(id) ?? []) {
      const part = ((to - from) * leaves.get(k)!) / leaves.get(id)!;
      angle.set(k, { from: cursor, to: cursor + part });
      cursor += part;
    }
  }
}

function layoutCircle(boxes: Box[], gap: number): void {
  if (boxes.length < 2) return;
  const total = boxes.reduce((sum, b) => sum + diagonal(b) + gap, 0);
  // With few elements the chord between neighbours is clearly shorter than the arc.
  const biggest = Math.max(...boxes.map(diagonal)) + gap;
  const radius = Math.max(total / (2 * Math.PI), biggest / (2 * Math.sin(Math.PI / boxes.length)));
  let angle = -Math.PI / 2;
  for (const b of boxes) {
    const part = ((diagonal(b) + gap) / total) * 2 * Math.PI;
    angle += part / 2;
    b.x = radius * Math.cos(angle) - b.w / 2;
    b.y = radius * Math.sin(angle) - b.h / 2;
    angle += part / 2;
  }
}

function layoutGrid(boxes: Box[], gap: number, across: number): void {
  const cols = Math.ceil(Math.sqrt(boxes.length));
  const widths: number[] = [];
  const heights: number[] = [];
  boxes.forEach((b, i) => {
    widths[i % cols] = Math.max(widths[i % cols] ?? 0, b.w);
    const row = Math.floor(i / cols);
    heights[row] = Math.max(heights[row] ?? 0, b.h);
  });
  const offset = (sizes: number[], i: number, room: number) => sizes.slice(0, i).reduce((sum, s) => sum + s + room, 0);
  boxes.forEach((b, i) => {
    b.x = offset(widths, i % cols, across);
    b.y = offset(heights, Math.floor(i / cols), gap);
  });
}

/** Spring model (Fruchterman-Reingold), starting on a circle so the result is always the same. */
function layoutForce(boxes: Box[], graph: Graph, gap: number): void {
  if (boxes.length < 2) return;
  layoutCircle(boxes, gap);
  const ideal = boxes.reduce((sum, b) => sum + diagonal(b), 0) / boxes.length + gap;
  const steps = boxes.length > 150 ? 120 : 300;
  const index = new Map(boxes.map((b, i) => [b.id, i]));
  for (let step = 0; step < steps; step++) {
    const limit = ideal * 0.5 * (1 - step / steps);
    const force = boxes.map(() => [0, 0]);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        const dx = a.x + a.w / 2 - b.x - b.w / 2 || 0.01 * (i + 1);
        const dy = a.y + a.h / 2 - b.y - b.h / 2 || 0.01 * (j + 1);
        const dist = Math.hypot(dx, dy);
        let pull = (ideal * ideal) / dist;
        if (graph.near.get(a.id)!.includes(b.id)) pull -= (dist * dist) / ideal;
        const [fx, fy] = [(dx / dist) * pull, (dy / dist) * pull];
        force[i][0] += fx;
        force[i][1] += fy;
        force[j][0] -= fx;
        force[j][1] -= fy;
      }
    }
    for (const b of boxes) {
      const [fx, fy] = force[index.get(b.id)!];
      const len = Math.hypot(fx, fy) || 1;
      b.x += (fx / len) * Math.min(len, limit);
      b.y += (fy / len) * Math.min(len, limit);
    }
  }
}

/** Pushes overlapping boxes apart, along the axis where they overlap the least. */
export function removeOverlaps(boxes: Box[], gap: number): void {
  for (let pass = 0; pass < 300; pass++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + gap;
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + gap;
        if (ox <= 0.5 || oy <= 0.5) continue;
        moved = true;
        if (ox < oy) {
          const dir = a.x + a.w / 2 <= b.x + b.w / 2 ? 1 : -1;
          a.x -= (dir * ox) / 2;
          b.x += (dir * ox) / 2;
        } else {
          const dir = a.y + a.h / 2 <= b.y + b.h / 2 ? 1 : -1;
          a.y -= (dir * oy) / 2;
          b.y += (dir * oy) / 2;
        }
      }
    }
    if (!moved) return;
  }
}

/** Gives the same coordinate to values that are almost equal. */
function alignClose(boxes: Box[], axis: 'x' | 'y', tolerance: number): void {
  const sorted = [...boxes].sort((a, b) => a[axis] - b[axis]);
  let group: Box[] = [];
  const flush = () => {
    if (!group.length) return;
    const value = Math.round(group.reduce((sum, b) => sum + b[axis], 0) / group.length / 10) * 10;
    for (const b of group) b[axis] = value;
    group = [];
  };
  for (const b of sorted) {
    if (group.length && b[axis] - group[0][axis] > tolerance) flush();
    group.push(b);
  }
  flush();
}

const isFrame = (n: AppNode) => n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape);

/** The innermost frame each element is in (by its center), for elements and for the frames themselves. */
export function framesOf(nodes: AppNode[], fontSize: number): Map<string, string> {
  const boxes = nodes.map((n) => ({ n, ...n.position, ...tableSize(n, fontSize) }));
  const frames = boxes.filter((b) => isFrame(b.n)).sort((a, b) => a.width * a.height - b.width * b.height);
  const parents = new Map<string, string>();
  for (const b of boxes) {
    const [cx, cy] = [b.x + b.width / 2, b.y + b.height / 2];
    const own = frames.indexOf(b);
    // A frame only goes inside a bigger one, so there are no cycles.
    const parent = frames.find((f, i) => i > own && cx > f.x && cx < f.x + f.width && cy > f.y && cy < f.y + f.height);
    if (parent) parents.set(b.n.id, parent.n.id);
  }
  return parents;
}

/** Everything inside those frames, at any depth. */
export function contentsOf(frameIds: Set<string>, nodes: AppNode[], fontSize: number): Set<string> {
  const parents = framesOf(nodes, fontSize);
  const found = new Set<string>();
  for (const n of nodes) {
    for (let p = parents.get(n.id); p; p = parents.get(p)) if (frameIds.has(p)) found.add(n.id);
  }
  return found;
}

/** Room a frame leaves around its contents, enough for a line with its text to go around them; the title goes on top. */
const FRAME_PAD = { side: 36, top: 74, bottom: 46 };
const MAX_TITLE_ROOM = 520;

/**
 * Arranges what is inside each frame first, and then the frames as if they were single elements,
 * so no element leaves its environment and no two environments overlap.
 */
function arrangeFrames(id: ArrangeId, nodes: AppNode[], edges: AppEdge[], options: { fontSize: number; kind: DiagramKind; spacing: Spacing }): AppNode[] {
  const parents = framesOf(nodes, options.fontSize);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const childrenOf = (parent?: string) => nodes.filter((n) => parents.get(n.id) === parent).map((n) => n.id);
  const shift = (key: string, dx: number, dy: number) => {
    const n = byId.get(key)!;
    byId.set(key, { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } });
    for (const child of childrenOf(key)) shift(child, dx, dy);
  };
  const place = (parent?: string) => {
    const ids = childrenOf(parent);
    if (!ids.length) return;
    for (const key of ids) if (isFrame(byId.get(key)!)) place(key);
    // The element of this level that has (or is) the end of a line.
    const here = new Set(ids);
    const lift = (key: string) => {
      let at: string | undefined = key;
      while (at && !here.has(at)) at = parents.get(at);
      return at;
    };
    const lines = edges.flatMap((e) => {
      const [source, target] = [lift(e.source), lift(e.target)];
      return source && target && source !== target ? [{ ...e, source, target } as AppEdge] : [];
    });
    const boxes = ids.map((key) => {
      const n = byId.get(key)!;
      if (!isFrame(n)) return n;
      // The title makes the room on top bigger than below. With the same on both sides, the contents
      // end up at the height of the elements next to the frame and the lines between them are straight.
      const size = tableSize(n, options.fontSize);
      const [width, height] = [size.width, size.height + FRAME_PAD.top - FRAME_PAD.bottom];
      return { ...n, width, height, measured: { width, height }, data: { ...n.data, shape: 'process' } } as AppNode;
    });
    for (const n of arrange(id, boxes, lines, options).nodes) {
      const old = byId.get(n.id)!.position;
      shift(n.id, n.position.x - old.x, n.position.y - old.y);
    }
    if (!parent) return;
    const b = bounds(
      ids.map((key) => {
        const n = byId.get(key)!;
        const s = tableSize(n, options.fontSize);
        return { id: key, ...n.position, w: s.width, h: s.height };
      }),
    );
    // Wide enough for its title to fit, in two lines, at one side of a line that comes in through the middle.
    const own = byId.get(parent)!;
    const title = own.type === 'shape' && own.data.shape === 'lane' ? 0 : Math.min(frameTitleWidth(own, options.fontSize) * 1.15 + 34, MAX_TITLE_ROOM);
    const width = Math.max(b.width + FRAME_PAD.side * 2, Math.round(title));
    const height = b.height + FRAME_PAD.top + FRAME_PAD.bottom;
    byId.set(parent, { ...byId.get(parent)!, position: { x: b.left - Math.round((width - b.width) / 2), y: b.top - FRAME_PAD.top }, width, height, measured: { width, height } });
  };
  place();
  return nodes.map((n) => byId.get(n.id)!);
}

/**
 * Rearranges a diagram. With `only`, just those elements move and the group stays where it was.
 * Lines are reconnected on the sides that face each other afterwards.
 */
export function arrange(
  id: ArrangeId,
  nodes: AppNode[],
  edges: AppEdge[],
  options: { fontSize: number; kind: DiagramKind; spacing: Spacing; only?: Set<string> },
): { nodes: AppNode[]; edges: AppEdge[] } {
  const { fontSize, kind, only } = options;
  const factor = SPACING_FACTOR[options.spacing];
  const reconnect = (arranged: AppNode[]) => ({
    nodes: arranged,
    edges: routeLinks(arranged, orientEdges(arranged, edges, fontSize), fontSize),
  });
  if (id === 'mind' || id === 'mind-right') return reconnect(layoutMind(nodes, edges, { fontSize, spacing: options.spacing, sides: id === 'mind' ? 'both' : 'right' }));
  if (id === 'lanes') return reconnect(arrangeLanes(nodes, edges, { fontSize, spacing: options.spacing }));
  const movable = nodes.filter((n) => !isFrame(n) && n.type !== 'lifeline' && (!only || only.has(n.id)));
  if (id === 'lines' || movable.length === 0) return reconnect(nodes);

  if (NESTED_KINDS.has(kind) && !only && nodes.some(isFrame)) return reconnect(arrangeFrames(id, nodes, edges, options));

  const boxes: Box[] = movable.map((n) => {
    const size = tableSize(n, fontSize);
    return { id: n.id, x: n.position.x, y: n.position.y, w: size.width, h: size.height };
  });
  const before = bounds(boxes);
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const graph = graphOf(boxes, edges, kind === 'class');
  // Tables are joined on their left and right sides: they need more room across than down.
  const gap = (kind === 'er' ? 70 : 50) * factor;
  const lineGap = Math.max((kind === 'er' ? 140 : 90) * factor, kind === 'er' ? 84 : 40);
  // The lines between tables always run across, so their texts need room in every arrangement.
  const across = kind === 'er' ? Math.max(lineGap, textRoom(movable, edges, fontSize)) : lineGap;

  switch (id) {
    case 'flow-tb':
    case 'flow-lr':
      for (const n of layoutTables(movable, edges, fontSize, kind, { vertical: id === 'flow-tb', spacing: factor })) {
        Object.assign(byId.get(n.id)!, n.position);
      }
      break;
    case 'tree-tb':
    case 'tree-lr':
    case 'radial': {
      const trees = forest(boxes, graph);
      for (const tree of trees) {
        if (id === 'radial') layoutRadial(tree, byId, gap);
        else layoutTree(tree, byId, id === 'tree-tb', id === 'tree-tb' ? Math.max(lineGap * 0.6, across > lineGap ? across : 0) : gap, id === 'tree-tb' ? gap * 1.3 : Math.max(lineGap, textRoom(movable, edges, fontSize)));
      }
      pack(trees.map((t) => [...t.depth.keys()].map((k) => byId.get(k)!)), lineGap);
      break;
    }
    case 'force': {
      // One group at a time: nothing would pull unrelated elements back, so they would drift far away.
      const groups = forest(boxes, graph).map((t) => [...t.depth.keys()].map((k) => byId.get(k)!));
      for (const group of groups) {
        layoutForce(group, graph, gap);
        removeOverlaps(group, gap);
      }
      pack(groups, lineGap);
      break;
    }
    case 'circle':
    case 'grid': {
      // Related elements next to each other.
      const order = forest(boxes, graph).flatMap((t) => [...t.depth.keys()].map((k) => byId.get(k)!));
      if (id === 'circle') layoutCircle(order, gap);
      else layoutGrid(order, lineGap, across);
      removeOverlaps(order, gap / 2);
      break;
    }
    case 'tidy':
      alignClose(boxes, 'x', 40);
      alignClose(boxes, 'y', 40);
      removeOverlaps(boxes, gap);
      break;
  }

  // Keep the group's corner where it was, so the diagram does not jump.
  const after = bounds(boxes);
  const placed = new Map(
    boxes.map((b) => [b.id, { x: Math.round(b.x - after.left + before.left), y: Math.round(b.y - after.top + before.top) }]),
  );
  const arranged = nodes.map((n) => (placed.has(n.id) ? { ...n, position: placed.get(n.id)! } : n));

  // Frames (system boundary, partition) follow the elements they contained.
  const inside = (frame: AppNode) => {
    const f = { ...frame.position, ...tableSize(frame, fontSize) };
    return nodes.filter((n) => {
      if (isFrame(n)) return false;
      const s = tableSize(n, fontSize);
      const [cx, cy] = [n.position.x + s.width / 2, n.position.y + s.height / 2];
      return cx > f.x && cx < f.x + f.width && cy > f.y && cy < f.y + f.height;
    });
  };
  const result = arranged.map((frame) => {
    if (!isFrame(frame) || id === 'tidy') return frame;
    const ids = new Set(inside(frame).map((n) => n.id));
    if (!ids.size || ![...ids].some((i) => placed.has(i))) return frame;
    const b = bounds(
      arranged
        .filter((n) => ids.has(n.id))
        .map((n) => {
          const s = tableSize(n, fontSize);
          return { id: n.id, ...n.position, w: s.width, h: s.height };
        }),
    );
    const width = b.width + 60;
    const height = b.height + 80;
    return { ...frame, position: { x: b.left - 30, y: b.top - 50 }, width, height, measured: { width, height } };
  });
  return reconnect(result as AppNode[]);
}
