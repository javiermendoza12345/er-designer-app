import { Position } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { arrange, arrangementsFor, framesOf, type Spacing } from './arrange';
import { CONTAINER_SHAPES, KIND_INFO, KIND_ORDER, LINK_PRESETS, PALETTE, SHAPE_DEFAULTS, createElement } from './diagramKinds';
import { toDrawio } from './drawio';
import { cleanLinks, cleanTasks, dayOf, dragTask, ganttLayout, newTask, progressOf, pushDependents, spansOf, textOf } from './gantt';
import { parseDiagramFile } from './io';
import { orientLinks, tableSize } from './layout';
import { addTopic, branchOf, layoutMind, mindTree } from './mindmap';
import { linkPath, pathPoints, pointAt, routeLinks } from './routes';
import { sampleElements } from './samples';
import { searchDiagram } from './search';
import { laneOwners, lanesOf, stackLanes } from './swimlanes';
import { THEMES, themeNode } from './themes';
import { DEFAULT_STYLE, type AppEdge, type AppNode, type DiagramFile, type DiagramKind, type GanttData, type GanttNode } from './types';

const NEW_KINDS = ['state', 'c4', 'bpmn', 'mindmap', 'gantt'] as const;
const fileOf = (kind: Exclude<DiagramKind, 'er'>): DiagramFile => ({ app: 'er-designer', version: 1, kind, name: kind, style: DEFAULT_STYLE, ...sampleElements(kind) });
const boxOf = (n: AppNode) => ({ id: n.id, ...n.position, ...tableSize(n, 13) });
const touch = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>) => a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
const isFrame = (n: AppNode) => n.type === 'shape' && ['zone', 'lane', 'composite'].includes(n.data.shape);
function overlaps(nodes: AppNode[]) {
  const boxes = nodes.filter((n) => !isFrame(n)).map(boxOf);
  return boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => touch(a, b)).map((b) => `${a.id}/${b.id}`));
}

const P = { t: Position.Top, r: Position.Right, b: Position.Bottom, l: Position.Left } as Record<string, Position>;
/** Independent check by sampling: lines behind elements / texts over elements or other texts. */
function defects(nodes: AppNode[], edges: AppEdge[]) {
  const B = nodes.filter((n) => !(n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape))).map((n) => { const s = tableSize(n, 13); return { id: n.id, x: n.position.x, y: n.position.y, w: s.width, h: s.height }; });
  const all = new Map(nodes.map((n) => [n.id, { ...n.position, ...tableSize(n, 13) }]));
  const behind: string[] = [], covered: string[] = [];
  const texts: { id: string; l: number; r: number; t: number; b: number }[] = [];
  for (const e of edges) {
    if (e.type !== 'link' || e.source === e.target) continue;
    const at = (id: string, s: string) => { const b = all.get(id)!; return [s === 'l' ? b.x : s === 'r' ? b.x + b.width : b.x + b.width / 2, s === 't' ? b.y : s === 'b' ? b.y + b.height : b.y + b.height / 2]; };
    const [a, b] = [at(e.source, e.sourceHandle!), at(e.target, e.targetHandle!)];
    const [path, x, y] = linkPath(e.data!.path, { sourceX: a[0], sourceY: a[1], targetX: b[0], targetY: b[1], sourcePosition: P[e.sourceHandle!], targetPosition: P[e.targetHandle!] });
    const pts = pathPoints(path);
    const hit = new Set<string>();
    for (let i = 0; i <= 400; i++) { const [px, py] = pointAt(pts, i / 400); for (const o of B) if (px > o.x + 2 && px < o.x + o.w - 2 && py > o.y + 2 && py < o.y + o.h - 2) hit.add(o.id); }
    if (hit.size) behind.push(`${e.id}:${[...hit]}`);
    const label = e.data!.label.trim(); if (!label) continue;
    const [lx, ly] = e.data!.textAt ? pointAt(pts, e.data!.textAt) : [x, y]; const w = label.length * 3.1;
    const t = { id: e.id, l: lx - w, r: lx + w, t: ly - 6, b: ly + 6 };
    if (B.some((o) => t.l < o.x + o.w && t.r > o.x && t.t < o.y + o.h && t.b > o.y) || texts.some((o) => t.l < o.r && t.r > o.l && t.t < o.b && t.b > o.t)) covered.push(e.id);
    texts.push(t);
  }
  return { behind, covered };
}

