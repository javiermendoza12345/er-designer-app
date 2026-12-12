import { useEffect, useMemo, useRef, useState } from 'react';
import { compareVersions, describeColumn, generateAlter, hasChanges, type Comparison, type Version } from './compare';
import { bareName, type SqlForeignKey } from './ddl';
import { DIALECTS, DIALECT_LABELS, detectDialect, type Dialect } from './dialects';
import { downloadText, parseDiagramFile, safeFileName } from './io';
import { listProjects } from './projects';
import { buildDiagram, parseScript } from './sqlImport';
import { isRelation, isTable, type DiagramFile } from './types';
import { useCopy } from './useCopy';
import { useEscape } from './useEscape';

type Props = {
  /** The open diagram. */
  file: DiagramFile;
  currentId: string;
  onClose: () => void;
};

const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });

export const versionOf = (file: DiagramFile, name = file.name): Version => ({
  name,
  nodes: file.nodes.filter(isTable),
  edges: file.edges.filter(isRelation),
  dialect: file.style.dialect ?? 'oracle',
});

/** The other version from a diagram saved as .json or from the script of a database. */
export function readVersion(text: string, name: string, fallback: Dialect): Version {
  if (/^\s*\{/.test(text)) {
    const file = parseDiagramFile(text);
    if ((file.kind ?? 'er') !== 'er') throw new Error('Ese archivo no es un diagrama entidad-relación.');
    return versionOf(file, name);
  }
  const dialect = detectDialect(text, fallback);
  const { nodes, edges } = buildDiagram(parseScript(text, dialect), [], { mode: 'replace', createMissing: true });
  if (!nodes.length) throw new Error('No se encontraron tablas en ese archivo.');
  return { name, nodes, edges, dialect };
}

/** Compares the open ER diagram with another version and writes the script with the changes. */
export default function CompareDialog({ file, currentId, onClose }: Props) {
  const own = useMemo(() => versionOf(file), [file]);
  const [projects, setProjects] = useState<{ id: string; label: string; version: Version }[]>([]);
  const [chosen, setChosen] = useState('');
  const [opened, setOpened] = useState<Version | null>(null);
  const [swapped, setSwapped] = useState(false);
  const [dialect, setDialect] = useState(own.dialect);
  const [schema, setSchema] = useState('');
  const [includeDrops, setIncludeDrops] = useState(false);
  const [view, setView] = useState<'changes' | 'script'>('changes');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const textArea = useRef<HTMLTextAreaElement>(null);
  const { copied, copy } = useCopy();
  useEscape(onClose);

  useEffect(() => {
    listProjects()
      .then((list) =>
        setProjects(
          list
            .filter((p) => p.id !== currentId && (p.file.kind ?? 'er') === 'er' && p.file.nodes.some(isTable))
            .map((p) => ({ id: p.id, label: `${p.file.name} (${dateFormat.format(p.updatedAt)})`, version: versionOf(p.file) })),
        ),
      )
      // Without a project list, a file can still be opened.
      .catch(() => {});
  }, [currentId]);

  const openFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    try {
      setOpened(readVersion(await picked.text(), picked.name, own.dialect));
      setChosen('file');
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el archivo.');
    }
  };

  const other = chosen === 'file' ? opened : projects.find((p) => p.id === chosen)?.version;
  const result = useMemo(() => {
    if (!other) return null;
    const [before, after] = swapped ? [own, other] : [other, own];
    const comparison = compareVersions(before, after, { dialect, schema });
    return { before, after, comparison, ...generateAlter(comparison, { before: before.name, after: after.name }, { includeDrops }) };
  }, [own, other, swapped, dialect, schema, includeDrops]);
  const different = !!result && hasChanges(result.comparison);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal compare" role="dialog" aria-label="Comparar versiones">
        <header className="modal-header">
          <h3>Comparar versiones</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>

        <div className="modal-options">
          <label>
            Comparar «{own.name}» con
            <select value={chosen} onChange={(e) => setChosen(e.target.value)}>
              <option value="">Elige la otra versión…</option>
              {opened && <option value="file">{opened.name}</option>}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => fileInput.current?.click()}>Abrir archivo (.json o .sql)…</button>
          <input ref={fileInput} type="file" accept=".json,.sql,.txt,.ddl" hidden onChange={openFile} />
          <label>
            Base de datos
            <select value={dialect} onChange={(e) => setDialect(e.target.value as Dialect)}>
              {DIALECTS.map((d) => (
                <option key={d} value={d}>
                  {DIALECT_LABELS[d]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && <p className="warning-box">{error}</p>}

        {!result && (
          <p className="hint compare-empty">
            Elige un proyecto reciente, el archivo .json de una versión guardada antes o el script .sql de tu base. Verás qué cambió y el script ALTER TABLE para aplicarlo.
          </p>
        )}
        {result && (
          <>
            <div className="compare-direction">
              <span>
                De <strong>{result.before.name}</strong> (antes) a <strong>{result.after.name}</strong> (después)
              </span>
              <button onClick={() => setSwapped((v) => !v)}>⇄ Invertir</button>
              <span className="spacer" />
              <div className="compare-tabs" role="tablist">
                <button role="tab" aria-selected={view === 'changes'} className={view === 'changes' ? 'active' : ''} onClick={() => setView('changes')}>
                  Cambios
                </button>
                <button role="tab" aria-selected={view === 'script'} className={view === 'script' ? 'active' : ''} onClick={() => setView('script')}>
                  Script ALTER TABLE
                </button>
              </div>
            </div>

            {!different && <p className="hint compare-empty">Las dos versiones tienen las mismas tablas, columnas y relaciones.</p>}
            {different && view === 'changes' && <Changes comparison={result.comparison} />}
            {different && view === 'script' && (
              <>
                <div className="modal-options">
                  <label>
                    Esquema (opcional)
                    <input value={schema} placeholder="p. ej. MI_ESQUEMA" maxLength={128} onChange={(e) => setSchema(e.target.value)} />
                  </label>
                  <label className="check" title="Sin marcar, los DROP TABLE y DROP COLUMN van como comentario al final del script">
                    <input type="checkbox" checked={includeDrops} onChange={(e) => setIncludeDrops(e.target.checked)} />
                    Incluir lo que borra datos (DROP)
                  </label>
                </div>
                {result.warnings.length > 0 && (
                  <div className="modal-warnings">
                    <strong>Avisos ({result.warnings.length})</strong>
                    <ul>
                      {result.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <textarea ref={textArea} className="sql-output" readOnly value={result.sql} spellCheck={false} aria-label="Script" />
              </>
            )}
          </>
        )}

        <footer className="modal-footer">
          <span className="hint">
            {view === 'script' ? 'Revisa el script y haz un respaldo antes de ejecutarlo.' : 'Las columnas marcadas «Por eliminar» cuentan como eliminadas en la versión nueva.'}
          </span>
          {different && view === 'script' ? (
            <>
              <button onClick={() => copy(result.sql, textArea.current)}>{copied ? '¡Copiado!' : 'Copiar'}</button>
              <button className="primary" onClick={() => downloadText(result.sql, `${safeFileName(result.after.name)}_cambios.sql`, 'application/sql')}>
                Descargar .sql
              </button>
            </>
          ) : (
            <button onClick={onClose}>Cerrar</button>
          )}
        </footer>
      </div>
    </div>
  );
}

const fkText = (fk: SqlForeignKey) =>
  `${bareName(fk.child.name)} (${fk.columns.map(bareName).join(', ')}) → ${bareName(fk.parent.name)} (${fk.parentColumns.map(bareName).join(', ')})${fk.onDelete ? `, ON DELETE ${fk.onDelete}` : ''}`;

/** The differences in words: green what is new, red what is gone, amber what changed. */
function Changes({ comparison: c }: { comparison: Comparison }) {
  const count = (n: number, one: string, many: string) => n > 0 && `${n} ${n === 1 ? one : many}`;
  return (
    <div className="compare-list">
      <p className="compare-summary">
        {[
          count(c.added.length, 'tabla nueva', 'tablas nuevas'),
          count(c.changed.length, 'tabla con cambios', 'tablas con cambios'),
          count(c.removed.length, 'tabla eliminada', 'tablas eliminadas'),
          count(c.fks.added.length, 'relación nueva', 'relaciones nuevas'),
          count(c.fks.removed.length, 'relación eliminada', 'relaciones eliminadas'),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {c.added.map((t) => (
        <section key={t.id}>
          <h4 className="is-new">+ {bareName(t.name)}</h4>
          <p className="hint">Tabla nueva, con {t.columns.length === 1 ? '1 columna' : `${t.columns.length} columnas`}.</p>
        </section>
      ))}
      {c.changed.map((t) => (
        <section key={t.after.id}>
          <h4 className="is-changed">{bareName(t.after.name)}</h4>
          <ul>
            {t.renamed && <li className="is-changed">Se llamaba {bareName(t.before.name)}</li>}
            {t.columnsAdded.map((col) => (
              <li key={col.id} className="is-new">
                + {bareName(col.name)} <code>{col.type}</code>
              </li>
            ))}
            {t.columnsChanged.map((col) => (
              <li key={col.after.id} className="is-changed">
                {bareName(col.after.name)}: {describeColumn(col)}
              </li>
            ))}
            {t.columnsRemoved.map((col) => (
              <li key={col.id} className="is-gone">
                − {bareName(col.name)} <code>{col.type}</code>
              </li>
            ))}
            {t.pk && (
              <li className="is-changed">
                Llave primaria: ({t.before.pk?.columns.map(bareName).join(', ') || 'ninguna'}) → ({t.after.pk?.columns.map(bareName).join(', ') || 'ninguna'})
              </li>
            )}
            {t.uniques.added.map((u) => (
              <li key={u.name} className="is-new">
                + UNIQUE ({u.columns.map(bareName).join(', ')})
              </li>
            ))}
            {t.uniques.removed.map((u) => (
              <li key={u.name} className="is-gone">
                − UNIQUE ({u.columns.map(bareName).join(', ')})
              </li>
            ))}
            {t.checks.added.map((k) => (
              <li key={k.name} className="is-new">
                + CHECK <code>{k.expression}</code>
              </li>
            ))}
            {t.checks.removed.map((k) => (
              <li key={k.name} className="is-gone">
                − CHECK <code>{k.expression}</code>
              </li>
            ))}
            {t.comment && <li className="is-changed">Cambió su comentario</li>}
          </ul>
        </section>
      ))}
      {c.removed.map((t) => (
        <section key={t.id}>
          <h4 className="is-gone">− {bareName(t.name)}</h4>
          <p className="hint">Tabla eliminada.</p>
        </section>
      ))}
      {c.fks.added.length + c.fks.removed.length > 0 && (
        <section>
          <h4>Relaciones</h4>
          <ul>
            {c.fks.added.map((fk) => (
              <li key={fk.name} className="is-new">
                + {fkText(fk)}
              </li>
            ))}
            {c.fks.removed.map((fk) => (
              <li key={fk.name} className="is-gone">
                − {fkText(fk)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
