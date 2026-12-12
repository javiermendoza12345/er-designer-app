import { describe, expect, it } from 'vitest';
import { KIND_ORDER } from './diagramKinds';
import { sampleDiagram } from './io';
import { toMermaid, toReadme } from './mermaid';
import { isMermaid, parseMermaid } from './mermaidImport';
import { sampleElements } from './samples';
import { DEFAULT_STYLE, type ClassNode, type DiagramFile, type DiagramKind, type GanttNode, type ShapeNode, type TableNode } from './types';

const sample = (kind: DiagramKind): DiagramFile =>
  kind === 'er' ? sampleDiagram() : { app: 'er-designer', version: 1, kind, name: kind, style: DEFAULT_STYLE, ...sampleElements(kind) };
const read = (text: string) => {
  const result = parseMermaid(text, 'prueba');
  expect(result.warnings).toEqual([]);
  return result.files[0];
};
const labels = (file: DiagramFile) => file.nodes.map((n) => (n.data as { label?: string; name?: string }).label ?? (n.data as { name?: string }).name);
const shapes = (file: DiagramFile) => Object.fromEntries(file.nodes.map((n) => [(n as ShapeNode).data.label, (n as ShapeNode).data.shape]));

describe('ida y vuelta', () => {
  it.each(KIND_ORDER.filter((k) => k !== 'tables'))('%s conserva sus elementos', (kind) => {
    const before = sample(kind);
    const after = read(toReadme(toMermaid(before)));
    expect(after.kind ?? 'er').toBe(kind);
    // In Mermaid all the ends of a state diagram are the same one: [*].
    const apart = kind === 'state' ? before.nodes.filter((n) => (n as ShapeNode).data.shape === 'final').length - 1 : 0;
    expect(after.nodes).toHaveLength(before.nodes.length - apart);
    expect(after.edges).toHaveLength(before.edges.length);
    expect(new Set(labels(after))).toEqual(new Set(labels(before)));
    expect(after.nodes.every((n) => Number.isFinite(n.position.x) && Number.isFinite(n.position.y))).toBe(true);
  });

  it('las tablas de datos salen como tablas de Markdown', () => {
    const text = toReadme(toMermaid(sample('tables')));
    expect(text).toMatch(/^\|.*\|$/m);
    expect(isMermaid(text)).toBe(false);
  });

  it('los textos con símbolos no rompen el diagrama', () => {
    const file = sample('flow');
    const odd = 'a "b" <c> & #35; ; {x} [y] (z) |w| %% `q` \\n';
    (file.nodes[0] as ShapeNode).data.label = odd;
    expect(labels(read(toMermaid(file).code))).toContain(odd);
  });
});

