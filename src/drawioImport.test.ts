import { describe, expect, it } from 'vitest';
import { KIND_ORDER } from './diagramKinds';
import { toDrawio } from './drawio';
import { isDrawio, parseDrawio } from './drawioImport';
import { sampleDiagram } from './io';
import { sampleElements } from './samples';
import { DEFAULT_STYLE, type AppNode, type ClassNode, type DataTableNode, type DiagramFile, type DiagramKind, type ShapeNode, type TableNode } from './types';
import { htmlToText, parseXml } from './xml';

const sample = (kind: DiagramKind): DiagramFile =>
  kind === 'er' ? sampleDiagram() : { app: 'er-designer', version: 1, kind, name: kind, style: DEFAULT_STYLE, ...sampleElements(kind) };
const nameOf = (n: AppNode) => `${n.type}/${n.type === 'shape' ? `${n.data.shape}/${n.data.label}` : n.type === 'dataTable' || n.type === 'gantt' ? n.data.title : n.data.name}`;
const sorted = (list: string[]) => [...list].sort((a, b) => a.localeCompare(b));
const page = (cells: string) => `<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`;
const box = (id: string, value: string, style: string, at: [number, number, number, number], parent = '1') =>
  `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="${parent}"><mxGeometry x="${at[0]}" y="${at[1]}" width="${at[2]}" height="${at[3]}" as="geometry"/></mxCell>`;
