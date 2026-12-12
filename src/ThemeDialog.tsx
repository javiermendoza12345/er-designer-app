import { useCallback, useState, type CSSProperties } from 'react';
import { DataTableView } from './DataTableNode';
import { ShapeGraphic } from './ShapeNode';
import { TableLookFields } from './TableLookSection';
import { newDataTable } from './dataTable';
import { compact, contrast, paintStyle, tablePaint } from './tableLook';
import { canvasVars } from './themes';
import { FONT_SUGGESTIONS, type Theme } from './types';
import { useEscape } from './useEscape';

type Props = {
  theme: Theme;
  isNew: boolean;
  /** Returns the message to show when it could not be saved. */
  onSave: (theme: Theme, apply: boolean) => string | null;
  onDelete: () => void;
  onClose: () => void;
};

type ColorKey = 'background' | 'edge' | 'header' | 'headerText' | 'body' | 'bodyAlt' | 'bodyText' | 'border' | 'line' | 'fill' | 'stroke' | 'shapeText' | 'onCanvas' | 'fk';

const SAMPLE = newDataTable({ x: 0, y: 0 }).data;
const ER_SAMPLE = [
  { key: 'PK', name: 'ID_CLIENTE', type: 'NUMBER' },
  { key: 'FK', name: 'ID_PAIS', type: 'NUMBER' },
  { key: '', name: 'NOMBRE', type: 'VARCHAR2(100)' },
];

