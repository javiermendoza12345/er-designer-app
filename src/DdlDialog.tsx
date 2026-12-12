import { useEffect, useMemo, useRef, useState } from 'react';
import { generateOracleDdl, type DdlOptions } from './ddl';
import { downloadText, safeFileName } from './io';
import type { RelationEdge, TableNode } from './types';

const OPTIONS_KEY = 'er-designer:ddl-options';

type Props = {
  diagramName: string;
  nodes: TableNode[];
  edges: RelationEdge[];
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

export default function DdlDialog({ diagramName, nodes, edges, onClose }: Props) {
  const [options, setOptions] = useState<DdlOptions>(loadOptions);
  const [copied, setCopied] = useState(false);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const { sql, warnings } = useMemo(
    () => generateOracleDdl(diagramName, nodes, edges, options),
    [diagramName, nodes, edges, options],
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

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(sql);
    } catch {
      // Clipboard API can be unavailable (e.g. some file:// contexts): fall back to a selection copy.
      textArea.current?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Script SQL de Oracle">
        <header className="modal-header">
          <h3>Script SQL (Oracle)</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>

        <div className="modal-options">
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
          <button onClick={copy}>{copied ? '¡Copiado!' : 'Copiar'}</button>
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
