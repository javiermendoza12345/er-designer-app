import { Position, type InternalNode } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { arrange, arrangementsFor } from './arrange';
import { CONTAINER_SHAPES } from './diagramKinds';
import { relationLanes, relationPath, relationTexts } from './lanes';
import { frameTitleWidth, tableSize } from './layout';
import { linkPath, pathPoints, pointAt, type Point } from './routes';
import { sampleElements } from './samples';
import { keepSame, placeTexts, titlePlaces } from './textPlaces';
import type { AppEdge, AppNode, RelationEdge, TableNode } from './types';

const SPACINGS = ['compact', 'normal', 'wide'] as const;
const LOOK = { notation: 'crow', rounded: false, fontSize: 13 } as const;

/** A schema where many tables point to the same ones, with a name on every relation. */
function schema() {
  const names = ['PAIS', 'CIUDAD', 'CLIENTE', 'PEDIDO', 'PRODUCTO', 'DETALLE', 'FACTURA', 'PAGO', 'ENVIO', 'ALMACEN', 'PROVEEDOR', 'EMPLEADO'];
  const links = [[0, 1], [1, 2], [2, 3], [3, 5], [4, 5], [3, 6], [6, 7], [3, 8], [9, 8], [10, 4], [11, 3], [1, 9], [1, 10], [2, 7], [0, 10], [11, 8], [2, 6]];
  const nodes = names.map((name, i): TableNode => ({
    id: name, type: 'table', position: { x: (i % 4) * 300, y: Math.floor(i / 4) * 300 },
    data: {
      name, headerColor: '#334155', headerTextColor: '#ffffff', fontFamily: '',
      columns: ['ID', ...links.filter(([, to]) => to === i).map(([from]) => `ID_${names[from]}`), 'NOMBRE', 'FECHA'].map((c, j) => ({
        id: `${name}.${c}`, name: c, type: 'NUMBER', pk: j === 0, fk: c.startsWith('ID_'), nullable: false,
      })),
    },
  }));
  const edges = links.map(([a, b], i): RelationEdge => ({
    id: `e${i}`, type: 'relation', source: names[a], target: names[b], sourceHandle: `${names[a]}.ID-r`, targetHandle: `${names[b]}.ID_${names[a]}-l`,
    data: { sourceCard: 'one', targetCard: 'many', label: i % 2 ? 'pertenece a' : 'tiene registrados' },
  }));
  return { nodes, edges };
}

/** Stands in for the connection points React Flow measures. */
function measured(nodes: AppNode[]) {
  const all = new Map(nodes.map((n) => {
    const { width } = tableSize(n, 13);
    const columns = n.type === 'table' ? n.data.columns : [];
    const source = columns.flatMap((c, i) => (['l', 'r'] as const).map((s) => ({ id: `${c.id}-${s}`, x: s === 'l' ? -4 : width - 4, y: 34 + i * 26 + 9, width: 8, height: 8 })));
    return [n.id, { ...n, internals: { handleBounds: { source, target: [] } } } as unknown as InternalNode<AppNode>];
  }));
  return (id: string) => all.get(id);
}

function coveredRelations(nodes: AppNode[], edges: AppEdge[], moved: boolean) {
  const get = measured(nodes);
  const lanes = relationLanes(nodes, edges, get);
  const places = moved ? relationTexts(nodes, edges, lanes, get, LOOK) : new Map<string, Point>();
  const boxes = nodes.map((n) => ({ ...n.position, ...tableSize(n, 13) }));
  const texts: { l: number; r: number; t: number; b: number }[] = [];
  const bad = { table: 0, text: 0, line: 0 };
  const lines = edges.map((e) => {
    const at = (id: string, handle: string) => {
      const n = get(id)!;
      const h = n.internals.handleBounds!.source!.find((s) => s.id === handle)!;
      return [n.position.x + h.x + 4, n.position.y + h.y + 4, handle.endsWith('r') ? Position.Right : Position.Left] as const;
    };
    const [a, b] = [at(e.source, e.sourceHandle!), at(e.target, e.targetHandle!)];
    const [path, x, y] = relationPath({ sourceX: a[0], sourceY: a[1], sourcePosition: a[2], targetX: b[0], targetY: b[1], targetPosition: b[2] }, lanes.get(e.id), 'crow', false);
    return { e, middle: [x, y] as Point, points: pathPoints(path) };
  });
  for (const { e, middle } of lines) {
    const [x, y] = places.get(e.id) ?? middle;
    const w = e.data!.label.length * 3.1;
    const t = { l: x - w, r: x + w, t: y - 6, b: y + 6 };
    if (boxes.some((o) => t.l < o.x + o.width && t.r > o.x && t.t < o.y + o.height && t.b > o.y)) bad.table++;
    if (texts.some((o) => t.l < o.r && t.r > o.l && t.t < o.b && t.b > o.t)) bad.text++;
    if (lines.some((o) => o.e !== e && Array.from({ length: 601 }, (_, i) => pointAt(o.points, i / 600)).some(([px, py]) => px > t.l && px < t.r && py > t.t && py < t.b))) bad.line++;
    texts.push(t);
  }
  return bad;
}

