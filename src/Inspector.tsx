import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FONT_SIZES, MAX_STROKE, canRotate, isLocked } from './format';
import { FONT_SUGGESTIONS, type AppNode, type Format, type ShapeData, type StrokeStyle } from './types';

export type InspectorTab = 'style' | 'text' | 'arrange';
export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type Stack = 'front' | 'back' | 'forward' | 'backward';

/** What the right panel needs to change the selected elements. Every change applies to all of them. */
export type FormatTools = {
  tab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
  selected: AppNode[];
  sizeOf: (node: AppNode) => { width: number; height: number };
  /** Size of the diagram's letters. */
  fontSize: number;
  /** The whole diagram already has a shadow. */
  shadowed: boolean;
  onFormat: (patch: Format) => void;
  /** Colors and font, on the selected elements that have them. */
  onStyle: (patch: Record<string, unknown>) => void;
  onGeometry: (patch: { x?: number; y?: number; width?: number; height?: number }) => void;
  onStack: (to: Stack) => void;
  onAlign: (how: Align) => void;
  onDistribute: (axis: 'x' | 'y') => void;
  onSnap: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onCopyStyle: () => void;
  onPasteStyle?: () => void;
  onResetStyle: () => void;
  onCopySize: () => void;
  onPasteSize?: () => void;
  onDelete: () => void;
};

const TABS: [InspectorTab, string][] = [
  ['style', 'Estilo'],
  ['text', 'Texto'],
  ['arrange', 'Organizar'],
];

/** The right panel: a title and its three tabs. */
export function Inspector({ title, tab, onTab, style, text, arrange }: { title: string; tab: InspectorTab; onTab: (t: InspectorTab) => void; style: ReactNode; text: ReactNode; arrange: ReactNode }) {
  const tabs = useRef<HTMLDivElement>(null);
  // Each tab starts at its top.
  useEffect(() => {
    if (tabs.current?.parentElement) tabs.current.parentElement.scrollTop = 0;
  }, [tab]);
  return (
    <>
      <div ref={tabs} className="inspector-tabs" role="tablist" aria-label="Propiedades">
        {TABS.map(([key, label]) => (
          <button key={key} role="tab" id={`tab-${key}`} aria-controls="inspector-page" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => onTab(key)}>
            {label}
          </button>
        ))}
      </div>
      <section id="inspector-page" role="tabpanel" aria-labelledby={`tab-${tab}`} data-tab={tab}>
        <h3>{title}</h3>
        {tab === 'style' ? style : tab === 'text' ? text : arrange}
      </section>
    </>
  );
}

