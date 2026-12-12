import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { buildDiagram, parseOracleScript, type ImportOptions, type ImportResult } from './sqlImport';
import type { RelationEdge, TableNode } from './types';

type Props = {
  existing: TableNode[];
  relations: RelationEdge[];
  onImport: (result: ImportResult, mode: ImportOptions['mode']) => void;
  onClose: () => void;
};

export default function ImportDialog({ existing, relations, onImport, onClose }: Props) {
  const [sql, setSql] = useState('');
  const [options, setOptions] = useState<ImportOptions>({ mode: 'replace', createMissing: true });
  const fileInput = useRef<HTMLInputElement>(null);
  const deferredSql = useDeferredValue(sql);

  // Parse as the user types so the summary shows what will be imported.
  const parsed = useMemo(() => (deferredSql.trim() ? parseOracleScript(deferredSql) : null), [deferredSql]);
  const result = useMemo(() => (parsed ? buildDiagram(parsed, existing, options, relations) : null), [parsed, existing, options, relations]);
  const hasChanges = !!result && result.nodes.length + result.updated.length + result.edges.length > 0;
  const ignored = parsed?.ignored ?? {};

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const openFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) setSql(await file.text());
  };

  const confirmImport = () => {
    if (!result || !hasChanges) return;
    if (options.mode === 'replace' && existing.length && !confirm('Se reemplazará el diagrama actual. ¿Continuar?')) return;
    onImport(result, options.mode);
  };

  const ignoredText = Object.entries(ignored)
    .map(([kind, count]) => `${kind} (${count})`)
    .join(', ');

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Importar script SQL">
        <header className="modal-header">
          <h3>Importar script SQL (Oracle)</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>

        <div className="modal-options">
          <div className="radio-group">
            <label className="check">
              <input
                type="radio"
                checked={options.mode === 'replace'}
                onChange={() => setOptions((o) => ({ ...o, mode: 'replace' }))}
              />
              Reemplazar el diagrama
            </label>
            <label className="check">
              <input
                type="radio"
                checked={options.mode === 'add'}
                onChange={() => setOptions((o) => ({ ...o, mode: 'add' }))}
              />
              Agregar al diagrama actual
            </label>
          </div>
          <label className="check" title="Las tablas que el script referencia con una FK o cambia con ALTER TABLE, pero que no están en él ni en el diagrama, se dibujan punteadas, solo con las columnas que menciona.">
            <input
              type="checkbox"
              checked={options.createMissing}
              onChange={(e) => setOptions((o) => ({ ...o, createMissing: e.target.checked }))}
            />
            Crear las tablas mencionadas que no están en el script
          </label>
          <span className="spacer" style={{ flex: 1 }} />
          <button onClick={() => fileInput.current?.click()}>Abrir .sql…</button>
          <input ref={fileInput} type="file" accept=".sql,.txt,.ddl" hidden onChange={openFile} />
        </div>

        <textarea
          className="sql-input"
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          placeholder="Pega aquí tu script: CREATE TABLE ..., ALTER TABLE ... ADD CONSTRAINT ..., COMMENT ON COLUMN ..."
          spellCheck={false}
          autoFocus
        />

        {result && (
          <div className="import-summary">
            Se detectaron <strong>{result.newTables}</strong> tablas nuevas,{' '}
            {result.updated.length > 0 && (
              <>
                <strong>{result.updated.length}</strong> con cambios ({result.updated.map((t) => t.data.name).join(', ')}),{' '}
              </>
            )}
            <strong>{result.edges.length}</strong> relaciones
            {result.externalTables > 0 && (
              <>
                {' '}
                y <strong>{result.externalTables}</strong> tablas externas (punteadas)
              </>
            )}
            .{ignoredText && <> Ignorado: {ignoredText}.</>}
          </div>
        )}

        {result && result.warnings.length > 0 && (
          <div className="modal-warnings">
            <strong>Avisos ({result.warnings.length})</strong>
            <ul>
              {result.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        <footer className="modal-footer">
          <span className="hint">Se leen CREATE TABLE, ALTER TABLE … ADD o MODIFY y COMMENT ON. Secuencias, índices y demás se ignoran.</span>
          <button onClick={onClose}>Cancelar</button>
          <button className="primary" disabled={!hasChanges} onClick={confirmImport}>
            {options.mode === 'add' ? 'Agregar al diagrama' : 'Generar diagrama'}
          </button>
        </footer>
      </div>
    </div>
  );
}