describe('textos de las líneas entre tablas', () => {
  const { nodes, edges } = schema();
  for (const { id } of arrangementsFor('er'))
    for (const spacing of SPACINGS)
      it(`organizar ${id} · ${spacing}: los textos no quedan detrás de las tablas ni uno encima de otro`, () => {
        const r = arrange(id, nodes, edges, { fontSize: 13, kind: 'er', spacing });
        const bad = coveredRelations(r.nodes, r.edges, true);
        expect(bad.text).toBe(0);
        // These two keep the tables where they were: between two that are close, a long text does not fit.
        if (id === 'tidy' || id === 'lines') expect(bad.table).toBeLessThan(coveredRelations(r.nodes, r.edges, false).table);
        else expect(bad.table).toBe(0);
      });

  it('el que no estorba se queda en el centro de su línea', () => {
    const line = { id: 'a', points: [[0, 0], [400, 0]] as Point[], middle: [200, 0] as Point, text: { width: 80, height: 16 } };
    expect(placeTexts([line], [])).toEqual(new Map());
    const [x] = placeTexts([line], [{ left: 150, right: 250, top: -20, bottom: 20 }]).get('a')!;
    expect(x < 110 || x > 290).toBe(true);
  });

  it('una línea sin texto no necesita lugar', () => {
    expect(placeTexts([{ id: 'a', points: [[0, 0], [400, 0]], middle: [200, 0] }], [{ left: 0, right: 400, top: -9, bottom: 9 }]).size).toBe(0);
  });
});

/** Lines that go through the title of a frame, as it is shown. */
function struckTitles(nodes: AppNode[], edges: AppEdge[], moved: boolean) {
  const places = moved ? titlePlaces(nodes, edges, 13) : new Map();
  const all = new Map(nodes.map((n) => [n.id, { ...n.position, ...tableSize(n, 13) }]));
  const sides = { t: Position.Top, r: Position.Right, b: Position.Bottom, l: Position.Left };
  const out: string[] = [];
  for (const e of edges) {
    if (e.type !== 'link') continue;
    const at = (id: string, s: string) => {
      const b = all.get(id)!;
      return [s === 'l' ? b.x : s === 'r' ? b.x + b.width : b.x + b.width / 2, s === 't' ? b.y : s === 'b' ? b.y + b.height : b.y + b.height / 2];
    };
    const [a, b] = [at(e.source, e.sourceHandle!), at(e.target, e.targetHandle!)];
    const points = pathPoints(linkPath(e.data!.path, {
      sourceX: a[0], sourceY: a[1], targetX: b[0], targetY: b[1],
      sourcePosition: sides[e.sourceHandle as 't'], targetPosition: sides[e.targetHandle as 't'],
    })[0]);
    for (const n of nodes) {
      if (n.type !== 'shape' || !CONTAINER_SHAPES.has(n.data.shape) || n.data.shape === 'lane' || n.id === e.source || n.id === e.target) continue;
      const f = all.get(n.id)!;
      const place = places.get(n.id);
      const [from, to] = [f.x + (place?.left ?? 8), f.x + f.width - (place?.right ?? 8)];
      const width = Math.min(to - from, frameTitleWidth(n, 13));
      const start = n.data.shape === 'zone' || n.data.shape === 'server' ? from : (from + to - width) / 2;
      for (let i = 0; i <= 500; i++) {
        const [x, y] = pointAt(points, i / 500);
        if (x > start && x < start + width && y > f.y + 6 && y < f.y + 26) {
          out.push(`${e.id}/${n.id}`);
          break;
        }
      }
    }
  }
  return out;
}

describe('títulos de los marcos', () => {
  for (const kind of ['architecture', 'c4', 'state', 'usecase'] as const)
    for (const extra of ['', ' de producción en la región principal de la empresa'])
      it(`${kind}: ninguna línea cruza un título ${extra ? 'largo' : 'corto'} al organizar`, () => {
        const sample = sampleElements(kind);
        const nodes = sample.nodes.map((n) => (n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape) ? ({ ...n, data: { ...n.data, label: n.data.label + extra } } as AppNode) : n));
        for (const { id } of arrangementsFor(kind))
          for (const spacing of SPACINGS) {
            const r = arrange(id, nodes, sample.edges, { fontSize: 13, kind, spacing });
            const bad = struckTitles(r.nodes, r.edges, true);
            expect(bad, `${id} ${spacing}`).toEqual([]);
          }
      });

  it('sin una línea encima, el título no se mueve', () => {
    const { nodes } = sampleElements('c4');
    expect(titlePlaces(nodes, [], 13).size).toBe(0);
  });
});

it('el mapa sigue siendo el mismo mientras no cambia nada', () => {
  const before = new Map([['a', [1, 2] as Point]]);
  expect(keepSame(before, new Map([['a', [1, 2] as Point]]))).toBe(before);
  expect(keepSame(before, new Map([['a', [1, 3] as Point]]))).not.toBe(before);
});
