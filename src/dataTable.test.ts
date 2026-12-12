import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_ROWS, decodeText, flagOf, guessFlagColumn, moveColumn, moveRow, newDataTable, parseTable, squared, toHtml, toTsv } from './dataTable';
import { convertAnswer, manualPrompt } from './imageImport';
import { diagramHash, parseDiagramFile } from './io';
import { searchDiagram } from './search';
import { applyTranslation, openTranslator, readTranslation, textsOf, translatable, translateTable } from './translate';
import { DEFAULT_STYLE, type AppNode, type DiagramFile } from './types';

const fileWith = (nodes: AppNode[]): DiagramFile => ({ app: 'er-designer', version: 1, kind: 'tables', name: 'x', nodes, edges: [], style: DEFAULT_STYLE });
const rowsOf = (text: string) => parseTable(text).rows;

describe('leer tablas pegadas', () => {
  const expected = [
    ['ID', 'NOMBRE'],
    ['1', 'Uno, dos'],
  ];

  it('Excel, CSV con coma o punto y coma, Markdown y SQL*Plus', () => {
    expect(rowsOf('ID\tNOMBRE\r\n1\tUno, dos\r\n')).toEqual(expected);
    expect(rowsOf('ID,NOMBRE\n1,"Uno, dos"')).toEqual(expected);
    expect(rowsOf('﻿ID;NOMBRE\r\n1;Uno, dos')).toEqual(expected);
    expect(rowsOf('| ID | NOMBRE |\n|---|:---|\n| 1 | Uno, dos |')).toEqual(expected);
    expect(rowsOf('ID NOMBRE\n-- ---------\n 1 Uno, dos')).toEqual(expected);
  });

  it('respeta comillas, saltos de línea y celdas vacías', () => {
    expect(rowsOf('A\tB\tC\n"dos\nlíneas"\t\t"dijo ""hola"""')).toEqual([['A', 'B', 'C'], ['dos\nlíneas', '', 'dijo "hola"']]);
    expect(rowsOf('| a | x\\|y |')).toEqual([['a', 'x|y']]);
    expect(rowsOf('  \n ')).toEqual([]);
  });

  it('una celda negativa o con guiones no se toma como separador', () => {
    expect(rowsOf('A,B\n-1,--\n2,3')).toEqual([['A', 'B'], ['-1', '--'], ['2', '3']]);
  });

  it('corta lo demasiado grande y lo avisa', () => {
    const big = parseTable(Array.from({ length: MAX_ROWS + 50 }, (_, i) => `${i}\tx`).join('\n'));
    expect(big.cut).toBe(true);
    expect(big.rows).toHaveLength(MAX_ROWS + 1);
  });

  it('lee los acentos de un CSV de Excel en Windows', () => {
    expect(decodeText(new Uint8Array([0x64, 0xe9, 0x62, 0x69, 0x74, 0x6f]).buffer)).toBe('débito');
    expect(decodeText(new TextEncoder().encode('débito').buffer as ArrayBuffer)).toBe('débito');
  });
});

