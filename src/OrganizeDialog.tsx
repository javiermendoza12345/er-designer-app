import { useEffect, useMemo, useState } from 'react';
import MiniDiagram from './MiniDiagram';
import { arrange, arrangementsFor, type ArrangeId, type Spacing } from './arrange';
import type { AppEdge, AppNode, DiagramKind } from './types';
import { useEscape } from './useEscape';

type Props = {
  /** The diagram as it was when the dialog opened; every option starts from it. */
  nodes: AppNode[];
  edges: AppEdge[];
  kind: DiagramKind;
  fontSize: number;
  onPreview: (nodes: AppNode[], edges: AppEdge[]) => void;
  onAccept: () => void;
  onCancel: () => void;
};

const SPACINGS: [Spacing, string][] = [
  ['compact', 'Compacto'],
  ['normal', 'Normal'],
  ['wide', 'Amplio'],
];

/** Offers several arrangements with a small preview of each; the chosen one shows on the canvas at once. */
export default function OrganizeDialog({ nodes, edges, kind, fontSize, onPreview, onAccept, onCancel }: Props) {
  const [spacing, setSpacing] = useState<Spacing>('normal');
  const [chosen, setChosen] = useState<ArrangeId | null>(null);
  // Lanes and mind maps are arranged as a whole.
  const whole = kind === 'bpmn' || kind === 'mindmap';
  const options = arrangementsFor(kind);
  const selected = useMemo(() => new Set(nodes.filter((n) => n.selected).map((n) => n.id)), [nodes]);
  const [onlySelected, setOnlySelected] = useState(selected.size > 1 && !whole);

  const results = useMemo(() => {
    const only = onlySelected ? selected : undefined;
    return new Map(arrangementsFor(kind).map(({ id }) => [id, arrange(id, nodes, edges, { fontSize, kind, spacing, only })] as const));
  }, [nodes, edges, fontSize, kind, spacing, onlySelected, selected]);

  // Changing the spacing or the scope redraws the chosen option on the canvas.
  useEffect(() => {
    const result = chosen && results.get(chosen);
    if (result) onPreview(result.nodes, result.edges);
  }, [chosen, results]); // eslint-disable-line react-hooks/exhaustive-deps

  useEscape(onCancel);

  return (
    <div className="modal-backdrop clear">
      <div className="modal organize" role="dialog" aria-label="Organizar mi diagrama">
        <header className="modal-header">
          <h3>Organizar mi diagrama</h3>
          <span className="hint">
            {nodes.length} elementos · {edges.length} conectores
          </span>
          <button onClick={onCancel} title="Cancelar (Esc)">
            ✕
          </button>
        </header>
        <div className="arrange-grid">
          {options.map(({ id, label, description }) => {
            const result = results.get(id)!;
            return (
              <button key={id} className={`arrange-card${chosen === id ? ' active' : ''}`} aria-pressed={chosen === id} onClick={() => setChosen(id)}>
                <MiniDiagram nodes={result.nodes} edges={result.edges} fontSize={fontSize} width={210} height={110} />
                <strong>{label}</strong>
                <span>{description}</span>
              </button>
            );
          })}
        </div>
        <footer className="modal-footer">
          <span>Espaciado</span>
          <div className="segmented" role="radiogroup" aria-label="Espaciado">
            {SPACINGS.map(([value, label]) => (
              <button key={value} role="radio" aria-checked={spacing === value} className={spacing === value ? 'active' : ''} onClick={() => setSpacing(value)}>
                {label}
              </button>
            ))}
          </div>
          {selected.size > 1 && !whole && (
            <label className="check">
              <input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} />
              Solo lo seleccionado ({selected.size})
            </label>
          )}
          <span style={{ flex: 1 }} />
          <button onClick={onCancel}>Cancelar</button>
          <button className="primary" disabled={!chosen} onClick={onAccept}>
            Aplicar
          </button>
        </footer>
      </div>
    </div>
  );
}
