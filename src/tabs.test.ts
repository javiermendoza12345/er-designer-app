import { beforeEach, expect, it, vi } from 'vitest';
import { freeName, loadTabs, neighbor, saveTabs, type Tab } from './tabs';
import { sampleDiagram } from './io';

const tab = (id: string, name = id): Tab => ({ id, name, kind: 'flow', unsaved: false });

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
});

it('la lista de pestañas se conserva, con el contenido de las que nadie ha editado', () => {
  const tabs = [tab('a'), { ...tab('b'), unsaved: true }, { ...tab('c'), kind: 'er' as const, file: sampleDiagram() }];
  saveTabs(tabs);
  const back = loadTabs();
  expect(back.map(({ file: _, ...t }) => t)).toEqual(tabs.map(({ file: _, ...t }) => t));
  expect(back[2].file?.nodes).toHaveLength(tabs[2].file!.nodes.length);
});

it('una lista dañada no impide abrir el editor', () => {
  for (const bad of ['{', 'null', '{"a":1}', '[null,5,{"id":""},{"id":"x","kind":"toString"}]']) {
    localStorage.setItem('er-designer:tabs', bad);
    expect(loadTabs()).toEqual([]);
  }
  localStorage.setItem('er-designer:tabs', JSON.stringify([tab('a'), tab('a'), { ...tab('b'), file: 'x' }]));
  expect(loadTabs().map((t) => [t.id, t.file])).toEqual([['a', undefined], ['b', undefined]]);
});

it('al cerrar una pestaña sigue la de la derecha, o la de la izquierda si era la última', () => {
  const tabs = [tab('a'), tab('b'), tab('c')];
  expect(neighbor(tabs, 'b')?.id).toBe('c');
  expect(neighbor(tabs, 'c')?.id).toBe('b');
  expect(neighbor([tab('a')], 'a')).toBeUndefined();
});

it('un diagrama nuevo no repite el nombre de otra pestaña', () => {
  expect(freeName('diagrama', [tab('a')])).toBe('diagrama');
  expect(freeName('diagrama', [tab('a', 'diagrama'), tab('b', 'diagrama 2')])).toBe('diagrama 3');
});