describe('tabla de datos', () => {
  it('reconoce la columna de activos', () => {
    expect(['1', 'S', 'Sí', 'Activo'].map(flagOf)).toEqual(['on', 'on', 'on', 'on']);
    expect(['0', 'N', 'no', 'INACTIVE'].map(flagOf)).toEqual(['off', 'off', 'off', 'off']);
    expect(flagOf('2')).toBe('');
    expect(guessFlagColumn(['ID', 'ACTIVE_FLG'], [['1', '1'], ['2', '0']])).toBe(1);
    expect(guessFlagColumn(['ID', 'ACTIVO'], [['1', 'Edificio']])).toBeUndefined();
    expect(guessFlagColumn(['ID', 'NOMBRE'], [['1', 'x']])).toBeUndefined();
  });

  it('mueve filas y columnas con su contenido y conserva la columna de activos', () => {
    const { data } = newDataTable({ x: 0, y: 0 }, { columns: ['A', 'B', 'C'], rows: [['a1', 'b1', '1'], ['a2', 'b2', '0'], ['a3', 'b3', '1']], flagColumn: 2 });
    expect(moveRow(data, 0, 2).rows.map((r) => r[0])).toEqual(['a2', 'a3', 'a1']);
    expect(moveRow(data, 2, 0).rows.map((r) => r[0])).toEqual(['a3', 'a1', 'a2']);
    expect(moveColumn(data, 2, 0)).toMatchObject({ columns: ['C', 'A', 'B'], flagColumn: 0 });
    expect(moveColumn(data, 0, 2)).toMatchObject({ columns: ['B', 'C', 'A'], flagColumn: 1 });
    expect(moveColumn(data, 0, 1).rows[1]).toEqual(['b2', 'a2', '0']);
    expect(moveColumn({ ...data, flagColumn: undefined }, 0, 1).flagColumn).toBeUndefined();
  });

  it('un archivo dañado se repara y lo guardado no cambia al abrirlo', () => {
    const node = newDataTable({ x: 0, y: 0 });
    node.data = { ...node.data, flagColumn: undefined, cellWidth: 200 };
    node.data.flagColumn = 2;
    const file = fileWith([node]);
    expect(diagramHash(parseDiagramFile(JSON.stringify(file)))).toBe(diagramHash(file));
    const broken = parseDiagramFile(JSON.stringify({ ...file, nodes: [{ ...node, data: { columns: ['A', 5], rows: [['1'], 'x', ['1', 2, '3']], flagColumn: 9, cellWidth: 'ancho' } }] }));
    expect(broken.nodes[0].data).toMatchObject({ columns: ['A', '5', ''], rows: [['1', '', ''], ['', '', ''], ['1', '2', '3']], title: '' });
    expect(broken.nodes[0].data).not.toHaveProperty('flagColumn');
    expect(broken.nodes[0].data).not.toHaveProperty('cellWidth');
  });

  it('copia para Word sin dejar pasar código', () => {
    const { data } = newDataTable({ x: 0, y: 0 }, { title: '<b>T</b>', ...squared(['<i>A</i>', 'ACTIVO'], [['<script>x</script>', '0'], ['a\tb', '1']]), flagColumn: 1, headerColor: '#123456"onload="x', fontFamily: 'Arial";x' });
    const html = toHtml(data, 'Arial');
    expect(html).not.toMatch(/<script|<i>|<b>T|"onload|";x/);
    expect(html).toContain('font-style:italic');
    expect(html).toContain('color:#15803d');
    expect(toTsv(data).split('\n')[2]).toBe('"a\tb"\t1');
  });

  it('se busca por título y por contenido', () => {
    const { nodes } = fileWith([newDataTable({ x: 0, y: 0 }, { title: 'Límites' })]);
    expect(searchDiagram(nodes, 'limites')[0]).toMatchObject({ title: 'Límites' });
    expect(searchDiagram(nodes, 'ejemplo b')[0]).toMatchObject({ title: 'Ejemplo B', detail: 'Límites' });
  });
});

describe('traducir', () => {
  it('deja iguales códigos, números y nombres', () => {
    for (const code of ['12', '', 'CODE_A1B_USA_GOLD', 'A1B', 'USA', 'GOLD', 'getName', 'a@b.com', '01/02/2026', 'x.y']) expect(translatable(code, 'en'), code).toBe(false);
    for (const text of ['Regla general', 'descripción', 'ACTIVO', 'NIVEL DE CLIENTE']) expect(translatable(text, 'en'), text).toBe(true);
    expect(translatable('BENEFICIARIO', 'en', true)).toBe(true);
    expect(translatable('CATEGORIA_ID', 'en', true)).toBe(false);
  });

  const table = newDataTable(
    { x: 0, y: 0 },
    {
      title: 'Reglas de límite',
      ...squared(['ID', 'NOMBRE', 'NIVEL DE CLIENTE', 'TIPO_PAGO'], [['1', 'La regla CODE_A1B aplica', 'BRONCE', 'USA'], ['2', 'La regla CODE_A1B aplica', 'Pendiente', 'Línea uno\nLínea dos']]),
    },
  ).data;

  it('traduce una vez cada texto, con los códigos y mayúsculas del original', async () => {
    const asked: string[] = [];
    const result = await translateTable(table, 'en', true, async (t) => {
      asked.push(t);
      // Chrome returns the codes in lower case.
      return { 'La regla CODE_A1B aplica': 'the rule code_a1b applies', 'Reglas de límite': 'limit rules', 'Nivel de cliente': 'Customer level', 'Línea uno': 'Line one', 'Línea dos': 'Line two' }[t] ?? `?${t}`;
    });
    expect(result.title).toBe('Limit rules');
    expect(result.columns).toEqual(['ID', 'NAME', 'CUSTOMER LEVEL', 'TIPO_PAGO']);
    expect(result.rows).toEqual([['1', 'The rule CODE_A1B applies', 'BRONCE', 'USA'], ['2', 'The rule CODE_A1B applies', 'Pending', 'Line one\nLine two']]);
    expect(asked.filter((t) => t.includes('CODE'))).toHaveLength(1);
  });

  it('si el traductor pierde un código, traduce lo que lo rodea', async () => {
    const one = { ...table, title: '', columns: ['A'], rows: [['Usar CODE_A1B siempre']] };
    const result = await translateTable(one, 'en', false, async (t) => ({ Usar: 'Use', siempre: 'always' })[t] ?? 'Use the rule always');
    expect(result.rows[0][0]).toBe('Use CODE_A1B always');
  });

  it('sin encabezados, los deja igual; y se puede detener', async () => {
    const result = await translateTable(table, 'en', false, async (t) => t);
    expect(result.columns).toEqual(table.columns);
    const stop = new AbortController();
    stop.abort();
    await expect(translateTable(table, 'en', true, async (t) => t, undefined, stop.signal)).rejects.toThrow();
  });

  it('acepta la respuesta de un chat y avisa si está incompleta', () => {
    const texts = textsOf(table, 'en', true);
    const answer = `Aquí:\n\`\`\`json\n${JSON.stringify(texts.map((t) => `EN ${t}`))}\n\`\`\``;
    expect(applyTranslation(table, readTranslation(answer, texts), true, 'en').title).toBe('EN Reglas de límite');
    expect(() => readTranslation('["uno"]', texts)).toThrow(/textos/);
    expect(() => readTranslation('no pude', texts)).toThrow(/respuesta/);
  });
});

