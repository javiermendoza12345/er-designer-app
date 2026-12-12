import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { KIND_INFO } from './diagramKinds';
import { parseMermaid } from './mermaidImport';
import type { DiagramFile } from './types';
import { useEscape } from './useEscape';

type Props = {
  onOpen: (files: DiagramFile[]) => void;
  onClose: () => void;
};

const EXAMPLE = `flowchart TB
    A([Inicio]) --> B{¿Datos válidos?}
    B -->|Sí| C[Guardar]
    B -->|No| A`;

/** Reads pasted Mermaid text (or a .mmd or .md file) and opens its diagrams. */
export default function MermaidDialog({ onOpen, onClose }: Props) {
  const [text, setText] = useState('');
  const [name, setName] = useState('mermaid');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const deferred = useDeferredValue(text);
  const result = useMemo(() => {
    if (!deferred.trim()) return null;
    try {
      return parseMermaid(deferred, name);
    } catch {
      return { files: [], warnings: ['No se pudo leer ese texto.'] };
    }
  }, [deferred, name]);
  useEscape(onClose);

  const openFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      setText(await file.text());
      setName(file.name.replace(/\.[^.]+$/, '') || 'mermaid');
      setError('');
    } catch {
      setError('No se pudo leer el archivo.');
    }
  };

  const files = result?.files ?? [];
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Importar Mermaid">
        <header className="modal-header">
          <h3>Importar Mermaid</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>
        <div className="modal-options">
          <button onClick={() => fileInput.current?.click()}>Abrir archivo (.mmd o .md)…</button>
          <input ref={fileInput} type="file" accept=".mmd,.mermaid,.md,.markdown,.txt" hidden onChange={openFile} />
          <p className="hint">Entiende ER, flujo, clases, estados, secuencia, mapa mental y Gantt. De un README toma todos sus bloques ```mermaid.</p>
        </div>
        <textarea className="sql-output" value={text} placeholder={`Pega aquí el texto, por ejemplo:\n\n${EXAMPLE}`} spellCheck={false} aria-label="Texto de Mermaid" onChange={(e) => setText(e.target.value)} />
        {error && <p className="warning-box">{error}</p>}
        {result && (
          <div className="import-summary">
            {files.length > 0 && (
              <strong>
                {files.map((f) => `${KIND_INFO[f.kind ?? 'er'].label}: ${f.nodes.length} ${f.nodes.length === 1 ? 'elemento' : 'elementos'}${f.edges.length ? ` y ${f.edges.length} ${f.edges.length === 1 ? 'línea' : 'líneas'}` : ''}`).join(' · ')}
              </strong>
            )}
            {result.warnings.map((w) => (
              <p key={w} className="warning-box">
                {w}
              </p>
            ))}
          </div>
        )}
        <footer className="modal-footer">
          <span className="hint">Cada diagrama se abre en su propia pestaña, ya acomodado.</span>
          <button onClick={onClose}>Cancelar</button>
          <button className="primary" disabled={!files.length} onClick={() => onOpen(files)}>
            {files.length > 1 ? `Abrir ${files.length} diagramas` : 'Abrir diagrama'}
          </button>
        </footer>
      </div>
    </div>
  );
}
