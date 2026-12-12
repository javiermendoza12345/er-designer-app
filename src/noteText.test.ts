import { describe, expect, it } from 'vitest';
import { toDrawio } from './drawio';
import { diagramHash, parseDiagramFile } from './io';
import { cleanBlocks, editorHtml, fromMarks, isFormatted, markers, noteBlocks, noteData, plainNote } from './noteText';
import { DEFAULT_STYLE, type AppNode, type DiagramFile, type NoteBlock, type ShapeData } from './types';

const note = (data: Partial<ShapeData>) =>
  ({ id: 'n', type: 'shape', position: { x: 0, y: 0 }, width: 100, height: 60, data: { shape: 'note', label: '', fill: '#ffffff', stroke: '#000000', textColor: '#000000', fontFamily: '', ...data } }) as AppNode;
const fileWith = (node: AppNode): DiagramFile => ({ app: 'er-designer', version: 1, kind: 'flow', name: 'x', nodes: [node], edges: [], style: DEFAULT_STYLE });

const RICH: NoteBlock[] = [
  { runs: [{ text: 'Tabla ' }, { text: 'A<b', bold: true, color: '#dc2626', size: 1.4 }] },
  { runs: [{ text: 'uno', italic: true, strike: true }], list: 'number', level: 0 },
  { runs: [{ text: 'sigue' }], level: 0 },
  { runs: [{ text: 'dentro', mark: '#fef08a' }], list: 'bullet', level: 1 },
  { runs: [{ text: 'dos' }], list: 'number', level: 0 },
];

describe('texto de las notas', () => {
  it('se guarda en el archivo con su formato y reabrirlo no cuenta como cambio', () => {
    const data = noteData(RICH);
    expect(data.label).toBe('Tabla A<b\nuno\nsigue\ndentro\ndos');
    const file = fileWith(note(data));
    const back = parseDiagramFile(JSON.stringify(file));
    expect(noteBlocks(back.nodes[0].data as ShapeData)).toEqual(RICH);
    expect(diagramHash(back)).toBe(diagramHash(file));
    const plain = fileWith(note(noteData([{ runs: [{ text: 'hola' }] }])));
    expect(JSON.stringify(plain)).not.toContain('rich');
    expect(diagramHash(parseDiagramFile(JSON.stringify(plain)))).toBe(diagramHash(plain));
  });

  it('si el texto se cambió sin el formato, gana el texto', () => {
    expect(noteBlocks({ label: 'otro', rich: RICH })).toEqual([{ runs: [{ text: 'otro' }] }]);
  });

  it('los valores raros de un archivo se descartan', () => {
    expect(cleanBlocks('x')).toEqual([]);
    expect(cleanBlocks([null, { runs: 5 }, { runs: [{ text: 'a', color: 'red;x', size: 99, bold: 1 }, { text: 'b' }, { text: 3 }], list: 'x', level: 90 }])).toEqual([{ runs: [{ text: 'ab' }], level: 5 }]);
    const bad = parseDiagramFile(JSON.stringify(fileWith(note({ label: 'a', rich: 'x' as never }))));
    expect(plainNote(bad.nodes[0].data as ShapeData)).toBe('a');
  });

  it('numera las listas, y empieza de nuevo después de otra cosa', () => {
    expect(markers(RICH)).toEqual(['', '1.', '', '◦', '2.']);
    const item = (list: 'bullet' | 'number', level = 0): NoteBlock => ({ runs: [], list, level });
    expect(markers([item('bullet'), item('number'), item('number'), item('bullet'), item('number'), { runs: [] }, item('number')])).toEqual(['•', '1.', '2.', '•', '1.', '', '1.']);
    expect(markers([item('number'), item('number', 1), item('number', 1), item('number'), item('number', 1)])).toEqual(['1.', '1.', '2.', '2.', '1.']);
  });

  it('el editor recibe listas de verdad, con el texto escapado', () => {
    const html = editorHtml(RICH);
    expect(html).toContain('A&lt;b');
    expect(html).toContain('</div><ol><li><span style="font-style:italic;text-decoration:line-through">uno</span><br>sigue</li><ul><li>');
    expect(html.endsWith('</li></ul><li>dos</li></ol>')).toBe(true);
    expect(editorHtml([])).toBe('<div><br></div>');
  });

  it('también entiende las marcas en texto simple, sin confundir SQL ni nombres', () => {
    expect(fromMarks('a **b** __c__\n* d')).toEqual([
      { runs: [{ text: 'a ' }, { text: 'b', bold: true }, { text: ' ' }, { text: 'c', underline: true }] },
      { runs: [{ text: 'd' }], list: 'bullet', level: 0 },
    ]);
    for (const text of ['SELECT COUNT(*) FROM T', 'TX__OPERATION__TYPE', 'a ** b ** c', '-5 grados', '****', '__', '*nota', '---', '1. uno']) {
      expect(isFormatted(fromMarks(text)), text).toBe(false);
      expect(plainNote({ label: text })).toBe(text);
    }
    // What looks like a mark but was written as normal text in the editor stays as it is.
    expect(plainNote(noteData([{ runs: [{ text: '**x**' }] }]))).toBe('**x**');
  });

  it('draw.io recibe el formato', () => {
    const xml = toDrawio(fileWith(note(noteData(RICH))));
    expect(xml).toContain('font-weight:700;color:#dc2626;font-size:18px&quot;&gt;A&amp;lt;b&lt;/span&gt;');
    expect(xml).toContain('2.&amp;nbsp;dos');
    expect(toDrawio(fileWith(note({ shape: 'process', label: '**a**' })))).toContain('value="**a**"');
  });
});