describe('traductor del navegador', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('las palabras conocidas no lo necesitan', async () => {
    const { data } = newDataTable({ x: 0, y: 0 }, { title: 'REGLA', columns: ['ID', 'NAME', 'ACTIVO'], rows: [['1', 'CODE_A1B_USA', '1']] });
    const browser = vi.fn(async (t: string) => t);
    expect((await translateTable(data, 'en', true, browser)).columns[2]).toBe('ACTIVE');
    expect(browser).not.toHaveBeenCalled();
  });

  it('conserva la letra suelta del final', async () => {
    const { data } = newDataTable({ x: 0, y: 0 }, { columns: ['X'], rows: [['Ejemplo A'], ['Ejemplo B']] });
    const words: Record<string, string> = { 'Ejemplo A': 'Example a', 'Ejemplo B': 'Sample', Ejemplo: 'Example' };
    expect((await translateTable(data, 'en', false, async (t) => words[t])).rows).toEqual([['Example A'], ['Example B']]);
  });

  it('insiste si falla mientras se instala, y al final dice el motivo', async () => {
    vi.useFakeTimers();
    const ready = { translate: async (t: string) => t };
    const create = vi.fn().mockRejectedValueOnce(new Error('installing')).mockResolvedValue(ready);
    vi.stubGlobal('Translator', { create });
    const opened = openTranslator('en', () => {});
    await vi.runAllTimersAsync();
    expect(await opened).toBe(ready);
    expect(create).toHaveBeenCalledTimes(2);

    create.mockReset().mockRejectedValue(new Error('no service'));
    const failed = expect(openTranslator('en', () => {})).rejects.toThrow('no service');
    await vi.runAllTimersAsync();
    await failed;
    expect(create).toHaveBeenCalledTimes(3);
  });

  it('se puede detener durante la espera', async () => {
    vi.stubGlobal('Translator', { create: vi.fn().mockRejectedValue(new Error('installing')) });
    const stop = new AbortController();
    const opened = expect(openTranslator('en', () => {}, stop.signal)).rejects.toThrow();
    setTimeout(() => stop.abort(), 20);
    await opened;
  });
});

describe('imagen de una tabla', () => {
  it('se convierte en tabla de datos, también con filas incompletas', () => {
    const { file } = convertAnswer(
      JSON.stringify({ diagramType: 'table', title: '', dataTables: [{ title: 'Reglas', columns: ['ID', 'ACTIVE_FLG'], rows: [['1', '1'], [2, '0'], ['3']] }, { columns: [], rows: [] }, null], notes: [] }),
    );
    expect(file).toMatchObject({ kind: 'tables', name: 'Reglas' });
    expect(file.nodes).toHaveLength(1);
    expect(file.nodes[0].data).toMatchObject({ columns: ['ID', 'ACTIVE_FLG'], rows: [['1', '1'], ['2', '0'], ['3', '']], flagColumn: 1 });
    expect(diagramHash(parseDiagramFile(JSON.stringify(file)))).toBe(diagramHash(file));
  });

  it('las instrucciones piden el idioma elegido', () => {
    expect(manualPrompt()).not.toMatch(/translating/);
    expect(manualPrompt('en')).toMatch(/in English/);
    expect(manualPrompt('es')).toMatch(/in Spanish/);
  });
});
