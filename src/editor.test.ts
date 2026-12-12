import { describe, expect, it } from 'vitest';
import { ARRANGEMENTS, arrange, contentsOf, framesOf, type Spacing } from './arrange';
import { generateOracleDdl } from './ddl';
import { CONTAINER_SHAPES, LINK_PRESETS, PALETTE, SHAPE_DEFAULTS, createElement } from './diagramKinds';
import { toDrawio } from './drawio';
import { htmlPage } from './ExportDialog';
import { writeFile } from './fileLinks';
import { convertAnswer, parseReading, toDiagram } from './imageImport';
import { diagramHash, parseDiagramFile, sampleDiagram } from './io';
import { layoutTables, tableSize } from './layout';
import { buildPdf, pageLayout } from './pdf';
import { sampleElements } from './samples';
import { searchDiagram } from './search';
import { buildDiagram, parseOracleScript } from './sqlImport';
import { THEMES, themeNode } from './themes';
import { DEFAULT_STYLE, isTable, newColumn, newTable, type AppEdge, type AppNode, type DiagramFile, type DiagramKind, type TableNode, type TableData } from './types';

const KINDS = ['flow', 'class', 'usecase', 'activity', 'sequence', 'architecture', 'tables'] as const;

function fileOf(kind: DiagramKind): DiagramFile {
  if (kind === 'er') return sampleDiagram();
  return { app: 'er-designer', version: 1, kind, name: kind, style: DEFAULT_STYLE, ...sampleElements(kind) };
}

/** A model with many tables, hubs, a self relation, two islands and a lone table. */
function bigModel(count = 30): { nodes: TableNode[]; edges: AppEdge[] } {
  const nodes = Array.from({ length: count }, (_, i) => {
    const t = newTable({ x: 0, y: 0 }, `TABLA_${i}`);
    t.id = `t${i}`;
    t.data.columns = Array.from({ length: 2 + (i % 9) }, (_, c) => ({ ...newColumn(`COL_${c}`), id: `t${i}c${c}`, pk: c === 0, fk: c === 1 }));
    return t;
  });
  const link = (a: number, b: number): AppEdge => ({
    id: `e${a}_${b}`,
    type: 'relation',
    source: `t${a}`,
    sourceHandle: `t${a}c0-r`,
    target: `t${b}`,
    targetHandle: `t${b}c1-l`,
    data: { sourceCard: 'one', targetCard: 'zero-many', label: '' },
  });
  const edges: AppEdge[] = [];
  for (let i = 1; i < count - 5; i++) edges.push(link(Math.floor(i / 4), i));
  edges.push(link(3, 3), link(count - 4, count - 3), link(0, 7));
  return { nodes, edges };
}

function overlaps(nodes: AppNode[]): string[] {
  const boxes = nodes
    .filter((n) => !(n.type === 'shape' && (CONTAINER_SHAPES.has(n.data.shape) || n.data.shape === 'package')))
    .map((n) => ({ id: n.id, ...n.position, ...tableSize(n, 13) }));
  const found: string[] = [];
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b) => {
      if (a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1) found.push(`${a.id}/${b.id}`);
    }),
  );
  return found;
}

