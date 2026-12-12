import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { DIALECTS, DIALECT_LABELS, detectDialect, type Dialect } from './dialects';
import { buildDiagram, parseScript, translateScript, type ImportOptions, type ImportResult } from './sqlImport';
import type { RelationEdge, TableNode } from './types';

type Props = {
  existing: TableNode[];
  relations: RelationEdge[];
  /** Database the diagram is written for. */
  dialect: Dialect;
  /** `dialect`: the database the diagram is for after importing. */
  onImport: (result: ImportResult, mode: ImportOptions['mode'], dialect: Dialect) => void;
  onClose: () => void;
};

export default function ImportDialog({ existing, relations, dialect, onImport, onClose }: Props) {
  const [sql, setSql] = useState('');
  const [options, setOptions] = useState<ImportOptions>({ mode: 'replace', createMissing: true });
  const fileInput = useRef<HTMLInputElement>(null);
  const deferredSql = useDeferredValue(sql);

  // Parse as the user types so the summary shows what will be imported.
  const [chosen, setChosen] = useState<Dialect | null>(null);
  const detected = useMemo(() => detectDialect(deferredSql, dialect), [deferredSql, dialect]);
  const source = chosen ?? detected;
  // What is added to a diagram is written for the diagram's database.
  const target = options.mode === 'add' && existing.length ? dialect : source;
  const parsed = useMemo(() => (deferredSql.trim() ? translateScript(parseScript(deferredSql, source), target) : null), [deferredSql, source, target]);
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
    onImport(result, options.mode, target);
  };

  const ignoredText = Object.entries(ignored)
    .map(([kind, count]) => `${kind} (${count})`)
    .join(', ');

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Importar script SQL">
        <header className="modal-header">
          <h3>Importar script SQL</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>

        <div className="modal-options">
          <label>
            Base de datos
            <select value={chosen ?? ''} onChange={(e) => setChosen((e.target.value || null) as Dialect | null)}>
              <option value="">Detectar{sql.trim() ? ` (${DIALECT_LABELS[detected]})` : ''}</option>
              {DIALECTS.map((d) => (
                <option key={d} value={d}>
                  {DIALECT_LABELS[d]}
                </option>
              ))}
            </select>
          </label>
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
          placeholder="Pega aquí tu script: CREATE TABLE ..., ALTER TABLE ... ADD CONSTRAINT ..., COMMENT ON COLUMN ... (Oracle, PostgreSQL, MySQL o SQL Server)"
          spellCheck={false}
          autoFocus
        />

        {parsed && target !== source && (
          <p className="hint">
            Los tipos se convierten de {DIALECT_LABELS[source]} a {DIALECT_LABELS[target]}, la base de datos de este diagrama.
          </p>
        )}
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
          <span className="hint">Se leen CREATE TABLE, ALTER TABLE (agregar o cambiar) y los comentarios. Secuencias, índices y demás se ignoran.</span>
          <button onClick={onClose}>Cancelar</button>
          <button className="primary" disabled={!hasChanges} onClick={confirmImport}>
            {options.mode === 'add' ? 'Agregar al diagrama' : 'Generar diagrama'}
          </button>
        </footer>
      </div>
    </div>
  );
}
