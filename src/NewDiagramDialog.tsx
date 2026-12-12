import { useState } from 'react';
import { KIND_INFO, KIND_ORDER } from './diagramKinds';
import type { DiagramKind } from './types';
import { useEscape } from './useEscape';

type Props = {
  current: DiagramKind;
  onCreate: (kind: DiagramKind, withExample: boolean) => void;
  onClose: () => void;
};

/** Lets the user choose the kind of the new diagram. */
export default function NewDiagramDialog({ current, onCreate, onClose }: Props) {
  const [kind, setKind] = useState<DiagramKind>(current);
  const [withExample, setWithExample] = useState(false);

  useEscape(onClose);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal new-diagram" role="dialog" aria-label="Nuevo diagrama">
        <header className="modal-header">
          <h3>Nuevo diagrama</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>
        <div className="kind-grid" role="radiogroup" aria-label="Tipo de diagrama">
          {KIND_ORDER.map((k) => (
            <button
              key={k}
              role="radio"
              aria-checked={kind === k}
              className={`kind-card${kind === k ? ' active' : ''}`}
              onClick={() => setKind(k)}
              onDoubleClick={() => onCreate(k, withExample)}
            >
              <strong>{KIND_INFO[k].label}</strong>
              <span>{KIND_INFO[k].description}</span>
            </button>
          ))}
        </div>
        <footer className="modal-footer">
          <label className="check">
            <input type="checkbox" checked={withExample} onChange={(e) => setWithExample(e.target.checked)} />
            Empezar con un ejemplo
          </label>
          <span className="hint">Se abre en una pestaña nueva; los demás diagramas siguen abiertos.</span>
          <button onClick={onClose}>Cancelar</button>
          <button className="primary" onClick={() => onCreate(kind, withExample)}>
            Crear
          </button>
        </footer>
      </div>
    </div>
  );
}