describe('arquitectura', () => {
  const { nodes, edges } = fileOf('architecture');
  const frames = new Set(nodes.filter((n) => n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape)).map((n) => n.id));

  it('cada elemento de la paleta se puede crear y volver a abrir', () => {
    for (const { key } of PALETTE.architecture) {
      const node = createElement(key, { x: 0, y: 0 }, 0)!;
      expect(node, key).not.toBeNull();
      const file = { ...fileOf('architecture'), nodes: [node], edges: [] };
      const read = parseDiagramFile(JSON.stringify(file));
      expect(read.kind).toBe('architecture');
      expect(read.nodes[0].data).toEqual(node.data);
    }
  });

  it('reconoce qué hay dentro de cada ambiente, también anidado', () => {
    const parents = framesOf(nodes, 13);
    expect(parents.get('r1')).toBe('r0');
    expect(parents.get('r4')).toBe('r1');
    expect(parents.get('r3')).toBe('r0');
    expect(parents.has('r2')).toBe(false);
    expect(parents.has('r0')).toBe(false);
    expect([...contentsOf(new Set(['r0']), nodes, 13)].sort()).toEqual(['r1', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']);
  });

  it('dos ambientes del mismo tamaño y lugar no forman un ciclo', () => {
    const zone = nodes.find((n) => n.id === 'r0')!;
    const parents = framesOf([zone, { ...zone, id: 'copia' }], 13);
    expect(parents.size).toBe(1);
  });

  // Two environments side by side, with a line between them.
  const second = nodes.filter((n) => n.id !== 'r2' && n.id !== 'r9').map((n) => ({ ...n, id: `${n.id}b`, position: { x: n.position.x + 300, y: n.position.y + 900 } }) as AppNode);
  const both = [...nodes, ...second];
  const lines: AppEdge[] = [...edges, { ...edges[0], id: 'x', source: 'r4', target: 'r7b' } as AppEdge];

  for (const { id } of ARRANGEMENTS.filter((a) => a.id !== 'lines')) {
    it(`organizar ${id}: nada sale de su ambiente y los ambientes no se enciman`, () => {
      const result = arrange(id, both, lines, { fontSize: 13, kind: 'architecture', spacing: 'normal' });
      expect(framesOf(result.nodes, 13)).toEqual(framesOf(both, 13));
      const box = (key: string) => {
        const n = result.nodes.find((m) => m.id === key)!;
        return { ...n.position, ...tableSize(n, 13) };
      };
      for (const [child, parent] of framesOf(both, 13)) {
        const [c, p] = [box(child), box(parent)];
        expect(c.x >= p.x && c.y >= p.y && c.x + c.width <= p.x + p.width && c.y + c.height <= p.y + p.height, `${child} en ${parent}`).toBe(true);
      }
      // Elements outside an environment do not land on it.
      const top = ['r0', 'r0b', 'r2', 'r9'].map(box);
      top.forEach((a, i) => top.slice(i + 1).forEach((b) => expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false)));
    });
  }

  it('sale en draw.io con figuras propias y ambientes sin relleno', () => {
    const xml = toDrawio(fileOf('architecture'));
    for (const shape of ['module', 'internalStorage', 'cylinder3', 'datastore', 'ext', 'cube']) expect(xml).toContain(`shape=${shape};`);
    expect(xml.match(/fillColor=none/g)!.length).toBeGreaterThanOrEqual(frames.size);
    expect(xml).toContain('dashed=1;');
  });

  it('en draw.io las líneas entran a la cola por el lado correcto', () => {
    // direction=south turns the points a quarter: its left point ends up on top.
    const xml = toDrawio({ ...fileOf('architecture'), edges: edges.filter((e) => e.target === 'r5') });
    expect(xml).toContain('exitX=0.5;exitY=1;');
    expect(xml).toContain('entryX=0;entryY=0.5;');
  });

  it('las líneas del ejemplo usan los tipos de la lista', () => {
    const names = LINK_PRESETS.architecture.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    for (const e of edges) expect(LINK_PRESETS.architecture.some((p) => p.data.endMarker === (e.data as { endMarker: string }).endMarker)).toBe(true);
  });
});