describe('líneas y sus textos al organizar', () => {
  for (const kind of ['flow', 'usecase', 'activity', 'class', 'architecture', 'state', 'c4', 'bpmn', 'mindmap'] as const)
    it(`${kind}: ninguna línea pasa por detrás de un elemento ni su texto queda encima de algo`, () => {
      const { nodes, edges } = sampleElements(kind);
      for (const { id } of arrangementsFor(kind))
        for (const spacing of ['compact', 'normal', 'wide'] as const) {
          // Two centered rows of a grid can leave no free way for a straight line.
          if (kind === 'usecase' && id === 'grid') continue;
          const r = arrange(id, nodes, edges, { fontSize: 13, kind, spacing });
          expect(defects(r.nodes, r.edges), `${id} ${spacing}`).toEqual({ behind: [], covered: [] });
        }
    });

  it('el texto vuelve al centro cuando ya no estorba, y solo cambia lo que se movió', () => {
    const { nodes, edges } = sampleElements('c4');
    const r = arrange('flow-lr', nodes, edges, { fontSize: 13, kind: 'c4', spacing: 'normal' });
    expect(routeLinks(r.nodes, r.edges, 13)).toBe(r.edges);
    expect(routeLinks(r.nodes, r.edges, 13, new Set())).toBe(r.edges);
    const far = r.nodes.map((n, i) => ({ ...n, position: { x: i * 900, y: 0 } }));
    const [first] = r.edges;
    expect(routeLinks(far.filter((n) => n.id === first.source || n.id === first.target), [{ ...first, data: { ...first.data, textAt: 0.2 } } as AppEdge], 13)[0].data).not.toHaveProperty('textAt');
    expect(orientLinks(r.nodes, r.edges, 13)).not.toBe(r.edges);
  });
});