/** A bit of every element, drawn with the theme. */
function Preview({ theme }: { theme: Theme }) {
  const er = paintStyle(tablePaint(theme, { headerColor: theme.header }, true));
  const style = {
    ...canvasVars({ fontFamily: theme.fontFamily ?? 'Segoe UI', fontSize: Math.min(theme.fontSize ?? 13, 15), edgeColor: theme.edge, background: theme.background }, theme),
    '--box-radius': theme.rounded ? '12px' : '4px',
  } as CSSProperties;
  const fill = theme.fill ?? '#e0f2fe';
  const stroke = theme.stroke ?? '#0369a1';
  return (
    <div className={`theme-preview${theme.shadow ? ' look-shadow' : ''}`} style={style} aria-label="Vista previa del tema">
      <DataTableView
        theme={theme}
        data={{ ...SAMPLE, title: 'Tabla de datos', headerColor: theme.header, headerTextColor: theme.headerText, fontFamily: theme.tableFont ?? SAMPLE.fontFamily }}
      />
      <div className="theme-preview-row">
        <div className={`er-table ${er.className}`} style={{ ...er.vars, '--header-color': theme.header, '--header-text': theme.headerText } as CSSProperties}>
          <div className="er-table-header">
            <span className="er-table-name">CLIENTE</span>
          </div>
          {ER_SAMPLE.map((c) => (
            <div key={c.name} className={`er-col${c.key ? ` is-${c.key.toLowerCase()}` : ''}`}>
              <span className="er-key">{c.key && <span className={`er-key-${c.key.toLowerCase()}`}>{c.key}</span>}</span>
              <span className="er-col-name">{c.name}</span>
              <span className="er-col-type">{c.type}</span>
            </div>
          ))}
        </div>
        <svg width="170" height="130" viewBox="0 0 170 130" style={{ fontFamily: 'var(--er-font)', fontSize: 12 }}>
          <path d="M 0 30 H 30 M 90 58 V 78" fill="none" stroke={theme.edge} strokeWidth="1.8" />
          <text x="98" y="73" fill={theme.onCanvas}>
            etiqueta
          </text>
          <g transform="translate(30 4)">
            <ShapeGraphic shape="process" w={120} h={54} fill={fill} stroke={stroke} rounded={theme.rounded} />
            <text x="60" y="31" textAnchor="middle" fill={theme.shapeText}>
              Proceso
            </text>
          </g>
          <g transform="translate(40 78)">
            <ShapeGraphic shape="decision" w={100} h={50} fill={fill} stroke={stroke} />
            <text x="50" y="29" textAnchor="middle" fill={theme.shapeText}>
              ¿Sí?
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}

/** Creates or changes one of the user's own themes. */
export default function ThemeDialog({ theme: initial, isNew, onSave, onDelete, onClose }: Props) {
  const [theme, setTheme] = useState(initial);
  const [error, setError] = useState('');
  const set = (patch: Partial<Theme>) => setTheme((t) => ({ ...t, ...patch }));

  const close = useCallback(() => {
    if (theme !== initial && !confirm('¿Cerrar sin guardar los cambios del tema?')) return;
    onClose();
  }, [theme, initial, onClose]);
  useEscape(close);

  const save = (apply: boolean) => {
    const label = theme.label.trim();
    if (!label) {
      setError('Escribe un nombre para el tema.');
      return;
    }
    const problem = onSave({ ...theme, label }, apply);
    if (problem) setError(problem);
  };

  const color = (label: string, key: ColorKey, value = theme[key] ?? '#ffffff') => (
    <label>
      {label}
      <input type="color" value={value} onChange={(e) => set({ [key]: e.target.value })} />
    </label>
  );
  const paint = tablePaint(theme, { headerColor: theme.header });
  const faint = [
    ['el encabezado', theme.headerText, theme.header],
    ['las filas', theme.bodyText, theme.body],
    ['las filas alternadas', theme.bodyText, theme.bodyAlt],
    ['las etiquetas sobre el fondo', theme.onCanvas, theme.background],
    ...(theme.fill ? [['las figuras', theme.shapeText, theme.fill]] : []),
  ].filter(([, text, back]) => contrast(text, back) < 2.5);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal theme-dialog" role="dialog" aria-label={isNew ? 'Tema nuevo' : 'Editar tema'}>
        <header className="modal-header">
          <h3>{isNew ? 'Tema nuevo' : 'Editar tema'}</h3>
          <button onClick={close} title="Cerrar (Esc)">
            ✕
          </button>
        </header>
        <div className="theme-editor">
          <div className="theme-form">
            <label>
              Nombre
              <input type="text" maxLength={40} autoFocus={isNew} value={theme.label} onFocus={(e) => isNew && e.target.select()} onChange={(e) => set({ label: e.target.value })} />
            </label>

            <h4>Tablas</h4>
            <div className="color-grid">
              {color('Encabezado', 'header')}
              {color('Letra enc.', 'headerText')}
              {color('Filas', 'body')}
              {color('Alternadas', 'bodyAlt')}
              {color('Letra', 'bodyText')}
              {color('Borde', 'border')}
              {color('Líneas', 'line', paint.line)}
              {color('Campo FK', 'fk')}
            </div>
            <TableLookFields paint={paint} radius={theme.rounded ? 12 : 4} onChange={(patch) => set({ table: compact({ ...theme.table, ...patch }) })} />
            <label>
              Fuente de las tablas de datos
              <input list="theme-font-list" value={theme.tableFont ?? ''} placeholder="Consolas" onChange={(e) => set({ tableFont: e.target.value || undefined })} />
            </label>

            <h4>Diagrama</h4>
            <div className="color-grid">
              {color('Fondo', 'background')}
              {color('Conexiones', 'edge')}
              {color('Etiquetas', 'onCanvas')}
            </div>
            <label className="check">
              <input type="checkbox" checked={!!theme.fill} onChange={(e) => set(e.target.checked ? { fill: '#e0f2fe', stroke: '#0369a1' } : { fill: undefined, stroke: undefined })} />
              Un mismo color para todas las figuras
            </label>
            {theme.fill && (
              <div className="color-grid">
                {color('Relleno', 'fill')}
                {color('Contorno', 'stroke')}
                {color('Letra', 'shapeText')}
              </div>
            )}
            <label>
              Fuente del diagrama
              <input list="theme-font-list" value={theme.fontFamily ?? ''} placeholder="Segoe UI" onChange={(e) => set({ fontFamily: e.target.value || undefined })} />
            </label>
            <datalist id="theme-font-list">
              {FONT_SUGGESTIONS.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            <label>
              Tamaño de fuente: {theme.fontSize ?? 13}px
              <input type="range" min={9} max={24} value={theme.fontSize ?? 13} onChange={(e) => set({ fontSize: Number(e.target.value) })} />
            </label>
            <div className="look-checks">
              {(
                [
                  ['rounded', 'Redondeado'],
                  ['sketch', 'Bosquejo'],
                  ['shadow', 'Sombra'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="check">
                  <input type="checkbox" checked={!!theme[key]} onChange={(e) => set({ [key]: e.target.checked })} />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <div className="theme-side">
            <Preview theme={theme} />
            {theme.sketch && <p className="hint">El trazo de bosquejo se ve al aplicar el tema.</p>}
            {faint.length > 0 && <p className="warning-box">La letra casi no se distingue en {faint.map(([where]) => where).join(', ')}.</p>}
          </div>
        </div>
        {error && <p className="warning-box">{error}</p>}
        <footer className="modal-footer">
          {!isNew && (
            <button className="danger" onClick={() => confirm(`¿Eliminar el tema «${initial.label}»? Los diagramas que ya lo usan no cambian.`) && onDelete()}>
              Eliminar tema
            </button>
          )}
          <span className="grow" />
          <button onClick={close}>Cancelar</button>
          <button onClick={() => save(false)}>Solo guardar</button>
          <button className="primary" onClick={() => save(true)}>
            Guardar y aplicar
          </button>
        </footer>
      </div>
    </div>
  );
}