describe('organizar', () => {
  const inputs: [string, DiagramKind, AppNode[], AppEdge[]][] = [
    ['modelo grande', 'er', bigModel().nodes, bigModel().edges],
    ['una tabla', 'er', bigModel(8).nodes.slice(0, 1), []],
    ...(['er', 'flow', 'class', 'usecase', 'activity', 'architecture', 'tables'] as const).map((k): [string, DiagramKind, AppNode[], AppEdge[]] => [k, k, fileOf(k).nodes, fileOf(k).edges]),
  ];
  for (const [label, kind, nodes, edges] of inputs) {
    for (const { id } of ARRANGEMENTS) {
      for (const spacing of ['compact', 'normal', 'wide'] as Spacing[]) {
        it(`${label} · ${id} · ${spacing}: sin encimar ni perder elementos`, () => {
          const result = arrange(id, nodes, edges, { fontSize: 13, kind, spacing });
          expect(result.nodes.map((n) => n.id).sort()).toEqual(nodes.map((n) => n.id).sort());
          expect(result.edges).toHaveLength(edges.length);
          for (const n of result.nodes) expect(Number.isFinite(n.position.x) && Number.isFinite(n.position.y)).toBe(true);
          // "lines" only redraws the lines: nothing moves.
          if (id === 'lines') expect(result.nodes.map((n) => n.position)).toEqual(nodes.map((n) => n.position));
          else expect(overlaps(result.nodes)).toEqual([]);
        });
      }
    }
  }

  it('las tablas sin relaciones no se alejan del resto', () => {
    const { nodes, edges } = bigModel(12);
    const joined = edges.filter((e) => e.source !== 't11' && e.target !== 't11'); // t11 stays alone
    for (const [tables, links] of [[nodes, joined], [bigModel().nodes, bigModel().edges]] as const) {
      const used = Math.sqrt(tables.reduce((sum, n) => sum + (tableSize(n, 13).width + 70) * (tableSize(n, 13).height + 70), 0));
      for (const { id } of ARRANGEMENTS.filter((a) => a.id !== 'lines' && a.id !== 'tidy')) {
        const boxes = arrange(id, tables, links, { fontSize: 13, kind: 'er', spacing: 'normal' }).nodes.map((n) => ({ ...n.position, ...tableSize(n, 13) }));
        const width = Math.max(...boxes.map((b) => b.x + b.width)) - Math.min(...boxes.map((b) => b.x));
        const height = Math.max(...boxes.map((b) => b.y + b.height)) - Math.min(...boxes.map((b) => b.y));
        expect(Math.max(width, height) / used, id).toBeLessThan(5);
      }
    }
  });

  it('solo lo seleccionado: no mueve lo demás', () => {
    const { nodes, edges } = bigModel();
    const placed = layoutTables(nodes, edges, 13);
    const only = new Set(['t1', 't2', 't3']);
    const result = arrange('grid', placed, edges, { fontSize: 13, kind: 'er', spacing: 'normal', only });
    for (const n of result.nodes) if (!only.has(n.id)) expect(n.position).toEqual(placed.find((p) => p.id === n.id)!.position);
  });
});

describe('archivo', () => {
  it('abre lo que guarda, en todos los tipos', () => {
    for (const kind of ['er', ...KINDS] as DiagramKind[]) {
      const file = parseDiagramFile(JSON.stringify(fileOf(kind)));
      expect(diagramHash(parseDiagramFile(JSON.stringify(file)))).toBe(diagramHash(file));
      expect(file.nodes).toHaveLength(fileOf(kind).nodes.length);
      expect(file.edges).toHaveLength(fileOf(kind).edges.length);
    }
  });

  it('abrir no cambia la huella del contenido', () => {
    for (const kind of ['er', ...KINDS] as DiagramKind[]) {
      const file = fileOf(kind); // samples get new ids each time
      expect(diagramHash(parseDiagramFile(JSON.stringify(file)))).toBe(diagramHash(file));
    }
  });

  it('conserva tablas encogidas y el estilo', () => {
    const file = sampleDiagram();
    file.style = { ...file.style, theme: 'night', sketch: true, rounded: true };
    if (file.nodes[0].type === 'table') file.nodes[0].data.collapsed = true;
    const back = parseDiagramFile(JSON.stringify(file));
    expect(back.nodes[0].data).toMatchObject({ collapsed: true });
    expect(back.style).toMatchObject({ theme: 'night', sketch: true, rounded: true });
  });

  it('repara o descarta lo dañado', () => {
    const file = parseDiagramFile(
      JSON.stringify({
        app: 'er-designer',
        nodes: [
          null,
          5,
          { id: 'sin-datos', type: 'table', position: { x: 0, y: 0 } },
          { id: 'sin-posicion', type: 'table', data: { name: 'X' } },
          { id: 'a', type: 'table', position: { x: 0, y: 0 }, parentId: 'nadie', data: { name: 7, columns: [null, { id: 'c', name: 1, comment: 4 }], uniques: 'x' } },
          { id: 'a', type: 'table', position: { x: 0, y: 0 }, data: {} },
          { id: 's', type: 'shape', position: { x: 0, y: 0 }, data: { shape: 'constructor' } },
          { id: 'z', type: 'otro', position: { x: 0, y: 0 }, data: {} },
        ],
        edges: [{ id: 'e', type: 'relation', source: 'a', target: 'nadie' }, { id: 'f', type: 'relation', source: 'a', target: 'a', sourceHandle: 'x-l', targetHandle: 'c-l' }, 'x'],
        style: { fontSize: 'grande', theme: 3 },
      }),
    );
    expect(file.nodes.map((n) => n.id)).toEqual(['a', 's']);
    expect(file.nodes[0]).not.toHaveProperty('parentId');
    expect(file.nodes[1].data).toMatchObject({ shape: 'process' });
    expect(file.edges).toEqual([]);
    expect(file.style.fontSize).toBe(13);
    expect(() => generateOracleDdl('x', file.nodes.filter(isTable), [], { schema: '', includeDrop: false })).not.toThrow();
  });

  it('rechaza con un mensaje lo que no es un diagrama', () => {
    for (const text of ['', 'hola', 'null', '[]', '{}', '{"app":"er-designer"}']) expect(() => parseDiagramFile(text)).toThrow(/archivo/);
  });
});