describe('textos de otros', () => {
  it('flujo', () => {
    const file = read(`---
title: Pedidos
---
graph LR; A[Inicio] --> B{¿Hay stock?}
  B -->|Sí| C[(Base)] & D([Fin])
  B -- No --> E["Avisar<br/>al cliente"]
  E -.-> D
  subgraph uno [Grupo uno]
    C
  end
  style A fill:#f96,stroke:#333
  click A "https://example.com"`);
    expect(file.name).toBe('Pedidos');
    expect(shapes(file)).toEqual({ Inicio: 'process', '¿Hay stock?': 'decision', Base: 'database', Fin: 'terminator', 'Avisar\nal cliente': 'process', 'Grupo uno': 'zone' });
    expect(file.edges).toHaveLength(5);
    expect((file.nodes.find((n) => (n as ShapeNode).data.label === 'Inicio') as ShapeNode).data.fill).toBe('#ff9966');
  });

  it('ER sin columnas o con llaves foráneas', () => {
    const file = read(`erDiagram
    CUSTOMER ||--o{ ORDER : places
    ORDER ||--|{ LINE-ITEM : contains
    CUSTOMER {
        string name
        string custNumber PK
    }
    ORDER {
        int orderNumber PK
        string custNumber FK "quien compra"
    }`);
    const order = file.nodes.find((n) => (n as TableNode).data.name === 'ORDER') as TableNode;
    expect(order.data.columns.map((c) => [c.name, c.pk, c.fk, c.comment])).toEqual([
      ['orderNumber', true, false, undefined],
      ['custNumber', false, true, 'quien compra'],
    ]);
    expect(file.edges).toHaveLength(2);
  });

  it('clases', () => {
    const file = read(`classDiagram
    Animal <|-- Duck
    note for Duck "vuela"
    class Animal{
      <<abstract>>
      +int age
      +isMammal() bool
    }
    Duck : +String beakColor
    Duck : +swim()`);
    const byName = (n: string) => (file.nodes.find((c) => c.type === 'umlClass' && c.data.name === n) as ClassNode).data;
    expect(byName('Animal')).toMatchObject({ stereotype: 'abstract', attributes: '+ int age', methods: '+ isMammal(): bool' });
    expect(byName('Duck')).toMatchObject({ attributes: '+ String beakColor', methods: '+ swim()' });
    expect(file.edges).toHaveLength(2);
  });

  it('secuencia', () => {
    const file = read(`sequenceDiagram
    autonumber
    participant A as Ana
    actor B
    A->>+B: Hola, ¿qué tal?
    loop cada minuto
      B-->>-A: Bien
    end
    Note over A,B: fin
    A-)B: aviso`);
    expect(file.edges.map((e) => (e.data as { kind: string }).kind)).toEqual(['sync', 'reply', 'async']);
    expect(file.nodes.filter((n) => n.type === 'lifeline')).toHaveLength(2);
  });

  it('mapa mental y Gantt', () => {
    const mind = read('mindmap\n  root((Centro))\n    Uno\n      Uno A\n    Dos[Segundo]');
    expect(labels(mind)).toEqual(['Centro', 'Uno', 'Uno A', 'Segundo']);
    expect(mind.edges).toHaveLength(3);
    const gantt = read(`gantt
    dateFormat YYYY-MM-DD
    section A
    Uno :a1, 2026-01-05, 3d
    Dos :crit, after a1, 2d
    Tres :2026-01-12, 2026-01-14`);
    const { tasks } = (gantt.nodes[0] as GanttNode).data;
    expect(tasks.map((t) => [t.name, t.start, t.end])).toEqual([
      ['A', expect.any(String), expect.any(String)],
      ['Uno', '2026-01-05', '2026-01-07'],
      ['Dos', '2026-01-08', '2026-01-09'],
      ['Tres', '2026-01-12', '2026-01-13'],
    ]);
  });

  it('un README con varios diagramas y líneas que no se entienden', () => {
    const { files, warnings } = parseMermaid('# Hola\n```mermaid\nflowchart TB\n A --> B\n ??? raro\n```\ntexto\n```mermaid\npie\n "a": 1\n```\n```mermaid\nstateDiagram-v2\n [*] --> Listo\n```', 'README');
    expect(files.map((f) => [f.name, f.kind])).toEqual([
      ['README 1', 'flow'],
      ['README 3', 'state'],
    ]);
    expect(warnings.join(' ')).toContain('línea 5');
    expect(warnings.join(' ')).toContain('pie');
  });

  it('no se traba con textos hostiles', () => {
    const started = Date.now();
    for (const text of ['', 'flowchart', `flowchart TB\n${'A['.repeat(5000)}`, `erDiagram\n A ||--${'-'.repeat(20000)}`, `classDiagram\n${'a'.repeat(20000)} "`, `flowchart TB\n A ${'-'.repeat(20000)}`, 'flowchart TB\n subgraph A\n subgraph B\n A --> B\n end\n end\n __proto__ --> constructor', `gantt\n x :a, 2026-01-01, ${'9'.repeat(400)}d`])
      expect(() => parseMermaid(text)).not.toThrow();
    expect(Date.now() - started).toBeLessThan(3000);
  });
});