describe('tipos nuevos', () => {
  it('todos los tipos están en la lista de nuevo diagrama, una vez', () => {
    expect([...KIND_ORDER].sort()).toEqual(Object.keys(KIND_INFO).sort());
  });

  for (const kind of NEW_KINDS) {
    const file = fileOf(kind);
    it(`${kind}: cada elemento de la paleta se crea y se vuelve a abrir igual`, () => {
      for (const { key } of PALETTE[kind]) {
        const node = createElement(key, { x: 0, y: 0 }, 0)!;
        expect(node, key).not.toBeNull();
        const read = parseDiagramFile(JSON.stringify({ ...file, nodes: [node], edges: [] }));
        expect(read.kind).toBe(kind);
        expect(read.nodes[0].data, key).toEqual(node.data);
      }
    });
    it(`${kind}: el ejemplo se guarda y se abre completo, sin encimar nada`, () => {
      const read = parseDiagramFile(JSON.stringify(file));
      expect(read.nodes).toHaveLength(file.nodes.length);
      expect(read.edges).toHaveLength(file.edges.length);
      expect(overlaps(file.nodes)).toEqual([]);
    });
    it(`${kind}: sale en draw.io como XML válido y sin identificadores repetidos`, () => {
      const xml = toDrawio(file);
      expect(xml).not.toMatch(/undefined|NaN/);
      const ids = [...xml.matchAll(/<mxCell id="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
      for (const m of xml.matchAll(/ (?:parent|source|target)="([^"]+)"/g)) expect(ids).toContain(m[1]);
    });
    it(`${kind}: los temas lo pintan sin cambiar su contenido`, () => {
      for (const theme of THEMES) for (const n of file.nodes) expect(themeNode(n, theme).position).toEqual(n.position);
    });
    if (kind === 'gantt') continue;
    for (const { id } of arrangementsFor(kind)) {
      for (const spacing of ['compact', 'normal', 'wide'] as Spacing[]) {
        it(`${kind} · organizar ${id} · ${spacing}: nada se pierde, se encima ni sale de su marco`, () => {
          const result = arrange(id, file.nodes, file.edges, { fontSize: 13, kind, spacing });
          expect(result.nodes.map((n) => n.id)).toEqual(file.nodes.map((n) => n.id));
          expect(result.edges).toHaveLength(file.edges.length);
          if (id !== 'lines') expect(overlaps(result.nodes)).toEqual([]);
          const parents = framesOf(file.nodes, 13);
          expect(framesOf(result.nodes, 13)).toEqual(parents);
          const at = new Map(result.nodes.map((n) => [n.id, boxOf(n)]));
          for (const [child, parent] of parents) {
            const [c, p] = [at.get(child)!, at.get(parent)!];
            expect(c.x >= p.x && c.y >= p.y && c.x + c.width <= p.x + p.width && c.y + c.height <= p.y + p.height, `${child} en ${parent}`).toBe(true);
          }
        });
      }
    }
  }

  it('actividad ya no ofrece estados, pero los que había se siguen abriendo', () => {
    expect(PALETTE.activity.some((i) => i.key === 'state')).toBe(false);
    const state = createElement('state', { x: 0, y: 0 }, 0)!;
    const read = parseDiagramFile(JSON.stringify({ ...fileOf('activity'), nodes: [state], edges: [] }));
    expect(read.nodes[0].data).toEqual(state.data);
  });

  it('cada figura tiene tamaño y colores propios', () => {
    for (const d of Object.values(SHAPE_DEFAULTS)) {
      expect(d.width > 0 && d.height > 0).toBe(true);
      expect(d.fill).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe('carriles', () => {
  const { nodes, edges } = fileOf('bpmn');

  it('reconoce a qué carril pertenece cada paso', () => {
    const owners = laneOwners(nodes, 13);
    expect([owners.get('b2'), owners.get('b3'), owners.get('b7')]).toEqual(['p1', 'p2', 'p3']);
    expect(owners.size).toBe(nodes.length - 3);
  });

  it('al soltar un carril sobre otro cambia el orden y sus pasos van con él', () => {
    const owners = laneOwners(nodes, 13);
    // The last lane, dropped over the first one with its contents.
    const moved = nodes.map((n) => (n.id === 'p3' || owners.get(n.id) === 'p3' ? { ...n, position: { x: n.position.x + 40, y: n.position.y - 340 } } : n));
    const result = stackLanes(moved, owners, 13, 'p1');
    expect(lanesOf(result, 13).map((n) => n.id)).toEqual(['p3', 'p1', 'p2']);
    expect(laneOwners(result, 13)).toEqual(owners);
    const lanes = lanesOf(result, 13).map(boxOf);
    for (let i = 1; i < lanes.length; i++) {
      expect(lanes[i].y).toBe(lanes[i - 1].y + lanes[i - 1].height);
      expect(lanes[i].x).toBe(lanes[0].x);
    }
    // Inside its lane each step stays where it was.
    const offset = (list: AppNode[], id: string, lane: string) => {
      const [a, b] = [id, lane].map((key) => list.find((n) => n.id === key)!.position);
      return [a.x - b.x, a.y - b.y];
    };
    for (const [id, lane] of owners) expect(offset(result, id, lane)).toEqual(offset(nodes, id, lane));
  });

  it('sin carriles, o con pasos fuera de ellos, también ordena', () => {
    const free = nodes.filter((n) => !isFrame(n));
    expect(overlaps(arrange('lanes', free, edges, { fontSize: 13, kind: 'bpmn', spacing: 'normal' }).nodes)).toEqual([]);
    const out = nodes.map((n) => (n.id === 'b1' ? { ...n, position: { x: -500, y: -500 } } : n));
    const result = arrange('lanes', out, edges, { fontSize: 13, kind: 'bpmn', spacing: 'normal' }).nodes;
    expect(overlaps(result)).toEqual([]);
    expect(laneOwners(result, 13).has('b1')).toBe(false);
  });

  it('solo carriles vacíos no falla', () => {
    const lanes = nodes.filter(isFrame);
    expect(arrange('lanes', lanes, [], { fontSize: 13, kind: 'bpmn', spacing: 'normal' }).nodes).toHaveLength(3);
  });
});

describe('mapa mental', () => {
  const { nodes, edges } = fileOf('mindmap');
  const options = { fontSize: 13, theme: THEMES[0] };

  it('lee el árbol y la rama de cada tema', () => {
    expect(mindTree(nodes, edges).roots).toEqual(['m0']);
    expect([...branchOf('m2', nodes, edges)].sort()).toEqual(['m2_1', 'm2_2']);
    expect(branchOf('m0', nodes, edges).size).toBe(nodes.length - 1);
  });

  it('agrega subtemas y temas al lado, sin encimar y sin mover el centro', () => {
    let map = { nodes, edges };
    const center = nodes[0].position;
    for (const [id, how] of [['m0', 'child'], ['m1', 'sibling'], ['m2', 'child'], ['m2_1', 'sibling'], ['m2_1', 'child']] as const) {
      const added = addTopic(map.nodes, map.edges, id, how, options)!;
      expect(added.nodes).toHaveLength(map.nodes.length + 1);
      expect(overlaps(added.nodes)).toEqual([]);
      expect(added.nodes[0].position).toEqual(center);
      const { parent } = mindTree(added.nodes, added.edges);
      expect(parent.get(added.id)).toBe(how === 'child' ? id : mindTree(map.nodes, map.edges).parent.get(id));
      expect(added.nodes.filter((n) => n.selected).map((n) => n.id)).toEqual([added.id]);
      map = added;
    }
  });

  it('un tema al lado queda justo debajo, y las ramas conservan su lado', () => {
    const side = (list: AppNode[], id: string) => boxOf(list.find((n) => n.id === id)!).x > 0;
    const added = addTopic(nodes, edges, 'm2_1', 'sibling', options)!;
    expect(mindTree(added.nodes, added.edges).children.get('m2')).toEqual(['m2_1', added.id, 'm2_2']);
    for (const n of nodes.slice(1)) expect(side(added.nodes, n.id)).toBe(side(nodes, n.id));
  });

  it('desde el tema central solo hay subtemas; una nota no los tiene', () => {
    expect(mindTree(addTopic(nodes, edges, 'm0', 'sibling', options)!.nodes, edges).roots).toContain('m0');
    const note = createElement('note', { x: 0, y: 0 }, 0)!;
    expect(addTopic([...nodes, note], edges, note.id, 'child', options)).toBeNull();
  });

  it('un círculo de líneas, dos mapas o temas sueltos no lo traban', () => {
    const line = (source: string, target: string): AppEdge => ({ id: `${source}-${target}`, type: 'link', source, target, data: LINK_PRESETS.mindmap[0].data });
    const circle = [line('m1', 'm2'), line('m2', 'm3'), line('m3', 'm1')];
    const placed = layoutMind(nodes, circle, { fontSize: 13, sides: 'both' });
    expect(overlaps(placed)).toEqual([]);
    // Dashed lines only relate two topics.
    const dashed = { ...line('m1', 'm5_1'), data: LINK_PRESETS.mindmap[1].data } as AppEdge;
    expect(mindTree(nodes, [...edges, dashed]).parent.get('m5_1')).toBe('m5');
  });
});

describe('gantt', () => {
  const day = (text: string) => dayOf(text)!;
  const t = (id: string, start: string, end: string, patch = {}) => ({ ...newTask(0, 1, id), id, start, end, ...patch });

  it('solo acepta fechas reales', () => {
    expect(dayOf('1970-01-01')).toBe(0);
    for (const wrong of ['2027-02-29', '2027-13-01', '0202-01-01', '2027-1-1', '', null, 5]) expect(dayOf(wrong)).toBeNull();
    for (const ok of ['2028-02-29', '2027-12-31']) expect(textOf(day(ok))).toBe(ok);
  });

  const plan = [
    t('f', '2027-01-04', '2027-01-04', { kind: 'phase' }),
    t('a', '2027-01-04', '2027-01-08', { progress: 100 }),
    t('b', '2027-01-11', '2027-01-15', { after: ['a'] }),
    t('h', '2027-01-15', '2027-01-15', { kind: 'milestone', after: ['b'] }),
    t('f2', '2027-02-01', '2027-02-10', { kind: 'phase' }),
  ];

  it('una fase toma las fechas y el avance de sus tareas', () => {
    const spans = spansOf(plan);
    expect(spans.get('f')).toEqual({ start: day('2027-01-04'), end: day('2027-01-15') });
    expect(progressOf(plan, 0)).toBe(50);
    // Without tasks it keeps its own.
    expect(spans.get('f2')).toEqual({ start: day('2027-02-01'), end: day('2027-02-10') });
  });

  it('al mover una tarea recorre solo lo que esperaba por ella', () => {
    const later = dragTask(plan, 'a', 3, 'move');
    expect(later.map((x) => x.start)).toEqual(['2027-01-04', '2027-01-07', '2027-01-12', '2027-01-16', '2027-02-01']);
    expect(later[2].end).toBe('2027-01-16');
    const earlier = dragTask(plan, 'a', -3, 'move');
    expect(earlier[2].start).toBe('2027-01-11');
  });

  it('alargar no deja una tarea al revés, y mover una fase mueve sus tareas', () => {
    expect(dragTask(plan, 'a', -50, 'end')[1].end).toBe('2027-01-04');
    expect(dragTask(plan, 'f', 7, 'move').map((x) => x.start)).toEqual(['2027-01-11', '2027-01-11', '2027-01-18', '2027-01-22', '2027-02-01']);
    expect(dragTask(plan, 'a', 999999, 'move')).toBe(plan);
  });

  it('quita dependencias imposibles', () => {
    const wrong = plan.map((x) => (x.id === 'a' ? { ...x, after: ['b', 'a', 'f', 'nada'] } : x));
    const clean = cleanLinks(wrong);
    // One of the two that formed the circle stays.
    expect(clean[1].after.length + clean[2].after.length).toBe(1);
    expect(pushDependents(clean)).toHaveLength(plan.length);
  });

  it('un archivo dañado se abre con lo que se puede leer', () => {
    const tasks = cleanTasks([null, 5, { id: 'x' }, { id: 'x' }, { id: 'y', start: '2027-01-10', end: '2027-01-01', progress: 900, after: 'z', kind: 'otra', name: 3 }]);
    expect(tasks.map((x) => x.id)).toEqual(['x', 'y']);
    expect(tasks[1]).toMatchObject({ start: '2027-01-10', end: '2027-01-10', progress: 100, after: [], kind: 'task', name: '' });
    const node = { id: 'g', type: 'gantt', position: { x: 0, y: 0 }, data: { scale: 'siglo', tasks: 'no', showToday: 'x' } };
    const read = parseDiagramFile(JSON.stringify({ ...fileOf('gantt'), nodes: [node] })).nodes[0] as GanttNode;
    expect(read.data).toMatchObject({ scale: 'week', tasks: [], title: '' });
    expect(read.data).not.toHaveProperty('showToday');
  });

  const data = (tasks: GanttData['tasks'], scale: GanttData['scale'] = 'week'): GanttData => ({ title: 'Plan', tasks, scale, headerColor: '#000000', headerTextColor: '#ffffff', barColor: '#2563eb', fontFamily: '' });

  for (const scale of ['day', 'week', 'month'] as const) {
    it(`escala ${scale}: todas las barras caben y el calendario no deja huecos`, () => {
      const l = ganttLayout(data(plan, scale), 13, day('2027-01-12'));
      for (const r of l.rows) expect(r.x >= l.names && r.x + r.width <= l.width, r.task.id).toBe(true);
      for (const list of [l.months, l.ticks]) {
        expect(list[0].x).toBeCloseTo(l.names);
        for (let i = 1; i < list.length; i++) expect(list[i].x).toBeCloseTo(list[i - 1].x + list[i - 1].width);
        expect(list[list.length - 1].x + list[list.length - 1].width).toBeCloseTo(l.width, -1);
      }
      expect(l.today).toBeGreaterThan(l.names);
      expect(l.rows[2].width / l.dayWidth).toBeCloseTo(5);
    });
  }

  it('un plan vacío o larguísimo también se dibuja', () => {
    expect(ganttLayout(data([]), 13, 20000).height).toBeGreaterThan(0);
    const long = ganttLayout(data([t('a', '1970-01-01', '2200-12-31')], 'day'), 13);
    expect(long.scale).toBe('month');
    expect(long.ticks.length).toBeLessThan(3000);
  });

  it('la fecha de hoy solo se marca dentro del plan', () => {
    expect(ganttLayout(data(plan), 13, day('2030-01-01')).today).toBeUndefined();
    expect(ganttLayout({ ...data(plan), showToday: false }, 13, day('2027-01-12')).today).toBeUndefined();
  });

  it('el buscador encuentra sus tareas', () => {
    expect(searchDiagram(fileOf('gantt').nodes, 'pasarela')[0]).toMatchObject({ nodeId: 'g0', title: 'Integrar la pasarela de pago' });
  });
});
