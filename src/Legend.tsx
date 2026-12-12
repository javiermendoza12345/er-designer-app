import type { AppNode } from './types';

export type LegendItem = { key: 'new' | 'remove' | 'external'; label: string };

const LABELS: LegendItem[] = [
  { key: 'new', label: 'Campo nuevo' },
  { key: 'remove', label: 'Campo por eliminar' },
  { key: 'external', label: 'Tabla externa (referencia)' },
];

/** Legend entries for what the diagram actually uses: no entry for a color that does not appear. */
export function legendItems(nodes: AppNode[]): LegendItem[] {
  const used = new Set<string>();
  for (const n of nodes) {
    if (n.type !== 'table') continue;
    if (n.data.external) used.add('external');
    for (const c of n.data.columns) if (c.status === 'new' || c.status === 'remove') used.add(c.status);
  }
  return LABELS.filter((item) => used.has(item.key));
}

export default function Legend({ items }: { items: LegendItem[] }) {
  if (!items.length) return null;
  return (
    <div className="er-legend">
      {items.map((item) => (
        <span key={item.key} className={`er-legend-item ${item.key}`}>
          {item.label}
        </span>
      ))}
    </div>
  );
}
