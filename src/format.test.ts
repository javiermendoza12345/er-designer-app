import { describe, expect, it } from 'vitest';
import { toDrawio } from './drawio';
import { applyStyle, cleanFormat, displayNode, patchStyle, plainNode, resetStyle, rotatedBox, rotatedSide, styleOf, withFormat, withGroups } from './format';
import { diagramHash, parseDiagramFile, sampleDiagram } from './io';
import { THEMES } from './themes';
import { DEFAULT_STYLE, type AppNode, type DiagramFile, type ShapeNode } from './types';

const shape = (id = 'n'): ShapeNode => ({ id, type: 'shape', position: { x: 0, y: 0 }, width: 100, height: 60, data: { shape: 'process', label: 'x', fill: '#ffffff', stroke: '#000000', textColor: '#000000', fontFamily: '' } });
const fileWith = (nodes: AppNode[]): DiagramFile => ({ app: 'er-designer', version: 1, kind: 'flow', name: 'x', nodes, edges: [], style: DEFAULT_STYLE });

describe('formato de los elementos', () => {
  it('solo guarda lo que cambia algo, y con valores válidos', () => {
    expect(cleanFormat({ opacity: 100, shadow: false, rotation: 720, strokeStyle: 'solid', padding: 0, align: 'x', gradient: 'red', group: '' })).toBeUndefined();
    expect(cleanFormat({ opacity: 3, rotation: -90, strokeWidth: 99, locked: 1, bold: true, gradient: '#ABCDEF' })).toEqual({ opacity: 10, rotation: 270, strokeWidth: 10, bold: true, gradient: '#ABCDEF' });
    const node = withFormat(withFormat(shape(), { bold: true, rotation: 45 }), { bold: false });
    expect(node.data.format).toEqual({ rotation: 45 });
    expect('format' in withFormat(node, { rotation: 0 }).data).toBe(false);
  });

  it('reabrir un archivo lo conserva y no cuenta como cambio', () => {
    const file = fileWith([withFormat({ ...shape(), data: { ...shape().data, fontSize: 20 } }, { opacity: 50, rotation: 30, group: 'g1', locked: true })]);
    const back = parseDiagramFile(JSON.stringify(file));
    expect(back.nodes[0].data.format).toEqual({ opacity: 50, rotation: 30, group: 'g1', locked: true });
    expect(diagramHash(back)).toBe(diagramHash(file));
    const bad = sampleDiagram();
    Object.assign(bad.nodes[0].data, { format: 'x', fontSize: 'grande' });
    Object.assign(bad.edges[0].data!, { color: 'red;x', width: 900 });
    const clean = parseDiagramFile(JSON.stringify(bad));
    expect(clean.nodes[0].data).not.toHaveProperty('format');
    expect(clean.nodes[0].data).not.toHaveProperty('fontSize');
    expect(clean.edges[0].data).toEqual(sampleDiagram().edges[0].data);
  });

  it('lo que se agrega para dibujar no se queda en el elemento', () => {
    const plain = shape();
    expect(displayNode(plain)).toBe(plain);
    const node = withFormat(plain, { locked: true, opacity: 40, shadow: true });
    const drawn = displayNode(node);
    expect(drawn).toMatchObject({ draggable: false, deletable: false, className: 'with-shadow is-locked', style: { opacity: 0.4 } });
    expect(displayNode(node)).toBe(drawn);
    expect(plainNode(drawn)).toEqual(node);
  });

  it('copia el estilo sin el texto ni el lugar, también a otro tipo', () => {
    const from = withFormat(patchStyle(shape(), { fill: '#ff0000', fontSize: 18, headerColor: '#111111' }), { bold: true, rotation: 90, locked: true, group: 'g' });
    expect(from.data).not.toHaveProperty('headerColor');
    const to = applyStyle(withFormat({ ...shape('b'), data: { ...shape().data, label: 'otro' } }, { rotation: 45 }), styleOf(from));
    expect(to.data).toMatchObject({ label: 'otro', fill: '#ff0000', fontSize: 18, format: { bold: true, rotation: 45 } });
    expect(to.data.format).not.toHaveProperty('locked');
    const table = applyStyle(sampleDiagram().nodes[0], styleOf(from));
    expect(table.data).toMatchObject({ name: 'CLIENTE', headerColor: '#1e3a5f', fontSize: 18 });
    expect(table.data).not.toHaveProperty('fill');
    const reset = resetStyle(to, THEMES[0]);
    expect(reset.data.format).toEqual({ rotation: 45 });
    expect(reset.data).not.toHaveProperty('fontSize');
    expect(reset.data.label).toBe('otro');
  });

  it('los puntos de conexión giran con la figura', () => {
    const at = rotatedSide('t', 100, 60, 90);
    expect([Math.round(at.x), Math.round(at.y), at.side]).toEqual([80, 30, 'r']);
    expect(rotatedSide('l', 100, 60, 350).side).toBe('l');
    const box = rotatedBox({ x: 0, y: 0, width: 100, height: 60 }, 90);
    expect([box.x, box.y, box.width, box.height].map(Math.round)).toEqual([20, -20, 60, 100]);
  });

  it('un grupo se selecciona entero', () => {
    const nodes = [withFormat(shape('a'), { group: 'g' }), withFormat(shape('b'), { group: 'g' }), shape('c')];
    expect([...withGroups(nodes, new Set(['a']))]).toEqual(['a', 'b']);
    expect([...withGroups(nodes, new Set(['c']))]).toEqual(['c']);
  });

  it('draw.io recibe las opciones', () => {
    const xml = toDrawio(fileWith([withFormat(shape(), { noStroke: true, gradient: '#00ff00', opacity: 50, bold: true, underline: true, rotation: 30, flipH: true, align: 'right', valign: 'top' })]));
    for (const part of ['strokeColor=none;', 'gradientColor=#00ff00;', 'opacity=50;', 'fontStyle=5;', 'rotation=30;', 'flipH=1;', 'align=right;', 'verticalAlign=top;']) expect(xml).toContain(part);
    const er = sampleDiagram();
    Object.assign(er.edges[0].data!, { color: '#ff0000', width: 4 });
    expect(toDrawio(er)).toContain('strokeColor=#ff0000;strokeWidth=4;');
  });
});
