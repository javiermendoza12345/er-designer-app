import { useEffect, useMemo, useRef, useState } from 'react';
import { generateDdl, type DdlOptions } from './ddl';
import { DIALECTS, DIALECT_LABELS, type Dialect } from './dialects';
import { downloadText, safeFileName } from './io';
import type { RelationEdge, TableNode } from './types';
import { useCopy } from './useCopy';

const OPTIONS_KEY = 'er-designer:ddl-options';

type Props = {
  diagramName: string;
  nodes: TableNode[];
  edges: RelationEdge[];
  /** Database the diagram is written for. */
  dialect: Dialect;
  onClose: () => void;
};

function loadOptions(): DdlOptions {
  try {
    // Only what is expected: anything else stored there is ignored.
    const stored = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}');
    return { schema: typeof stored.schema === 'string' ? stored.schema.slice(0, 128) : '', includeDrop: stored.includeDrop === true };
  } catch {
    return { schema: '', includeDrop: false };
  }
}

export default function DdlDialog({ diagramName, nodes, edges, dialect, onClose }: Props) {
  const [target, setTarget] = useState(dialect);
  const [options, setOptions] = useState<DdlOptions>(loadOptions);
  const { copied, copy } = useCopy();
  const textArea = useRef<HTMLTextAreaElement>(null);
  const { sql, warnings } = useMemo(
    () => generateDdl(diagramName, nodes, edges, { ...options, dialect: target, from: dialect }),
    [diagramName, nodes, edges, options, target, dialect],
  );

  useEffect(() => {
    try {
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
    } catch {
      // Remembering the options is optional.
    }
  }, [options]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Script SQL">
        <header className="modal-header">
          <h3>Script SQL ({DIALECT_LABELS[target]})</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>

        <div className="modal-options">
          <label>
            Base de datos
            <select value={target} onChange={(e) => setTarget(e.target.value as Dialect)}>
              {DIALECTS.map((d) => (
                <option key={d} value={d}>
                  {DIALECT_LABELS[d]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Esquema (opcional)
            <input
              value={options.schema}
              placeholder="p. ej. MI_ESQUEMA"
              onChange={(e) => setOptions((o) => ({ ...o, schema: e.target.value }))}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={options.includeDrop}
              onChange={(e) => setOptions((o) => ({ ...o, includeDrop: e.target.checked }))}
            />
            Incluir DROP TABLE antes de crear
          </label>
        </div>

        {target !== dialect && (
          <p className="hint">
            El diagrama está escrito para {DIALECT_LABELS[dialect]}: aquí los tipos se convierten a {DIALECT_LABELS[target]}, sin cambiar el diagrama.
          </p>
        )}
        {warnings.length > 0 && (
          <div className="modal-warnings">
            <strong>Avisos ({warnings.length})</strong>
            <ul>
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        <textarea ref={textArea} className="sql-output" readOnly value={sql} spellCheck={false} />

        <footer className="modal-footer">
          <span className="hint">Las FK se crean con ALTER TABLE al final, así no importa el orden de las tablas.</span>
          <button onClick={() => copy(sql, textArea.current)}>{copied ? '¡Copiado!' : 'Copiar'}</button>
          <button
            className="primary"
            onClick={() => downloadText(sql, `${safeFileName(diagramName)}.sql`, 'application/sql')}
          >
            Descargar .sql
          </button>
        </footer>
      </div>
    </div>
  );
}