const line = (id: string, source: string, target: string, style = '', value = '') =>
  `<mxCell id="${id}" value="${value}" style="${style}" edge="1" parent="1" source="${source}" target="${target}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
const open = async (text: string) => {
  const { files, warnings } = await parseDrawio(text, 'prueba');
  return { file: files[0], warnings };
};

describe('lo que este editor exporta vuelve igual', () => {
  it.each(KIND_ORDER.filter((k) => k !== 'gantt'))('%s', async (kind) => {
    const before = sample(kind);
    const { file, warnings } = await open(toDrawio(before));
    expect(warnings).toEqual([]);
    expect(file.kind).toBe(kind);
    expect(sorted(file.nodes.map(nameOf))).toEqual(sorted(before.nodes.map(nameOf)));
    expect(file.edges.map((e) => [e.type, e.data?.label])).toEqual(before.edges.map((e) => [e.type ?? 'relation', e.data?.label]));
    for (const n of before.nodes) {
      // Some have the same name (or none): one of them has to be in its place.
      const places = file.nodes.filter((o) => nameOf(o) === nameOf(n)).map((o) => Math.max(Math.abs(o.position.x - n.position.x), Math.abs(o.position.y - n.position.y)));
      expect(Math.min(...places)).toBeLessThanOrEqual(1);
    }
  });

  it('las columnas, llaves y cardinalidades', async () => {
    const before = sampleDiagram();
    const { file } = await open(toDrawio(before));
    const columns = (f: DiagramFile) => f.nodes.map((n) => (n as TableNode).data.columns.map(({ name, type, pk, fk, nullable }) => [name, type, pk, fk, nullable]));
    expect(columns(file)).toEqual(columns(before));
    expect(file.edges[0].data).toMatchObject({ sourceCard: 'one', targetCard: 'zero-many', label: 'realiza' });
  });
});

describe('archivos hechos en draw.io', () => {
  it('flujo con marcos, textos en HTML y líneas sueltas', async () => {
    const { file, warnings } = await open(
      page(
        box('z', 'Zona', 'rounded=0;whiteSpace=wrap;html=1;dashed=1;', [0, 0, 500, 300]) +
          box('a', '&lt;b&gt;Uno&lt;/b&gt;&lt;div&gt;dos &amp;amp; tres&lt;/div&gt;', 'rounded=0;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;', [40, 40, 120, 60]) +
          box('b', '¿Sí?', 'rhombus;whiteSpace=wrap;html=1;', [240, 30, 80, 80]) +
          box('t', 'Texto', 'text;html=1;align=center;', [600, 30, 80, 30]) +
          line('e', 'a', 'b', 'edgeStyle=orthogonalEdgeStyle;exitX=1;exitY=0.5;entryX=0.5;entryY=1;', 'va') +
          '<mxCell id="s" style="" edge="1" parent="1"><mxGeometry relative="1" as="geometry"><mxPoint x="900" y="900" as="sourcePoint"/><mxPoint x="990" y="900" as="targetPoint"/></mxGeometry></mxCell>',
      ),
    );
    expect(file.name).toBe('prueba');
    const shape = (label: string) => (file.nodes.find((n) => (n as ShapeNode).data.label === label) as ShapeNode).data;
    expect(shape('Zona').shape).toBe('zone');
    expect(shape('Uno\ndos & tres')).toMatchObject({ shape: 'process', fill: '#dae8fc', stroke: '#6c8ebf' });
    expect(shape('¿Sí?')).toMatchObject({ shape: 'decision', fill: '#ffffff' });
    expect(shape('Texto').format).toMatchObject({ noFill: true, noStroke: true });
    expect(file.edges).toHaveLength(1);
    expect(file.edges[0]).toMatchObject({ sourceHandle: 'r', targetHandle: 'b', data: { label: 'va', endMarker: 'arrow', path: 'step' } });
    expect(warnings.join()).toContain('1 línea suelta');
  });

  it('entidades con sus llaves en la primera columna', async () => {
    const row = (id: string, y: number, key: string, field: string, table: string) =>
      box(id, '', 'shape=tableRow;horizontal=0;startSize=0;', [0, y, 180, 30], table) +
      box(`${id}k`, key, 'shape=partialRectangle;html=1;', [0, 0, 30, 30], id) +
      box(`${id}f`, field, 'shape=partialRectangle;html=1;', [30, 0, 150, 30], id);
    const { file } = await open(
      page(
        box('c', 'Cliente', 'shape=table;startSize=30;container=1;childLayout=tableLayout;', [0, 0, 180, 90]) +
          row('c1', 30, 'PK', 'id INT NOT NULL', 'c') +
          row('c2', 60, '', 'nombre varchar(50)', 'c') +
          box('p', 'Pedido', 'shape=table;startSize=30;container=1;childLayout=tableLayout;', [300, 0, 180, 90]) +
          row('p1', 30, 'PK', 'int id', 'p') +
          row('p2', 60, 'FK1', 'cliente_id: INT', 'p') +
          line('e', 'c1', 'p2', 'edgeStyle=entityRelationEdgeStyle;endArrow=ERzeroToMany;startArrow=ERmandOne;') +
          line('f', 'c', 'p', 'endArrow=ERoneToMany;startArrow=ERmandOne;'),
      ),
    );
    expect(file.kind).toBe('er');
    const [cliente, pedido] = file.nodes as TableNode[];
    expect(cliente.data.columns.map((c) => [c.name, c.type, c.pk])).toEqual([['id', 'INT', true], ['nombre', 'varchar(50)', false]]);
    expect(pedido.data.columns.slice(0, 2).map((c) => [c.name, c.type, c.pk, c.fk])).toEqual([['id', 'int', true, false], ['cliente_id', 'INT', false, true]]);
    expect(file.edges[0].data).toMatchObject({ sourceCard: 'one', targetCard: 'zero-many' });
    expect(file.edges[0].sourceHandle).toBe(`${cliente.data.columns[0].id}-r`);
    expect(file.edges).toHaveLength(2);
  });

  it('entidades del estilo anterior, con la llave dentro de cada fila', async () => {
    const { file } = await open(
      page(
        box('t', 'Cuenta', 'swimlane;childLayout=stackLayout;horizontal=1;startSize=26;', [0, 0, 160, 78]) +
          box('r1', 'id', 'shape=partialRectangle;spacingLeft=34;', [0, 26, 160, 26], 't') +
          box('k1', 'PK', 'shape=partialRectangle;', [0, 0, 30, 26], 'r1') +
          box('r2', 'saldo', 'shape=partialRectangle;spacingLeft=34;', [0, 52, 160, 26], 't') +
          box('k2', '', 'shape=partialRectangle;', [0, 0, 30, 26], 'r2'),
      ),
    );
    expect(file.nodes).toHaveLength(1);
    expect((file.nodes[0] as TableNode).data.columns.map((c) => [c.name, c.pk])).toEqual([['id', true], ['saldo', false]]);
  });

  it('clases y tablas de datos', async () => {
    const { file } = await open(
      page(
        box('k', '&amp;lt;&amp;lt;interface&amp;gt;&amp;gt;&lt;br&gt;Pago', 'swimlane;fontStyle=1;childLayout=stackLayout;startSize=26;html=1;', [0, 0, 160, 86]) +
          box('k1', '+ monto: Double', 'text;', [0, 26, 160, 26], 'k') +
          box('k2', '', 'line;strokeWidth=1;', [0, 52, 160, 8], 'k') +
          box('k3', '+ cobrar(a: Int): void', 'text;', [0, 60, 160, 26], 'k') +
          box('h', '&lt;p&gt;&lt;b&gt;Otra&lt;/b&gt;&lt;/p&gt;&lt;hr size=&quot;1&quot;&gt;&lt;p&gt;+ a: T&lt;/p&gt;&lt;hr&gt;&lt;p&gt;+ b(): T&lt;/p&gt;', 'verticalAlign=top;html=1;', [300, 0, 160, 90]) +
          line('e', 'h', 'k', 'endArrow=block;endFill=0;dashed=1;'),
      ),
    );
    expect(file.kind).toBe('class');
    const [a, b] = file.nodes as ClassNode[];
    expect(a.data).toMatchObject({ name: 'Pago', stereotype: 'interface', attributes: '+ monto: Double', methods: '+ cobrar(a: Int): void' });
    expect(b.data).toMatchObject({ name: 'Otra', attributes: '+ a: T', methods: '+ b(): T' });
    expect(file.edges[0].data).toMatchObject({ endMarker: 'triangle', dashed: true });
    const table = await open(page(box('t', '&lt;table&gt;&lt;tr&gt;&lt;td&gt;A&lt;/td&gt;&lt;td&gt;B&lt;/td&gt;&lt;/tr&gt;&lt;tr&gt;&lt;td&gt;1&lt;/td&gt;&lt;td&gt;2&lt;/td&gt;&lt;/tr&gt;&lt;/table&gt;', 'html=1;', [0, 0, 200, 80])));
    expect((table.file.nodes[0] as DataTableNode).data).toMatchObject({ columns: ['A', 'B'], rows: [['1', '2']] });
  });

  it('grupos, elementos dentro de otros, capas ocultas e íconos', async () => {
    const { file, warnings } = await open(
      page(
        box('g', '', 'group', [100, 100, 300, 200]) +
          box('v', 'Nube', 'shape=mxgraph.aws4.group;fillColor=none;', [90, 90, 400, 300]) +
          box('a', 'A', '', [10, 20, 80, 40], 'g') +
          box('b', '', 'shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.lambda_function;', [150, 20, 78, 78], 'g') +
          '<mxCell id="h" value="capa" parent="0" visible="0"/>' +
          box('x', 'Oculto', '', [0, 0, 80, 40], 'h'),
      ),
    );
    expect(file.nodes.map((n) => (n as ShapeNode).data.label)).toEqual(['Nube', 'A', 'lambda function']);
    expect((file.nodes[0] as ShapeNode).data.shape).toBe('zone');
    expect(file.nodes[1].position).toEqual({ x: 110, y: 120 });
    expect(file.nodes[1].data.format?.group).toBe(file.nodes[2].data.format?.group);
    expect(warnings.join()).toContain('1 ícono');
  });

  it('páginas comprimidas, varias a la vez', async () => {
    const model = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${box('a', 'Ñandú', '', [0, 0, 80, 40])}</root></mxGraphModel>`;
    const stream = new Blob([encodeURIComponent(model)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const packed = btoa(String.fromCharCode(...new Uint8Array(await new Response(stream).arrayBuffer())));
    const { files } = await parseDrawio(`<mxfile><diagram name="Ventas">${packed}</diagram><diagram name="Page-2">${packed}</diagram></mxfile>`, 'varios');
    expect(files.map((f) => f.name)).toEqual(['Ventas', 'varios Page-2']);
    expect((files[0].nodes[0] as ShapeNode).data.label).toBe('Ñandú');
  });

  it('rechaza lo que no es de draw.io o está dañado', async () => {
    expect(isDrawio('{"app":"er-designer"}')).toBe(false);
    expect(isDrawio(page(''))).toBe(true);
    await expect(parseDrawio('<html></html>')).rejects.toThrow('no es un diagrama');
    await expect(parseDrawio('<mxfile><diagram>')).rejects.toThrow('dañado');
    await expect(parseDrawio('<mxfile><diagram>@@@</diagram></mxfile>')).rejects.toThrow('descomprimir');
    await expect(parseDrawio(page(''))).rejects.toThrow('no tiene elementos');
  });

  it('un ciclo entre elementos no lo traba', async () => {
    const { file } = await open(page(box('a', 'A', '', [0, 0, 80, 40]) + box('b', 'B', '', [0, 0, 80, 40], 'c') + box('c', 'C', '', [0, 0, 80, 40], 'b')));
    expect(file.nodes).toHaveLength(1);
  });
});

describe('XML', () => {
  it('atributos con símbolos, comentarios y CDATA, sin entidades propias', () => {
    const root = parseXml('<?xml version="1.0"?><!DOCTYPE a><a b="x > &quot;y&quot;&#10;z" c=\'&#x41;\'><!-- <no> --><d/>t<![CDATA[<u>]]></a>');
    expect([...root.attrs]).toEqual([['b', 'x > "y"\nz'], ['c', 'A']]);
    expect(root.text).toBe('t<u>');
    expect(parseXml('<a>&otra;</a>').text).toBe('&otra;');
  });

  it('HTML a texto', () => {
    expect(htmlToText('a<div>b</div><div><br></div><ul><li>c</li><li>d</li></ul>')).toBe('a\nb\n\nc\nd');
    expect(htmlToText('1 &lt; 2&nbsp;<script>x</script>')).toBe('1 < 2');
  });
});
