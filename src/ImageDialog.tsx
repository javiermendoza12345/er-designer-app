import { useCallback, useEffect, useRef, useState } from 'react';
import MiniDiagram from './MiniDiagram';
import { convertAnswer, manualPrompt, readImage, sourceFromUrl, toDiagram, type Conversion, type ImageSource, type TextLanguage } from './imageImport';
import { downloadJson } from './io';
import type { DiagramFile, DiagramKind } from './types';
import { useEscape } from './useEscape';

type Props = {
  /** Kind of the open diagram, to offer adding what was read to it; null when it is empty. */
  openKind: DiagramKind | null;
  onOpen: (file: DiagramFile, mode: 'new' | 'add') => void;
  onClose: () => void;
};

/** Kept only in memory: closing or reloading the page forgets the key. */
let rememberedKey = '';

/** Converts a picture of a table, an ER diagram or a flowchart into a diagram of this editor. */
export default function ImageDialog({ openKind, onOpen, onClose }: Props) {
  const [method, setMethod] = useState<'api' | 'chat'>('api');
  const [source, setSource] = useState<ImageSource | null>(null);
  const [preview, setPreview] = useState('');
  const [imageName, setImageName] = useState('');
  const [address, setAddress] = useState('');
  const [apiKey, setApiKey] = useState(rememberedKey);
  const [answer, setAnswer] = useState('');
  const [copied, setCopied] = useState(false);
  const [language, setLanguage] = useState<TextLanguage>('same');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Conversion | null>(null);
  const [mode, setMode] = useState<'new' | 'add'>('new');
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  const close = useCallback(() => {
    abort.current?.abort();
    onClose();
  }, [onClose]);
  useEscape(close);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => () => {
    if (preview.startsWith('blob:')) URL.revokeObjectURL(preview);
  }, [preview]);

  const takeFile = useCallback((file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Ese archivo no es una imagen. Usa PNG, JPG, WebP, GIF o SVG.');
      return;
    }
    setError('');
    setResult(null);
    setSource({ kind: 'blob', blob: file });
    setPreview(URL.createObjectURL(file));
    setImageName(file.name.replace(/\.[^.]+$/, ''));
  }, []);

  // A screenshot can be pasted straight from the clipboard.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (!file) return;
      e.preventDefault();
      takeFile(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [takeFile]);

  const loadUrl = async () => {
    setError('');
    setResult(null);
    setBusy(true);
    try {
      const found = await sourceFromUrl(address);
      setSource(found);
      setPreview(found.kind === 'blob' ? URL.createObjectURL(found.blob) : found.url);
      setImageName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const convert = async () => {
    setError('');
    setResult(null);
    const name = imageName || 'diagrama desde imagen';
    if (method === 'chat') {
      try {
        setResult(convertAnswer(answer, name));
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
      return;
    }
    if (!source) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    try {
      rememberedKey = apiKey.trim();
      const read = await readImage(source, rememberedKey, controller.signal, language);
      if (!controller.signal.aborted) setResult(toDiagram(read, name));
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(manualPrompt(language));
      setCopied(true);
    } catch {
      setError('El navegador no permitió copiar. Selecciona el texto de las instrucciones y cópialo con Ctrl+C.');
    }
  };

  const readKind = result?.file.kind ?? 'er';
  const isFlow = readKind === 'flow';
  // Data tables fit in any diagram; ER tables only in an ER one.
  const addable = !!openKind && !!result && (readKind === 'tables' || (readKind === 'er' && openKind === 'er'));
  const ready = method === 'api' ? !!source && !!apiKey.trim() : !!answer.trim();

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <div className="modal image-import" role="dialog" aria-label="Convertir imagen en diagrama">
        <header className="modal-header">
          <h3>Convertir imagen en diagrama</h3>
          <button onClick={close} title="Cerrar (Esc)">
            ✕
          </button>
        </header>

        <div className="format-tabs" role="radiogroup" aria-label="Forma de convertir">
          <button role="radio" aria-checked={method === 'api'} className={method === 'api' ? 'active' : ''} onClick={() => setMethod('api')}>
            Automático (clave de API)
          </button>
          <button role="radio" aria-checked={method === 'chat'} className={method === 'chat' ? 'active' : ''} onClick={() => setMethod('chat')}>
            Con un chat de Claude (sin clave)
          </button>
        </div>

        <label className="image-language">
          Texto del resultado
          <select
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value as TextLanguage);
              setCopied(false);
            }}
          >
            <option value="same">Como está en la imagen</option>
            <option value="en">Traducido al inglés</option>
            <option value="es">Traducido al español</option>
          </select>
        </label>

        <div className="image-body">
          {method === 'api' ? (
            <div className="image-column">
              <div
                className="drop-zone"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  takeFile(e.dataTransfer.files[0]);
                }}
              >
                {preview ? <img src={preview} alt="Imagen elegida" /> : <span className="hint">Arrastra una imagen aquí o pégala con Ctrl+V</span>}
              </div>
              <button onClick={() => fileInput.current?.click()}>Elegir imagen del equipo…</button>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  takeFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (address.trim()) void loadUrl();
                }}
              >
                <input type="url" aria-label="Dirección de la imagen" placeholder="o la dirección: https://…/diagrama.png" value={address} onChange={(e) => setAddress(e.target.value)} />
                <button type="submit" disabled={busy || !address.trim()}>
                  Cargar
                </button>
              </form>
              <label>
                Clave de la API de Claude
                <input type="password" autoComplete="off" placeholder="sk-ant-…" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
              </label>
              <p className="hint">
                Crea la clave en{' '}
                <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
                  platform.claude.com
                </a>
                ; la cuenta necesita saldo y cada lectura se cobra. No se guarda: se olvida al cerrar o recargar la página.
              </p>
            </div>
          ) : (
            <div className="image-column">
              <p className="step">
                <strong>1.</strong> Copia las instrucciones y pégalas en un chat de Claude junto con la imagen.
              </p>
              <button onClick={copyPrompt}>{copied ? '✓ Instrucciones copiadas' : 'Copiar instrucciones'}</button>
              <details>
                <summary>Ver las instrucciones</summary>
                <textarea className="sql-input" readOnly value={manualPrompt(language)} rows={6} />
              </details>
              <p className="step">
                <strong>2.</strong> Pega aquí la respuesta:
              </p>
              <textarea
                className="sql-input"
                aria-label="Respuesta de Claude"
                value={answer}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  setResult(null);
                }}
                placeholder={'{ "diagramType": "…", "title": "…", … }'}
                spellCheck={false}
              />
            </div>
          )}

          <div className="image-column">
            {error && <p className="warning-box">{error}</p>}
            {busy && <p className="hint">Leyendo la imagen… En diagramas grandes puede tardar un par de minutos.</p>}
            {!result && !busy && !error && <p className="hint">Lee tablas de datos, diagramas entidad-relación y diagramas de flujo. Aquí verás el resultado antes de abrirlo.</p>}
            {result && (
              <>
                <MiniDiagram nodes={result.file.nodes} edges={result.file.edges} fontSize={result.file.style.fontSize} width={360} height={220} />
                <div className="import-summary">
                  Se encontraron <strong>{result.file.nodes.length}</strong> {isFlow ? 'figuras' : 'tablas'}
                  {readKind !== 'tables' && (
                    <>
                      {' '}
                      y <strong>{result.file.edges.length}</strong> {isFlow ? 'líneas' : 'relaciones'}
                    </>
                  )}
                  . Compáralas con la imagen: puede haber errores de lectura.
                </div>
                {result.warnings.length > 0 && (
                  <div className="modal-warnings">
                    <strong>Por revisar ({result.warnings.length})</strong>
                    <ul>
                      {result.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {addable && (
                  <div className="radio-row">
                    <label>
                      <input type="radio" checked={mode === 'new'} onChange={() => setMode('new')} /> Abrir como proyecto nuevo
                    </label>
                    <label>
                      <input type="radio" checked={mode === 'add'} onChange={() => setMode('add')} /> Agregar al diagrama actual
                    </label>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <footer className="modal-footer">
          <span className="hint">La imagen se envía a Anthropic para leerla. Antes de usar diagramas de la empresa, confirma que esté permitido.</span>
          {busy && method === 'api' ? <button onClick={() => abort.current?.abort()}>Detener</button> : <button onClick={close}>Cancelar</button>}
          {result ? (
            <>
              <button onClick={() => downloadJson(result.file)}>Descargar .json</button>
              <button className="primary" onClick={() => onOpen(result.file, addable ? mode : 'new')}>
                Abrir en el editor
              </button>
            </>
          ) : (
            <button className="primary" disabled={busy || !ready} onClick={convert}>
              Convertir
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
