import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newDataTable, toHtml } from './dataTable';
import { toDrawio } from './drawio';
import { diagramHash, parseDiagramFile } from './io';
import { cleanLook, contrast, isDark, mix, tablePaint } from './tableLook';
import { THEMES, cleanTheme, themeFrom, themeNode, themeOf, themeStyle, themeTable } from './themes';
import { addThemes, loadThemes, parseThemes, putTheme, removeTheme, themesFile } from './themeStore';
import { DEFAULT_STYLE, newTable, type AppNode, type DiagramFile, type TableLook } from './types';

const CLASSIC = THEMES[0];
const look: TableLook = { lines: 'all', borderWidth: 3, borderLine: 'dashed', borderColor: '#ff0000', radius: 10, padding: 'compact' };
const table = (own?: TableLook) => newDataTable({ x: 0, y: 0 }, own ? { look: own } : {});
const mine = () => ({ ...themeFrom('Mío', DEFAULT_STYLE, { data: table(look).data }), id: 'tema_1' });
const fileWith = (nodes: AppNode[], style = DEFAULT_STYLE): DiagramFile => ({ app: 'er-designer', version: 1, kind: 'tables', name: 'x', nodes, edges: [], style });

describe('aspecto de una tabla', () => {
  it('sin personalizar se ve como siempre', () => {
    const data = tablePaint(CLASSIC, table().data);
    expect(data).toMatchObject({ lines: 'rows', headerLine: false, outer: true, borderWidth: 1, lineWidth: 1, borderLine: 'solid', border: '#cbd5e1', padding: 'normal', body: '#ffffff' });
    expect(tablePaint(CLASSIC, newTable({ x: 0, y: 0 }).data, true)).toMatchObject({ headerLine: true, line: '#e5e7eb', alt: CLASSIC.bodyAlt });
  });

  it('lo de la tabla gana a lo del tema', () => {
    const theme = { ...CLASSIC, custom: true as const, table: { lines: 'none', borderWidth: 2, padding: 'wide' } as TableLook };
    expect(tablePaint(theme, table().data)).toMatchObject({ lines: 'none', borderWidth: 2, padding: 'wide' });
    expect(tablePaint(theme, table({ lines: 'all', lineWidth: undefined }).data)).toMatchObject({ lines: 'all', borderWidth: 2, lineWidth: 1 });
    expect(tablePaint(CLASSIC, table({ borderLine: 'double' }).data).borderWidth).toBe(3);
  });

  it('un archivo con valores raros se repara y volver a abrirlo no cuenta como cambio', () => {
    expect(cleanLook({ lines: 'x', borderWidth: 99, radius: -5, borderColor: 'red;}', outer: 'no' })).toEqual({ borderWidth: 6, radius: 0 });
    expect(cleanLook('hola')).toBeUndefined();
    const file = fileWith([table(look)]);
    const back = parseDiagramFile(JSON.stringify(file));
    expect((back.nodes[0].data as { look: TableLook }).look).toEqual(look);
    expect(diagramHash(back)).toBe(diagramHash(file));
    expect(() => parseDiagramFile(JSON.stringify(fileWith([{ ...table(), data: { ...table().data, look: 5 } } as unknown as AppNode])))).not.toThrow();
  });

  it('Word recibe los mismos bordes', () => {
    const data = { ...table(look).data, rows: [['1', 'a', 'b', '1']] };
    const html = toHtml(data, 'Arial', tablePaint(CLASSIC, data));
    expect(html).toContain('border-top:3px dashed #ff0000');
    expect(html).toContain('border-right:1px dashed #ff0000');
    const bare = { ...data, look: { lines: 'none', outer: false } as TableLook };
    expect(toHtml(bare, 'Arial', tablePaint(CLASSIC, bare))).not.toMatch(/px (solid|dashed)/);
  });

  it('draw.io recibe los mismos bordes', () => {
    const xml = toDrawio(fileWith([table(look)]));
    expect(xml).toContain('strokeColor=#ff0000;strokeWidth=3;dashed=1;');
    expect(xml).toMatch(/top=1;left=1;bottom=0;right=0;strokeColor=#ff0000;strokeWidth=1/);
    expect(toDrawio(fileWith([table({ outer: false, lines: 'none' })]))).not.toMatch(/(top|left)=1;/);
  });

  it('colores', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(isDark('#1b4b8f')).toBe(true);
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrast('#ffffff', '#ffffff')).toBe(1);
  });
});