/** A number that is applied with Enter, when leaving the field or with its arrows; not while it is half written. */
export function NumberField({ label, value, unit, min, max, step = 1, disabled, onChange }: { label: string; value: number; unit?: string; min: number; max: number; step?: number; disabled?: boolean; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const apply = (text: string) => {
    const v = Number(text);
    if (text.trim() !== '' && Number.isFinite(v) && v !== Math.round(value)) onChange(Math.min(max, Math.max(min, v)));
  };
  return (
    <label>
      {label}
      <span className="number-field">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          value={draft ?? Math.round(value)}
          onChange={(e) => {
            // The arrows change the value at once; typing has an input type.
            if ((e.nativeEvent as InputEvent).inputType) setDraft(e.target.value);
            else {
              setDraft(null);
              apply(e.target.value);
            }
          }}
          onBlur={() => {
            if (draft !== null) apply(draft);
            setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft !== null) {
              apply(draft);
              setDraft(null);
            } else if (e.key === 'Escape') setDraft(null);
          }}
        />
        {unit && <span aria-hidden="true">{unit}</span>}
      </span>
    </label>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  return (
    <label>
      {label}
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** [fill, border, header, header text] */
const SWATCHES: [string, string, string, string][] = [
  ['#ffffff', '#111827', '#ffffff', '#111827'],
  ['#f1f5f9', '#64748b', '#475569', '#ffffff'],
  ['#dbeafe', '#2563eb', '#1e40af', '#ffffff'],
  ['#cffafe', '#0891b2', '#0e7490', '#ffffff'],
  ['#dcfce7', '#16a34a', '#166534', '#ffffff'],
  ['#fef9c3', '#ca8a04', '#a16207', '#ffffff'],
  ['#ffedd5', '#ea580c', '#c2410c', '#ffffff'],
  ['#fee2e2', '#dc2626', '#b91c1c', '#ffffff'],
  ['#fce7f3', '#db2777', '#be185d', '#ffffff'],
  ['#ede9fe', '#7c3aed', '#6d28d9', '#ffffff'],
];

/** Ready-made colors. */
export function Swatches({ header, onPick }: { header?: boolean; onPick: (patch: Record<string, unknown>) => void }) {
  return (
    <div className="swatches" role="group" aria-label="Colores listos">
      {SWATCHES.map(([fill, stroke, head, headText]) => (
        <button
          key={stroke}
          title="Usar estos colores"
          aria-label={`Colores ${header ? head : `${fill} y ${stroke}`}`}
          style={header ? { background: head, borderColor: stroke } : { background: fill, borderColor: stroke }}
          onClick={() => onPick(header ? { headerColor: head, headerTextColor: headText } : { fill, stroke, textColor: '#1f2937' })}
        />
      ))}
    </div>
  );
}

/** End of the Style tab, the same for all elements. */
export function CommonStyle({ tools, format }: { tools: FormatTools; format?: Format }) {
  return (
    <>
      <label>
        Opacidad: {format?.opacity ?? 100} %
        <input type="range" min={10} max={100} step={5} value={format?.opacity ?? 100} onChange={(e) => tools.onFormat({ opacity: Number(e.target.value) })} />
      </label>
      <label className="check" title={tools.shadowed ? 'La sombra está activada para todo el diagrama, en el panel izquierdo' : undefined}>
        <input type="checkbox" disabled={tools.shadowed} checked={tools.shadowed || !!format?.shadow} onChange={(e) => tools.onFormat({ shadow: e.target.checked })} />
        Sombra
      </label>
      <hr />
      <div className="button-grid">
        <button onClick={tools.onCopyStyle} title="Copia los colores, la letra y las líneas, para usarlos en otro elemento">
          Copiar estilo
        </button>
        <button onClick={tools.onPasteStyle} disabled={!tools.onPasteStyle}>
          Pegar estilo
        </button>
        <button className="wide" onClick={tools.onResetStyle} title="Vuelve al aspecto del tema del diagrama">
          Borrar formato
        </button>
      </div>
    </>
  );
}

/** Fill and border of a shape. */
export function ShapeStyle({ tools, data, fill, dash = true }: { tools: FormatTools; data: Pick<ShapeData, 'fill' | 'stroke' | 'format'>; fill: boolean; dash?: boolean }) {
  const f = data.format;
  return (
    <>
      {fill && (
        <>
          <h4>Relleno</h4>
          <label className="check">
            <input type="checkbox" checked={!f?.noFill} onChange={(e) => tools.onFormat({ noFill: !e.target.checked })} />
            Con relleno
            <input type="color" aria-label="Color de relleno" disabled={f?.noFill} value={data.fill} onChange={(e) => tools.onStyle({ fill: e.target.value })} />
          </label>
          <label className="check">
            <input type="checkbox" disabled={f?.noFill} checked={!!f?.gradient} onChange={(e) => tools.onFormat({ gradient: e.target.checked ? (data.fill.toLowerCase() === '#ffffff' ? data.stroke : '#ffffff') : undefined })} />
            Gradiente
            {f?.gradient && <input type="color" aria-label="Segundo color del gradiente" disabled={f.noFill} value={f.gradient} onChange={(e) => tools.onFormat({ gradient: e.target.value })} />}
          </label>
        </>
      )}
      <h4>Línea</h4>
      <label className="check">
        <input type="checkbox" checked={!f?.noStroke} onChange={(e) => tools.onFormat({ noStroke: !e.target.checked })} />
        Con borde
        <input type="color" aria-label="Color del borde" disabled={f?.noStroke} value={data.stroke} onChange={(e) => tools.onStyle({ stroke: e.target.value })} />
      </label>
      {dash && (
        <div className="row">
          <label>
            Tipo
            <select disabled={f?.noStroke} value={f?.strokeStyle ?? 'solid'} onChange={(e) => tools.onFormat({ strokeStyle: e.target.value as StrokeStyle })}>
              <option value="solid">Continua</option>
              <option value="dashed">Guiones</option>
              <option value="dotted">Puntos</option>
            </select>
          </label>
          <NumberField label="Grosor" unit="px" min={1} max={MAX_STROKE} disabled={f?.noStroke} value={f?.strokeWidth ?? 1} onChange={(strokeWidth) => tools.onFormat({ strokeWidth })} />
        </div>
      )}
    </>
  );
}

const LINES: Record<'left' | 'center' | 'right', [number, number][]> = {
  left: [[2, 14], [2, 9], [2, 12]],
  center: [[2, 14], [4, 12], [3, 13]],
  right: [[2, 14], [7, 14], [4, 14]],
};

function AlignIcon({ how }: { how: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' }) {
  const d =
    how === 'top' ? 'M2 2.5H14M8 14V6M5 8.5L8 5.5L11 8.5'
    : how === 'bottom' ? 'M2 13.5H14M8 2V10M5 7.5L8 10.5L11 7.5'
    : how === 'middle' ? 'M2 8H14M8 1V5M6 3.5L8 5.5L10 3.5M8 15V11M6 12.5L8 10.5L10 12.5'
    : LINES[how].map(([a, b], i) => `M${a} ${4 + i * 4}H${b}`).join('');
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Font, size and bold/italic/underline; with `align`, also where the text goes inside the shape. */
export function TextFormat({ tools, data, align }: { tools: FormatTools; data: { fontFamily: string; fontSize?: number; format?: Format }; align?: { h: 'left' | 'center' | 'right'; v?: 'top' | 'middle' | 'bottom' } }) {
  const f = data.format;
  const toggle = (key: 'bold' | 'italic' | 'underline', letter: string, title: string, style: CSSProperties) => (
    <button title={title} aria-label={title} aria-pressed={!!f?.[key]} className={f?.[key] ? 'active' : ''} style={style} onClick={() => tools.onFormat({ [key]: !f?.[key] })}>
      {letter}
    </button>
  );
  const H = { left: 'Texto a la izquierda', center: 'Texto centrado', right: 'Texto a la derecha' } as const;
  const V = { top: 'Texto arriba', middle: 'Texto en medio', bottom: 'Texto abajo' } as const;
  return (
    <>
      <h4>Fuente</h4>
      <label>
        Letra
        <input list="element-font-list" placeholder="(la del diagrama)" value={data.fontFamily} onChange={(e) => tools.onStyle({ fontFamily: e.target.value })} />
      </label>
      <datalist id="element-font-list">
        {FONT_SUGGESTIONS.map((font) => (
          <option key={font} value={font} />
        ))}
      </datalist>
      <div className="row text-format">
        <div className="icon-group">
          {toggle('bold', 'N', 'Todo en negrita', { fontWeight: 700 })}
          {toggle('italic', 'K', 'Todo en cursiva', { fontStyle: 'italic' })}
          {toggle('underline', 'S', 'Todo subrayado', { textDecoration: 'underline' })}
        </div>
        <NumberField label="Tamaño" unit="px" min={FONT_SIZES[0]} max={FONT_SIZES[1]} value={data.fontSize || tools.fontSize} onChange={(fontSize) => tools.onStyle({ fontSize })} />
      </div>
      {data.fontSize ? (
        <button onClick={() => tools.onStyle({ fontSize: undefined })}>Usar el tamaño del diagrama</button>
      ) : null}
      {align && (
        <>
          <div className="row">
            <div className="icon-group">
              {(Object.keys(H) as (keyof typeof H)[]).map((how) => (
                <button key={how} title={H[how]} aria-label={H[how]} aria-pressed={(f?.align ?? align.h) === how} className={(f?.align ?? align.h) === how ? 'active' : ''} onClick={() => tools.onFormat({ align: how })}>
                  <AlignIcon how={how} />
                </button>
              ))}
            </div>
            {align.v && (
              <div className="icon-group">
                {(Object.keys(V) as (keyof typeof V)[]).map((how) => (
                  <button key={how} title={V[how]} aria-label={V[how]} aria-pressed={(f?.valign ?? align.v) === how} className={(f?.valign ?? align.v) === how ? 'active' : ''} onClick={() => tools.onFormat({ valign: how })}>
                    <AlignIcon how={how} />
                  </button>
                ))}
              </div>
            )}
          </div>
          {align.v && <NumberField label="Espacio alrededor del texto" unit="px" min={0} max={60} value={f?.padding ?? 0} onChange={(padding) => tools.onFormat({ padding })} />}
        </>
      )}
    </>
  );
}

/** Place, size, order, rotation and groups: the same tab for every element. */
export function ArrangeTab({ node, tools, deleteText, children }: { node: AppNode; tools: FormatTools; deleteText: string; children?: ReactNode }) {
  const { selected } = tools;
  const several = selected.length > 1;
  const f = node.data.format;
  const size = tools.sizeOf(node);
  const locked = selected.some(isLocked);
  const grouped = selected.some((n) => n.data.format?.group);
  const resizes = node.type === 'shape' || node.type === 'lifeline';
  const turns = selected.every(canRotate);
  // Their size comes only from their content.
  const fixed = node.type === 'dataTable' || node.type === 'gantt';

  return (
    <>
      {locked && <p className="hint">🔒 Bloqueado: no se mueve, no cambia de tamaño y no se borra hasta que lo desbloquees.</p>}
      <h4>Orden</h4>
      <div className="button-grid">
        <button onClick={() => tools.onStack('front')}>Traer al frente</button>
        <button onClick={() => tools.onStack('back')}>Enviar al fondo</button>
        <button onClick={() => tools.onStack('forward')}>Hacia adelante</button>
        <button onClick={() => tools.onStack('backward')}>Hacia atrás</button>
      </div>
      {!fixed && (
        <>
          <h4>Tamaño</h4>
          <div className="row">
            <NumberField label={resizes ? 'Ancho' : 'Ancho mínimo'} unit="px" min={20} max={3000} disabled={locked} value={size.width} onChange={(width) => tools.onGeometry({ width })} />
            {resizes && <NumberField label="Alto" unit="px" min={node.type === 'shape' && node.data.shape === 'bar' ? 4 : 20} max={5000} disabled={locked} value={size.height} onChange={(height) => tools.onGeometry({ height })} />}
          </div>
          {resizes ? (
            <label className="check">
              <input type="checkbox" checked={!!f?.keepRatio} onChange={(e) => tools.onFormat({ keepRatio: e.target.checked })} />
              Conservar proporciones
            </label>
          ) : (
            <p className="hint">El alto sale del contenido, y el ancho nunca es menor que su texto.</p>
          )}
          <div className="button-grid">
            <button onClick={tools.onCopySize}>Copiar tamaño</button>
            <button onClick={tools.onPasteSize} disabled={!tools.onPasteSize || locked}>
              Pegar tamaño
            </button>
          </div>
        </>
      )}
      {children}
      {!several && (
        <>
          <h4>Posición</h4>
          <div className="row">
            <NumberField label="Izquierda" unit="px" min={-100000} max={100000} disabled={locked} value={node.position.x} onChange={(x) => tools.onGeometry({ x })} />
            <NumberField label="Arriba" unit="px" min={-100000} max={100000} disabled={locked} value={node.position.y} onChange={(y) => tools.onGeometry({ y })} />
          </div>
        </>
      )}
      {turns && (
        <>
          <h4>Rotación</h4>
          <div className="row">
            <NumberField label="Ángulo" unit="°" min={-360} max={360} step={15} disabled={locked} value={f?.rotation ?? 0} onChange={(rotation) => tools.onFormat({ rotation })} />
            <button className="row-button" disabled={locked} onClick={() => tools.onFormat({ rotation: (f?.rotation ?? 0) + 90 })}>
              Rotar 90°
            </button>
          </div>
          <div className="button-grid">
            <button aria-pressed={!!f?.flipH} className={f?.flipH ? 'active' : ''} onClick={() => tools.onFormat({ flipH: !f?.flipH })}>
              Voltear horizontal
            </button>
            <button aria-pressed={!!f?.flipV} className={f?.flipV ? 'active' : ''} onClick={() => tools.onFormat({ flipV: !f?.flipV })}>
              Voltear vertical
            </button>
          </div>
        </>
      )}
      <h4>Alinear</h4>
      <button onClick={tools.onSnap} disabled={locked}>
        Ajustar a la cuadrícula
      </button>
      {several && (
        <div className="button-grid">
          <button onClick={() => tools.onAlign('left')}>A la izquierda</button>
          <button onClick={() => tools.onAlign('top')}>Arriba</button>
          <button onClick={() => tools.onAlign('center')}>Centro horizontal</button>
          <button onClick={() => tools.onAlign('middle')}>Centro vertical</button>
          <button onClick={() => tools.onAlign('right')}>A la derecha</button>
          <button onClick={() => tools.onAlign('bottom')}>Abajo</button>
          <button disabled={selected.length < 3} onClick={() => tools.onDistribute('x')}>Distribuir a lo ancho</button>
          <button disabled={selected.length < 3} onClick={() => tools.onDistribute('y')}>Distribuir a lo alto</button>
        </div>
      )}
      <hr />
      <div className="button-grid">
        <button onClick={tools.onGroup} disabled={!several} title={several ? undefined : 'Selecciona varios elementos con Shift + arrastrar'}>
          Agrupar
        </button>
        <button onClick={tools.onUngroup} disabled={!grouped}>
          Desagrupar
        </button>
        <button className="wide" onClick={() => tools.onFormat({ locked: !locked })}>
          {locked ? 'Desbloquear' : 'Bloquear'}
        </button>
      </div>
      <hr />
      <button className="danger" onClick={tools.onDelete} disabled={selected.every(isLocked)}>
        {several ? `Eliminar ${selected.length} elementos` : deleteText}
      </button>
    </>
  );
}

/** Color and thickness of a line. */
export function LineStyle({ data, color, width, onChange }: { data: { color?: string; width?: number }; color: string; width: number; onChange: (patch: { color?: string; width?: number }) => void }) {
  return (
    <>
      <div className="row">
        <ColorField label="Color" value={data.color ?? color} onChange={(value) => onChange({ color: value })} />
        <NumberField label="Grosor" unit="px" min={1} max={MAX_STROKE} value={data.width ?? width} onChange={(value) => onChange({ width: value })} />
      </div>
      {(data.color || data.width) && <button onClick={() => onChange({ color: undefined, width: undefined })}>Usar el color y el grosor del diagrama</button>}
    </>
  );
}