describe('estilos', () => {
  it('cada estilo pinta todos los elementos con colores válidos', () => {
    for (const theme of THEMES) {
      for (const kind of ['er', ...KINDS] as DiagramKind[]) {
        for (const n of fileOf(kind).nodes) {
          const data = themeNode(n, theme).data as Record<string, unknown>;
          for (const key of ['headerColor', 'headerTextColor', 'fill', 'stroke', 'textColor']) {
            if (key in data) expect(String(data[key])).toMatch(/^(#[0-9a-f]{6}|none|transparent)$/i);
          }
        }
      }
    }
  });
});

describe('SQL', () => {
  const script = `
    CREATE TABLE PAIS ( ID NUMBER(5) NOT NULL, NOMBRE VARCHAR2(50) NOT NULL, CONSTRAINT PK_PAIS PRIMARY KEY (ID), CONSTRAINT UK_PAIS UNIQUE (NOMBRE) );
    CREATE TABLE CIUDAD ( ID NUMBER(5) NOT NULL, PAIS_ID NUMBER(5) NOT NULL, ACTIVO CHAR(1) DEFAULT 'S' NOT NULL, PRIMARY KEY (ID), CONSTRAINT CK_ACT CHECK (ACTIVO IN ('S','N')) );
    ALTER TABLE CIUDAD ADD CONSTRAINT FK_CIUDAD_PAIS FOREIGN KEY (PAIS_ID) REFERENCES PAIS (ID);
    COMMENT ON TABLE PAIS IS 'Países';`;
  const load = (sql: string) => buildDiagram(parseOracleScript(sql), [], { mode: 'replace', createMissing: true });

  it('importar, generar y volver a importar da el mismo modelo', () => {
    const summary = (r: ReturnType<typeof load>) => ({
      tables: r.nodes.map((n) => [n.data.name, n.data.comment ?? '', n.data.columns.map((c) => [c.name, c.type, c.pk, c.fk, c.nullable, c.defaultValue ?? '']), (n.data.uniques ?? []).length, (n.data.checks ?? []).length]),
      edges: r.edges.length,
    });
    const first = load(script);
    expect(first.nodes).toHaveLength(2);
    expect(first.edges).toHaveLength(1);
    const ddl = generateOracleDdl('prueba', first.nodes, first.edges, { schema: '', includeDrop: false });
    expect(summary(load(ddl.sql))).toEqual(summary(first));
  });
});

describe('draw.io y otras salidas', () => {
  it('genera XML bien formado, con identificadores únicos y referencias que existen', () => {
    for (const kind of ['er', ...KINDS] as DiagramKind[]) {
      const file = fileOf(kind);
      file.name = 'Ñandú "A" <b> & \'c\'';
      if (file.nodes[0].type === 'table') file.nodes[0].data.collapsed = true;
      const xml = toDrawio(file);
      const ids = [...xml.matchAll(/<mxCell id="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size).toBe(ids.length);
      for (const [, ref] of xml.matchAll(/ (?:source|target|parent)="([^"]+)"/g)) expect(ids).toContain(ref);
      expect(xml).not.toMatch(/NaN|undefined|null/);
      expect(xml).toContain('name="Ñandú &quot;A&quot; &lt;b&gt; &amp; &#39;c&#39;"');
      expect(xml.match(/<mxCell/g)!.length).toBe(xml.match(/<\/mxCell>|<mxCell [^>]*\/>/g)!.length);
    }
  });

  it('el PDF tiene la tabla de referencias correcta', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    for (const paper of ['fit', 'a4', 'letter'] as const) {
      const layout = pageLayout(paper, true, 4000, 900);
      expect(layout.x).toBeGreaterThanOrEqual(0);
      expect(layout.x + layout.w).toBeLessThanOrEqual(layout.page[0] + 0.01);
      expect(layout.y + layout.h).toBeLessThanOrEqual(layout.page[1] + 0.01);
      const text = Array.from(buildPdf(jpeg, { width: 2, height: 2 }, layout, 'Diagrama ñ'), (b) => String.fromCharCode(b)).join('');
      const start = Number(text.match(/startxref\n(\d+)/)![1]);
      expect(text.slice(start, start + 4)).toBe('xref');
      const offsets = [...text.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
      offsets.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj`)).toBe(true));
    }
  });

  it('el HTML no deja pasar código del nombre del diagrama', () => {
    const html = htmlPage('</title><script>alert(1)</script>"x', '<svg/>', '#fff');
    expect(html).not.toContain('<script>');
  });
});

describe('imagen a diagrama', () => {
  const reading = {
    title: 'Ventas',
    tables: [
      { name: 'CLIENTE', external: false, columns: [{ name: 'ID', type: 'NUMBER', pk: true, fk: false, unique: false, nullable: true }, { name: 'EMAIL', type: '', pk: false, fk: false, unique: true, nullable: false }] },
      { name: 'PEDIDO', external: false, columns: [{ name: 'ID', type: 'NUMBER', pk: true, fk: false, unique: false, nullable: false }, { name: 'CLIENTE_ID', type: 'NUMBER', pk: false, fk: true, unique: false, nullable: false }] },
    ],
    relations: [{ parentTable: 'cliente', parentColumn: 'ID', childTable: 'PEDIDO', childColumn: 'CLIENTE_ID', parentCardinality: 'one', childCardinality: 'zero-many', label: 'hace' }],
    notes: [],
  };

  it('convierte la respuesta en un archivo que el editor abre igual', () => {
    const { file, warnings } = convertAnswer(`Aquí está:\n\`\`\`json\n${JSON.stringify(reading)}\n\`\`\`\nListo.`);
    expect(warnings).toEqual([]);
    expect(file.name).toBe('Ventas');
    expect(file.nodes).toHaveLength(2);
    expect(file.edges).toHaveLength(1);
    expect(file.edges[0].data).toMatchObject({ sourceCard: 'one', targetCard: 'zero-many', label: 'hace' });
    expect(overlaps(file.nodes)).toEqual([]);
    expect(diagramHash(parseDiagramFile(JSON.stringify(file)))).toBe(diagramHash(file));
  });

  it('avisa de lo dudoso en vez de fallar', () => {
    const { file, warnings } = toDiagram(
      parseReading(
        JSON.stringify({
          tables: [...reading.tables, { name: 'CLIENTE', columns: [] }, { name: 'VACIA' }, { columns: 3 }, null],
          relations: [
            { parentTable: 'CLIENTE', childTable: 'PEDIDO', parentCardinality: 'raro' },
            { parentTable: 'CLIENTE', childTable: 'NO_EXISTE' },
            { parentTable: 'CLIENTE', parentColumn: 'ID', childTable: 'VACIA', childColumn: '' },
          ],
        }),
      ),
    );
    expect(file.nodes.map((n) => (n.data as { name: string }).name)).toEqual(['CLIENTE', 'PEDIDO', 'VACIA']);
    expect(file.edges).toHaveLength(2);
    expect(file.edges[0].targetHandle).toMatch(/-[lr]$/);
    expect(warnings.length).toBeGreaterThanOrEqual(4);
    expect(() => parseDiagramFile(JSON.stringify(file))).not.toThrow();
  });

  it('explica una respuesta incompleta o sin tablas', () => {
    expect(() => convertAnswer('no pude')).toThrow(/JSON/);
    expect(() => convertAnswer('{"tables": [ {"name": "A"')).toThrow(/JSON/);
    expect(() => convertAnswer('{"tables": [], "notes": ["Es una foto."]}')).toThrow(/Es una foto/);
  });

  /** "¿Qué número?": three branches that merge into the same end. */
  const flowchart = {
    diagramType: 'flow',
    title: '',
    tables: [],
    relations: [],
    steps: [
      { id: 's1', shape: 'terminator', text: 'Inicio' },
      { id: 's2', shape: 'data', text: 'Escribir "Qué número?"' },
      { id: 's3', shape: 'data', text: 'Leer número' },
      { id: 's4', shape: 'decision', text: 'número = 0?' },
      { id: 's5', shape: 'data', text: 'Escribir "Es cero"' },
      { id: 's6', shape: 'decision', text: 'número < 0?' },
      { id: 's7', shape: 'data', text: 'Escribir "Es negativo"' },
      { id: 's8', shape: 'data', text: 'Escribir "Es positivo"' },
      { id: 's9', shape: 'terminator', text: 'Fin' },
    ],
    flows: [
      ['s1', 's2', ''], ['s2', 's3', ''], ['s3', 's4', ''], ['s4', 's5', 'Sí'], ['s4', 's6', 'No'], ['s6', 's7', 'Sí'],
      ['s6', 's8', 'No'], ['s5', 's9', ''], ['s7', 's9', ''], ['s8', 's9', ''],
    ].map(([from, to, label]) => ({ from, to, label, line: 'arrow' })),
    notes: [],
  };

  it('convierte un diagrama de flujo', () => {
    const { file, warnings } = convertAnswer(JSON.stringify(flowchart), 'numero');
    expect(warnings).toEqual([]);
    expect(file).toMatchObject({ kind: 'flow', name: 'numero' });
    expect(file.nodes.map((n) => n.type === 'shape' && n.data.label)).toEqual(flowchart.steps.map((s) => s.text));
    expect(file.edges).toHaveLength(10);
    expect(file.edges.filter((e) => e.target === file.nodes[8].id)).toHaveLength(3);
    expect(file.edges.map((e) => e.data && 'label' in e.data && e.data.label).filter(Boolean)).toEqual(['Sí', 'No', 'Sí', 'No']);
    expect(overlaps(file.nodes)).toEqual([]);
    expect(diagramHash(parseDiagramFile(JSON.stringify(file)))).toBe(diagramHash(file));
  });

  it('diagrama de flujo con datos raros: avisa en vez de fallar', () => {
    const { file, warnings } = convertAnswer(
      JSON.stringify({
        steps: [{ id: 'a', shape: 'constructor', text: 'Validar '.repeat(30) }, { id: 'A', text: 'repetida' }, { id: 'b', shape: 'decision', text: '' }, { id: 'c', shape: 'document', text: 'Suelta' }, { text: 'sin id' }, 5],
        flows: [{ from: 'a', to: 'b', line: 'zigzag' }, { from: 'a', to: 'b' }, { from: 'a', to: 'x' }, { from: 'b', to: 'b' }, null],
      }),
    );
    expect(file.nodes.map((n) => n.type === 'shape' && n.data.shape)).toEqual(['process', 'decision', 'document']);
    expect(file.nodes[0].height!).toBeGreaterThan(SHAPE_DEFAULTS.process.height); // grows with its text
    expect(file.edges).toHaveLength(1);
    expect(warnings).toHaveLength(4);
  });

  it('acepta también un archivo completo del editor', () => {
    expect(convertAnswer(JSON.stringify(sampleDiagram())).file.nodes).toHaveLength(2);
  });
});

describe('buscar', () => {
  const nodes = sampleDiagram().nodes;
  const titles = (text: string, of: AppNode[] = nodes) => searchDiagram(of, text).map((h) => h.title);

  it('tablas antes que columnas, y lo exacto primero', () => {
    expect(titles('cliente')[0]).toBe('CLIENTE');
    expect(searchDiagram(nodes, 'id_cliente').every((h) => h.columnId)).toBe(true);
    expect(titles('id_cliente')).toEqual(['ID_CLIENTE', 'ID_CLIENTE']);
  });

  it('TABLA.COLUMNA encuentra solo la de esa tabla', () => {
    const hits = searchDiagram(nodes, 'pedido.id_cliente');
    expect(hits).toHaveLength(1);
    expect(hits[0].detail).toMatch(/^PEDIDO/);
  });

  it('sin distinguir acentos ni mayúsculas, en todos los tipos', () => {
    expect(titles('DATOS VALIDOS', fileOf('flow').nodes)).toEqual(['¿Datos válidos?']);
    expect(titles('getcuentas', fileOf('class').nodes)).toEqual(['+ getCuentas(): List<Cuenta>']);
    expect(titles('appmovil', fileOf('sequence').nodes)).toHaveLength(1);
    expect(titles('  ')).toEqual([]);
    expect(titles('(*[')).toEqual([]);
  });
});

describe('guardar en el mismo archivo', () => {
  function fakeFile(initial: string, options: { permission?: PermissionState; missing?: boolean; failWrite?: boolean } = {}) {
    const state = { text: initial, modified: 1, aborted: false };
    const handle = {
      name: 'ventas.json',
      queryPermission: async () => 'prompt',
      requestPermission: async () => options.permission ?? 'granted',
      getFile: async () => {
        if (options.missing) throw new DOMException('gone', 'NotFoundError');
        return { lastModified: state.modified };
      },
      createWritable: async () => {
        let pending = '';
        return {
          write: async (text: string) => {
            if (options.failWrite) throw new DOMException('full', 'QuotaExceededError');
            pending = text;
          },
          close: async () => Object.assign(state, { text: pending, modified: state.modified + 1 }),
          abort: async () => void (state.aborted = true),
        };
      },
    } as unknown as FileSystemFileHandle;
    return { state, handle };
  }

  it('escribe y recuerda la nueva fecha, para poder guardar otra vez', async () => {
    const { state, handle } = fakeFile('viejo');
    const first = await writeFile({ handle, modified: 1 }, 'uno');
    expect(first.status).toBe('saved');
    expect((await writeFile((first as { link: { handle: typeof handle; modified: number } }).link, 'dos')).status).toBe('saved');
    expect(state.text).toBe('dos');
  });

  it('no pisa cambios hechos fuera sin preguntar', async () => {
    const { state, handle } = fakeFile('de otra persona');
    expect((await writeFile({ handle, modified: 0 }, 'mío')).status).toBe('changed');
    expect(state.text).toBe('de otra persona');
    expect((await writeFile({ handle, modified: 0 }, 'mío', true)).status).toBe('saved');
  });

  it('distingue archivo borrado, permiso negado y error al escribir', async () => {
    expect((await writeFile({ handle: fakeFile('', { missing: true }).handle, modified: 1 }, 'x')).status).toBe('missing');
    const denied = fakeFile('igual', { permission: 'denied' });
    expect((await writeFile({ handle: denied.handle, modified: 1 }, 'x')).status).toBe('denied');
    expect(denied.state.text).toBe('igual');
    const full = fakeFile('igual', { failWrite: true });
    await expect(writeFile({ handle: full.handle, modified: 1 }, 'x')).rejects.toThrow();
    expect(full.state).toMatchObject({ text: 'igual', aborted: true });
  });
});

describe('importar un script que solo cambia tablas', () => {
  const base = `
    CREATE TABLE REGION (NAME VARCHAR2(30) PRIMARY KEY);
    CREATE TABLE CATEGORIA (ID NUMBER(21) PRIMARY KEY, NAME VARCHAR2(60));
    CREATE TABLE PRODUCTO (ID NUMBER(21) PRIMARY KEY, PRECIO NUMBER, PAIS_ORIGEN VARCHAR2(30) NOT NULL, TIPO_PRODUCTO VARCHAR2(30) DEFAULT 'A' NOT NULL);
    CREATE TABLE TIENDA (ID NUMBER(21) PRIMARY KEY);`;
  const changes = `
    ALTER TABLE MI_ESQUEMA.CATEGORIA ADD ( CATEGORIA_BASE VARCHAR2(60) );
    COMMENT ON COLUMN MI_ESQUEMA.CATEGORIA.CATEGORIA_BASE IS 'Categoria base';
    COMMENT ON COLUMN MI_ESQUEMA.CATEGORIA.NAME IS 'Nombre';
    CREATE UNIQUE INDEX MI_ESQUEMA.UX_CATEGORIA_BASE ON CATEGORIA (CATEGORIA_BASE);
    ALTER TABLE MI_ESQUEMA.PRODUCTO ADD ( REGION VARCHAR2(30), DESCUENTO NUMBER );
    ALTER TABLE MI_ESQUEMA.PRODUCTO MODIFY ( TIPO_PRODUCTO NULL, PAIS_ORIGEN NULL );
    ALTER TABLE MI_ESQUEMA.PRODUCTO ADD CONSTRAINT CK_PRODUCTO_POSITIVO CHECK (PRECIO >= 0 AND (DESCUENTO IS NULL OR DESCUENTO >= 0));
    ALTER TABLE MI_ESQUEMA.PRODUCTO ADD CONSTRAINT FK_PRODUCTO_REGION FOREIGN KEY (REGION) REFERENCES REGION (NAME);
    ALTER TABLE MI_ESQUEMA.TIENDA ADD ( CATEGORIA_ID NUMBER(21) );
    ALTER TABLE MI_ESQUEMA.TIENDA ADD CONSTRAINT FK_TIENDA_CATEGORIA FOREIGN KEY (CATEGORIA_ID) REFERENCES CATEGORIA (ID);`;
  const add = { mode: 'add', createMissing: true } as const;
  const diagram = () => buildDiagram(parseOracleScript(base), [], { mode: 'replace', createMissing: true }).nodes;
  const table = (list: AppNode[], name: string) => list.find((n) => n.type === 'table' && n.data.name === name)!.data as TableData;
  const column = (t: TableData, name: string) => t.columns.find((c) => c.name === name)!;

  it('aplica los cambios a las tablas del diagrama, sin tocar las originales', () => {
    const before = diagram();
    const copy = structuredClone(before);
    const result = buildDiagram(parseOracleScript(changes), before, add);
    expect(before).toEqual(copy);
    expect(result.warnings).toEqual([]);
    expect(result.nodes).toEqual([]);
    expect(result.updated.map((n) => n.data.name).sort()).toEqual(['CATEGORIA', 'PRODUCTO', 'TIENDA']);
    const group = table(result.updated, 'CATEGORIA');
    expect(column(group, 'CATEGORIA_BASE')).toMatchObject({ type: 'VARCHAR2(60)', status: 'new', comment: 'Categoria base' });
    expect(column(group, 'NAME').comment).toBe('Nombre');
    const limit = table(result.updated, 'PRODUCTO');
    expect(column(limit, 'PAIS_ORIGEN')).toMatchObject({ type: 'VARCHAR2(30)', nullable: true });
    expect(column(limit, 'TIPO_PRODUCTO')).toMatchObject({ nullable: true, defaultValue: "'A'" });
    expect(column(limit, 'REGION').fk).toBe(true);
    expect(limit.checks).toHaveLength(1);
    expect(result.edges.map((e) => e.data?.constraintName).sort()).toEqual(['FK_PRODUCTO_REGION', 'FK_TIENDA_CATEGORIA']);

    // Once more on the result: nothing is repeated.
    const now = before.map((n) => result.updated.find((u) => u.id === n.id) ?? n);
    const again = buildDiagram(parseOracleScript(changes), now, add, result.edges);
    expect(again.edges).toEqual([]);
    expect(table(again.updated, 'PRODUCTO').checks).toHaveLength(1);
    expect(table(again.updated, 'PRODUCTO').columns).toHaveLength(limit.columns.length);
  });

  it('si las tablas no están, las dibuja como externas con lo que se sabe', () => {
    const result = buildDiagram(parseOracleScript(changes), [], add);
    expect(result.nodes.map((n) => n.data.name).sort()).toEqual(['CATEGORIA', 'PRODUCTO', 'REGION', 'TIENDA']);
    expect(result.nodes.every((n) => n.data.external)).toBe(true);
    expect(table(result.nodes, 'CATEGORIA').columns.map((c) => c.name)).toEqual(['ID', 'CATEGORIA_BASE']);
    expect(result.edges).toHaveLength(2);
    expect(buildDiagram(parseOracleScript(changes), [], { ...add, createMissing: false }).nodes).toEqual([]);
  });

  it('con «Reemplazar» avisa que las tablas ya están en el diagrama', () => {
    const result = buildDiagram(parseOracleScript(changes), diagram(), { mode: 'replace', createMissing: true });
    expect(result.warnings[0]).toMatch(/CATEGORIA.*Agregar al diagrama actual/);
    expect(result.updated).toEqual([]);
  });

  it('MODIFY cambia solo lo que dice, también en tablas del mismo script', () => {
    const { nodes } = buildDiagram(parseOracleScript(`${base} ALTER TABLE PRODUCTO MODIFY PAIS_ORIGEN VARCHAR2(50); ALTER TABLE PRODUCTO MODIFY (PRECIO DEFAULT 0 NOT NULL);`), [], { mode: 'replace', createMissing: true });
    const limit = table(nodes, 'PRODUCTO');
    expect(column(limit, 'PAIS_ORIGEN')).toMatchObject({ type: 'VARCHAR2(50)', nullable: false });
    expect(column(limit, 'PRECIO')).toMatchObject({ type: 'NUMBER', nullable: false, defaultValue: '0' });
  });

  it('una FK de una tabla a sí misma conserva los demás cambios', () => {
    const result = buildDiagram(parseOracleScript('ALTER TABLE TIENDA ADD (PARENT_ID NUMBER(21)); ALTER TABLE TIENDA ADD FOREIGN KEY (PARENT_ID) REFERENCES TIENDA (ID);'), diagram(), add);
    expect(result.edges).toHaveLength(1);
    expect(column(table(result.updated, 'TIENDA'), 'PARENT_ID').fk).toBe(true);
  });
});