describe('temas propios', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  });

  it('un tema hecho de una tabla deja a las demás iguales a ella', () => {
    const origin = table(look).data;
    const theme = mine();
    const painted = themeNode(table({ lines: 'none' }), theme);
    expect(painted.data.look).toBeUndefined();
    expect(tablePaint(theme, painted.data)).toEqual(tablePaint(CLASSIC, origin));
  });

  it('un tema incluido cambia los colores pero respeta los bordes', () => {
    expect(themeNode(table(look), THEMES[2]).data.look).toEqual({ lines: 'all', borderWidth: 3, borderLine: 'dashed', radius: 10, padding: 'compact' });
    expect('look' in themeNode(table(), THEMES[2]).data).toBe(false);
  });

  it('un tema se puede usar en una sola tabla', () => {
    const night = THEMES.find((t) => t.id === 'night')!;
    const data = { ...table().data, ...themeTable(table().data, night, CLASSIC) };
    expect(tablePaint(CLASSIC, data)).toMatchObject({ body: night.body, text: night.bodyText, border: night.border });
    expect(themeTable(data, CLASSIC, CLASSIC).look).toBeUndefined();
  });

  it('el archivo lleva el tema, y sin él vuelve al clásico', () => {
    const theme = mine();
    const file = fileWith([table()], { ...DEFAULT_STYLE, ...themeStyle(theme) });
    const back = parseDiagramFile(JSON.stringify(file));
    expect(themeOf(back.style)).toEqual(theme);
    expect(diagramHash(back)).toBe(diagramHash(file));
    const damaged = parseDiagramFile(JSON.stringify({ ...file, style: { ...file.style, customTheme: { id: 'tema_1' } } }));
    expect(themeOf(damaged.style)).toBe(CLASSIC);
    expect(themeStyle(CLASSIC).customTheme).toBeUndefined();
  });

  it('se guardan, se cambian y se eliminan', () => {
    const theme = mine();
    putTheme(theme);
    expect(loadThemes()).toEqual([theme]);
    putTheme({ ...theme, label: 'Otro' });
    expect(loadThemes().map((t) => t.label)).toEqual(['Otro']);
    expect(removeTheme(theme.id)).toEqual([]);
    localStorage.setItem('er-designer:themes', '{roto');
    expect(loadThemes()).toEqual([]);
  });

  it('se exportan e importan sin pisar los que ya están', () => {
    const theme = mine();
    putTheme(theme);
    const text = themesFile([theme]);
    expect(addThemes(parseThemes(text)).added).toBe(0);
    putTheme({ ...theme, header: '#123456' });
    const { themes, added } = addThemes(parseThemes(text));
    expect(added).toBe(1);
    expect(themes.map((t) => t.label)).toEqual(['Mío', 'Mío (importado)']);
    expect(new Set(themes.map((t) => t.id)).size).toBe(2);
    for (const bad of ['', '[]', '{"app":"er-designer","themes":[]}', '{"app":"er-designer-themes","themes":[{"label":"x"}]}']) expect(() => parseThemes(bad)).toThrow(/temas/);
  });

  it('lo guardado a mano en el navegador se limpia al leerlo', () => {
    const bad = 'red;background:url(https://example.com/x)';
    localStorage.setItem('er-designer:themes', JSON.stringify([{ ...mine(), shapeText: bad, edge: '<img src=x onerror=alert(1)>', extra: bad }, { ...mine(), header: bad }]));
    const read = loadThemes();
    expect(read).toHaveLength(1);
    expect(JSON.stringify(read)).not.toMatch(/url\(|<img|extra/);
  });

  it('un tema ajeno queda con valores válidos', () => {
    const theme = cleanTheme({ id: 'classic', label: ' A ', header: '#111111', fontFamily: 'Arial"; } body {', fontSize: 900, body: 'url(x)', rounded: 'si' })!;
    expect(theme.id).not.toBe('classic');
    expect(theme).toMatchObject({ label: 'A', body: '#ffffff', custom: true });
    expect(theme.fontFamily).not.toMatch(/["{};]/);
    expect(theme.fontSize).toBeUndefined();
    expect(theme.rounded).toBeUndefined();
  });
});
