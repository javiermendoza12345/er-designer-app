import { memo, useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import { MAX_COLUMNS, MAX_ROWS, copyTable, decodeText, flagOf, guessFlagColumn, moveColumn, moveRow, parseTable, squared } from './dataTable';
import type { TablePaint } from './tableLook';
import { applyTranslation, canTranslate, openTranslator, readTranslation, textsOf, translateTable, translationPrompt, type Lang } from './translate';
import type { DataTableData } from './types';
import { useEscape } from './useEscape';

type Props = {
  data: DataTableData;
  /** A table that is not in the diagram yet: opens ready to paste its content. */
  isNew: boolean;
  diagramFont: string;
  /** Colors and borders for the copy that goes to Word, when they are not the usual ones. */
  wordPaint: (data: DataTableData) => TablePaint | undefined;
  onSave: (data: DataTableData) => void;
  onClose: () => void;
};

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const REVIEW = 'Traducido. Revisa el texto: puedes corregir cualquier celda.';

type Axis = 'row' | 'column';
/** Where the dragged row or column would land: beside that one. */
type Drop = { axis: Axis; index: number; after: boolean };
const dropClass = (after: boolean | undefined) => (after === undefined ? '' : after ? ' drop-after' : ' drop-before');

type GripProps = {
  axis: Axis;
  index: number;
  onStart: (axis: Axis, index: number) => void;
  onEnd: () => void;
  onStep: (axis: Axis, index: number, delta: -1 | 1) => void;
};

/** Handle to move a row or a column: by dragging it, or with the arrow keys. */
function Grip({ axis, index, onStart, onEnd, onStep }: GripProps) {
  const row = axis === 'row';
  const onKeyDown = (e: KeyboardEvent) => {
    const delta = e.key === (row ? 'ArrowUp' : 'ArrowLeft') ? -1 : e.key === (row ? 'ArrowDown' : 'ArrowRight') ? 1 : 0;
    if (!delta) return;
    e.preventDefault();
    onStep(axis, index, delta);
  };
  return (
    <span
      className="grip"
      role="button"
      tabIndex={0}
      draggable
      data-grip={`${axis}-${index}`}
      title={`Arrastra para mover la ${row ? 'fila' : 'columna'} (o usa las flechas ${row ? '↑ ↓' : '← →'})`}
      aria-label={`Mover la ${row ? 'fila' : 'columna'} ${index + 1}`}
      onDragStart={(e) => {
        // Our own type, so a field that is not ours does not receive text.
        e.dataTransfer.setData('application/x-table-part', axis);
        e.dataTransfer.effectAllowed = 'move';
        const part = e.currentTarget.closest(row ? 'tr' : 'th');
        if (part) e.dataTransfer.setDragImage(part, 10, 10);
        onStart(axis, index);
      }}
      onDragEnd={onEnd}
      onKeyDown={onKeyDown}
    >
      ⠿
    </span>
  );
}

type RowProps = Omit<GripProps, 'axis' | 'index'> & {
  dropAfter: boolean | undefined;
  cells: string[];
  index: number;
  off: boolean;
  onCell: (row: number, column: number, text: string) => void;
  onPaste: (event: ClipboardEvent, row: number, column: number) => void;
  onRemove: (row: number) => void;
};

/** Memoized: typing in a cell redraws only its row. */
const Row = memo(function Row({ cells, index, off, dropAfter, onCell, onPaste, onRemove, ...grip }: RowProps) {
  return (
    <tr className={`${off ? 'off' : ''}${dropClass(dropAfter)}`}>
      <td className="row-tools">
        <Grip axis="row" index={index} {...grip} />
        <button title="Quitar la fila" aria-label={`Quitar la fila ${index + 1}`} onClick={() => onRemove(index)}>
          ✕
        </button>
      </td>
      {cells.map((text, c) => (
        <td key={c}>
          <textarea rows={1} spellCheck={false} aria-label={`Fila ${index + 1}, columna ${c + 1}`} value={text} onChange={(e) => onCell(index, c, e.target.value)} onPaste={(e) => onPaste(e, index, c)} />
        </td>
      ))}
    </tr>
  );
});

/** Editor of a data table: cells, pasting from other programs and translation. */
export default function DataTableDialog({ data, isNew, diagramFont, wordPaint, onSave, onClose }: Props) {
  const [draft, setDraft] = useState(data);
  const [pasting, setPasting] = useState(isNew);
  const [text, setText] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  const [importAs, setImportAs] = useState<Lang | 'same'>('same');
  const [to, setTo] = useState<Lang>('en');
  const [headers, setHeaders] = useState(true);
  const [chat, setChat] = useState(false);
  const [answer, setAnswer] = useState('');
  /** The table before translating it. */
  const [original, setOriginal] = useState<DataTableData | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const close = useCallback(() => {
    if ((draft !== data || text.trim()) && !confirm('¿Cerrar sin guardar los cambios de la tabla?')) return;
    onClose();
  }, [draft, data, text, onClose]);
  useEscape(close);

  const change = (patch: Partial<DataTableData>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setInfo('');
  };
  const onCell = useCallback((row: number, column: number, value: string) => {
    setDraft((d) => ({ ...d, rows: d.rows.map((r, i) => (i === row ? r.map((c, j) => (j === column ? value : c)) : r)) }));
  }, []);
  const onRemoveRow = useCallback((row: number) => setDraft((d) => ({ ...d, rows: d.rows.filter((_, i) => i !== row) })), []);

  /** Pasting several cells fills the table from there, adding rows and columns when needed. Row -1 is the header. */
  const onPasteCells = useCallback((event: ClipboardEvent, row: number, column: number) => {
    const pasted = event.clipboardData.getData('text/plain');
    if (!pasted.includes('\t')) return; // a single value or a paragraph: the field's own paste
    const { rows } = parseTable(pasted);
    event.preventDefault();
    setDraft((d) => {
      const grid = [d.columns, ...d.rows].map((r) => [...r]);
      rows.forEach((cells, r) => {
        const at = row + 1 + r;
        if (at > MAX_ROWS) return;
        grid[at] ??= [];
        cells.forEach((value, c) => {
          if (column + c < MAX_COLUMNS) grid[at][column + c] = value;
        });
      });
      const [columns, ...body] = grid;
      return { ...d, ...squared(columns, body) };
    });
  }, []);

  const removeColumn = (column: number) => {
    const { flagColumn } = draft;
    change({
      columns: draft.columns.filter((_, i) => i !== column),
      rows: draft.rows.map((r) => r.filter((_, i) => i !== column)),
      flagColumn: flagColumn === undefined || flagColumn === column ? undefined : flagColumn > column ? flagColumn - 1 : flagColumn,
    });
  };

  const dragged = useRef<{ axis: Axis; index: number } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const onGripStart = useCallback((axis: Axis, index: number) => {
    dragged.current = { axis, index };
  }, []);
  const onGripEnd = useCallback(() => {
    dragged.current = null;
    setDrop(null);
  }, []);
  const sizes = useRef({ row: 0, column: 0 });
  sizes.current = { row: draft.rows.length, column: draft.columns.length };
  const move = useCallback((axis: Axis, from: number, to: number) => {
    const apply = axis === 'row' ? moveRow : moveColumn;
    const { row, column } = sizes.current;
    setDraft((d) => apply(d, from, to));
    // The copy from before translating follows along, so undoing the translation keeps the new order.
    setOriginal((o) => (o && o.rows.length === row && o.columns.length === column ? apply(o, from, to) : o));
  }, []);
  const onGripStep = useCallback(
    (axis: Axis, index: number, delta: -1 | 1) => {
      const to = index + delta;
      if (to < 0 || to >= sizes.current[axis]) return;
      move(axis, index, to);
      // The handle stays focused, so the arrows can be pressed again.
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-grip="${axis}-${to}"]`)?.focus());
    },
    [move],
  );
  const grip = { onStart: onGripStart, onEnd: onGripEnd, onStep: onGripStep };

  const onDragOver = (event: DragEvent) => {
    const part = dragged.current;
    if (!part) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const target = event.target as Element;
    let next: Drop | null = null;
    if (part.axis === 'row') {
      const row = target.closest<HTMLTableRowElement>('tr');
      const box = row?.getBoundingClientRect();
      if (row?.closest('thead')) next = { axis: 'row', index: 0, after: false };
      else if (row && box) next = { axis: 'row', index: row.sectionRowIndex, after: event.clientY > box.top + box.height / 2 };
    } else {
      const cell = target.closest<HTMLTableCellElement>('th, td');
      const box = cell?.getBoundingClientRect();
      // The first cell of each row holds its tools.
      if (cell?.cellIndex === 0) next = { axis: 'column', index: 0, after: false };
      else if (cell && box) next = { axis: 'column', index: cell.cellIndex - 1, after: event.clientX > box.left + box.width / 2 };
    }
    if (next && (next.axis !== drop?.axis || next.index !== drop.index || next.after !== drop.after)) setDrop(next);
  };
  const onDrop = (event: DragEvent) => {
    const part = dragged.current;
    if (!part) return;
    event.preventDefault();
    if (drop) {
      const at = drop.index + (drop.after ? 1 : 0);
      const to = at > part.index ? at - 1 : at;
      if (to !== part.index) move(part.axis, part.index, to);
    }
    onGripEnd();
  };

  /** Translates with the browser and leaves the result in the editor. */
  const translate = async (table: DataTableData, lang: Lang) => {
    setError('');
    setInfo('');
    if (!textsOf(table, lang, headers).length) {
      setInfo('No hay textos que traducir: los códigos, números y nombres con guion bajo se dejan igual.');
      return;
    }
    const controller = new AbortController();
    abort.current = controller;
    setBusy('Preparando el traductor…');
    let translator: Awaited<ReturnType<typeof openTranslator>> | undefined;
    try {
      // Opened with the first text that needs it: a table of known words does without it.
      const withBrowser = async (t: string) => {
        translator ??= await openTranslator(
          lang,
          (p) => setBusy(p < 100 ? `Descargando el idioma (solo la primera vez)… ${p} %` : 'Preparando el traductor…'),
          controller.signal,
        );
        return translator.translate(t);
      };
      const result = await translateTable(table, lang, headers, withBrowser, (n, total) => setBusy(`Traduciendo… ${n} de ${total}`), controller.signal);
      setOriginal(table);
      setDraft(result);
      setInfo(REVIEW);
    } catch (err) {
      if (!controller.signal.aborted) setError(message(err));
    } finally {
      translator?.destroy?.();
      setBusy('');
    }
  };

  const usePasted = async () => {
    setError('');
    const { rows, cut } = parseTable(text);
    if (!rows.length) {
      setError('No hay ninguna tabla en el texto.');
      return;
    }
    const widest = Math.max(...rows.map((r) => r.length));
    const head = hasHeader ? rows[0] : Array.from({ length: widest }, (_, i) => `Columna ${i + 1}`);
    const grid = squared(head, (hasHeader ? rows.slice(1) : rows).slice(0, MAX_ROWS));
    const table: DataTableData = { ...draft, ...grid, flagColumn: guessFlagColumn(grid.columns, grid.rows) };
    setDraft(table);
    setText('');
    setPasting(false);
    setOriginal(null);
    if (importAs !== 'same') {
      setTo(importAs);
      await translate(table, importAs);
    }
    if (cut) setError(`La tabla es muy grande: se tomaron las primeras ${MAX_ROWS} filas y ${MAX_COLUMNS} columnas.`);
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (/\.(xls[xmb]?|ods|docx?|pdf)$/i.test(file.name)) {
      setError('Ese archivo no se puede leer directamente. Ábrelo, copia las celdas con Ctrl+C y pégalas aquí, o guárdalo como CSV.');
      return;
    }
    setText(decodeText(await file.arrayBuffer()));
    if (!draft.title) change({ title: file.name.replace(/\.[^.]+$/, '') });
  };

  const onCopy = async () => {
    setError('');
    try {
      await copyTable(draft, diagramFont, wordPaint(draft));
      setInfo('Tabla copiada. Pégala en Word, Outlook o Excel con Ctrl+V.');
    } catch {
      setError('El navegador no permitió copiar la tabla.');
    }
  };

  const texts = chat ? textsOf(draft, to, headers) : [];
  const onCopyPrompt = async () => {
    setError('');
    try {
      await navigator.clipboard.writeText(translationPrompt(texts, to));
      setInfo('Instrucciones copiadas. Pégalas en un chat de Claude.');
    } catch {
      setError('El navegador no permitió copiar.');
    }
  };
  const onAnswer = () => {
    setError('');
    try {
      const done = readTranslation(answer, texts);
      setOriginal(draft);
      setDraft(applyTranslation(draft, done, headers, to));
      setAnswer('');
      setChat(false);
      setInfo(REVIEW);
    } catch (err) {
      setError(message(err));
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && close()}>
      <div className="modal data-table-dialog" role="dialog" aria-label="Tabla de datos">
        <header className="modal-header">
          <h3>{isNew ? 'Importar tabla de datos' : 'Tabla de datos'}</h3>
          <button onClick={close} title="Cerrar (Esc)">
            ✕
          </button>
        </header>

        <input type="text" aria-label="Título de la tabla" placeholder="Título (opcional)" value={draft.title} disabled={!!busy} onChange={(e) => change({ title: e.target.value })} />

        {pasting ? (
          <div className="table-paste">
            <p className="hint">Copia las celdas en Excel, Word, una página o tu herramienta de SQL y pégalas aquí. También sirve texto CSV o Markdown.</p>
            <textarea className="sql-input" aria-label="Contenido de la tabla" autoFocus spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} placeholder={'ID\tNOMBRE\tACTIVO\n1\tRegla general\t1'} />
            <div className="table-tools">
              <button onClick={() => fileInput.current?.click()}>Abrir archivo CSV…</button>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.tsv,.txt,.md,text/csv,text/plain"
                hidden
                onChange={(e) => {
                  openFile(e.target.files?.[0]).catch(() => setError('No se pudo leer el archivo.'));
                  e.target.value = '';
                }}
              />
              <label className="check">
                <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} /> La primera fila son los encabezados
              </label>
              <select aria-label="Idioma al importar" value={importAs} onChange={(e) => setImportAs(e.target.value as Lang | 'same')}>
                <option value="same">Dejar el texto como está</option>
                <option value="en">Traducir de español a inglés</option>
                <option value="es">Traducir de inglés a español</option>
              </select>
              <span className="grow" />
              <button onClick={() => setPasting(false)}>{isNew ? 'Escribirla a mano' : 'Volver'}</button>
              <button className="primary" disabled={!text.trim()} onClick={usePasted}>
                Usar este contenido
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="table-tools">
              <button disabled={!!busy} onClick={() => setPasting(true)}>
                Pegar contenido…
              </button>
              <button disabled={!!busy || draft.rows.length >= MAX_ROWS} onClick={() => change({ rows: [...draft.rows, draft.columns.map(() => '')] })}>
                + Fila
              </button>
              <button
                disabled={!!busy || draft.columns.length >= MAX_COLUMNS}
                onClick={() => change({ columns: [...draft.columns, `Columna ${draft.columns.length + 1}`], rows: draft.rows.map((r) => [...r, '']) })}
              >
                + Columna
              </button>
              <button disabled={!!busy} onClick={onCopy}>
                Copiar para Word
              </button>
              <span className="grow" />
              <select aria-label="Traducción" value={to} disabled={!!busy} onChange={(e) => setTo(e.target.value as Lang)}>
                <option value="en">Español → inglés</option>
                <option value="es">Inglés → español</option>
              </select>
              <label className="check" title="Los nombres con guion bajo, como TIPO_PAGO, nunca cambian">
                <input type="checkbox" checked={headers} disabled={!!busy} onChange={(e) => setHeaders(e.target.checked)} /> También encabezados
              </label>
              {canTranslate() && (
                <button className="primary" disabled={!!busy} onClick={() => translate(draft, to)}>
                  Traducir
                </button>
              )}
              <button disabled={!!busy} aria-pressed={chat} onClick={() => setChat((v) => !v)}>
                Con Claude…
              </button>
              {original && (
                <button
                  disabled={!!busy}
                  onClick={() => {
                    setDraft(original);
                    setOriginal(null);
                    setInfo('');
                  }}
                >
                  Deshacer traducción
                </button>
              )}
            </div>
            {chat && (
              <div className="table-chat">
                <p className="hint">
                  Copia las instrucciones ({texts.length} textos), pégalas en un chat de Claude y trae aquí su respuesta. Antes confirma que el contenido se pueda compartir.
                </p>
                <button disabled={!texts.length} onClick={onCopyPrompt}>
                  Copiar instrucciones
                </button>
                <textarea aria-label="Respuesta de Claude" rows={2} spellCheck={false} placeholder={'["…", "…"]'} value={answer} onChange={(e) => setAnswer(e.target.value)} />
                <button className="primary" disabled={!answer.trim()} onClick={onAnswer}>
                  Aplicar
                </button>
              </div>
            )}
            <div className="table-grid" onDragEnter={onDragOver} onDragOver={onDragOver} onDrop={onDrop}>
              <fieldset disabled={!!busy} inert={!!busy}>
                <table>
                  <thead>
                    <tr>
                      <th className="row-tools" />
                      {draft.columns.map((name, c) => (
                        <th key={c} className={drop?.axis === 'column' && drop.index === c ? dropClass(drop.after).trim() : undefined}>
                          <div>
                            <Grip axis="column" index={c} {...grip} />
                            <input
                              type="text"
                              aria-label={`Encabezado ${c + 1}`}
                              value={name}
                              onChange={(e) => change({ columns: draft.columns.map((n, i) => (i === c ? e.target.value : n)) })}
                              onPaste={(e) => onPasteCells(e, -1, c)}
                            />
                            {draft.columns.length > 1 && (
                              <button title="Quitar la columna" aria-label={`Quitar la columna ${c + 1}`} onClick={() => removeColumn(c)}>
                                ✕
                              </button>
                            )}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {draft.rows.map((cells, r) => (
                      <Row key={r} cells={cells} index={r} off={draft.flagColumn !== undefined && flagOf(cells[draft.flagColumn]) === 'off'} onCell={onCell} onPaste={onPasteCells} onRemove={onRemoveRow} dropAfter={drop?.axis === 'row' && drop.index === r ? drop.after : undefined} {...grip} />
                    ))}
                  </tbody>
                </table>
              </fieldset>
            </div>
          </>
        )}

        {error && <p className="warning-box">{error}</p>}
        <footer className="modal-footer">
          <span className="hint" role="status">
            {busy || info || (pasting ? '' : 'Arrastra ⠿ para mover una fila o columna. Puedes pegar varias celdas a la vez.')}
          </span>
          {busy && <button onClick={() => abort.current?.abort()}>Detener</button>}
          <button onClick={close}>Cancelar</button>
          <button className="primary" disabled={!!busy || pasting} onClick={() => onSave(draft)}>
            {isNew ? 'Agregar al diagrama' : 'Guardar'}
          </button>
        </footer>
      </div>
    </div>
  );
}
