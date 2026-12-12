import { useRef, useState, type DragEvent } from 'react';
import { PALETTE, SHAPE_DEFAULTS, SHAPE_ALIASES } from './diagramKinds';
import { ShapeGraphic } from './ShapeNode';
import { THEMES, themeOf, type Theme } from './themes';
import { FONT_SUGGESTIONS, NOTATION_EDGE_COLOR, TABLE_HEADER_COLOR, type DiagramKind, type DiagramStyle, type RelationNotation, type ShapeKind } from './types';

export const DND_MIME = 'application/x-er-element';

type Props = {
  kind: DiagramKind;
  style: DiagramStyle;
  onStyleChange: (patch: Partial<DiagramStyle>) => void;
  /** Paints the whole diagram with a theme. */
  onTheme: (theme: Theme) => void;
  onAdd: (key: string) => void;
  /** The user's own themes, and what can be done with them. */
  myThemes: Theme[];
  /** The one in `myThemes` that only came with this diagram. */
  fileTheme?: string;
  onNewTheme: () => void;
  onEditTheme: (theme: Theme) => void;
  onExportThemes: () => void;
  onImportThemes: (file: File) => void;
  /** Sets one header color on every table (ER only). */
  onHeaderColorAll?: (color: string) => void;
};

/** Two linked boxes in the theme's colors. */
function ThemeSwatch({ theme: t }: { theme: Theme }) {
  const box = (x: number, y: number) => (
    <>
      <rect x={x} y={y} width="26" height="19" rx="2" fill={t.body} stroke={t.border} />
      <path d={`M ${x} ${y + 7} V ${y + 2} a 2 2 0 0 1 2 -2 H ${x + 24} a 2 2 0 0 1 2 2 V ${y + 7} Z`} fill={t.header} stroke={t.border} />
    </>
  );
  return (
    <svg width="76" height="44" viewBox="0 0 76 44" aria-hidden="true">
      <rect width="76" height="44" fill={t.background} />
      <path d="M 31 13 H 38 V 31 H 45" fill="none" stroke={t.edge} strokeWidth="1.5" />
      {box(5, 5)}
      {box(45, 20)}
    </svg>
  );
}

/** Small drawing of a palette element. */
function Preview({ itemKey }: { itemKey: string }) {
  if (itemKey === 'table') {
    return (
      <div className="palette-table">
        <div className="palette-table-header">Tabla</div>
        <div className="palette-table-row">PK id</div>
      </div>
    );
  }
  if (itemKey === 'dataTable') {
    return (
      <svg width="44" height="32" viewBox="0 0 44 32">
        <rect x="0.75" y="0.75" width="42.5" height="30.5" rx="2" fill="#fff" stroke="#94a3b8" />
        <rect x="0.75" y="0.75" width="42.5" height="8" fill={TABLE_HEADER_COLOR} />
        <rect x="1" y="16" width="42" height="7.5" fill="#e8edf3" />
        <path d="M 5 13 H 11 M 16 13 H 26 M 31 13 H 39 M 5 20 H 11 M 16 20 H 28 M 31 20 H 37 M 5 27 H 11 M 16 27 H 25 M 31 27 H 39" stroke="#64748b" />
      </svg>
    );
  }
  if (itemKey === 'class' || itemKey === 'interface' || itemKey === 'enumeration') {
    const color = itemKey === 'interface' ? '#0f766e' : itemKey === 'enumeration' ? '#7c3aed' : '#1e40af';
    return (
      <svg width="44" height="32" viewBox="0 0 44 32">
        <rect x="0.75" y="0.75" width="42.5" height="30.5" rx="2" fill="#fff" stroke="#64748b" strokeWidth="1.5" />
        <rect x="0.75" y="0.75" width="42.5" height="10" fill={color} />
        <path d="M 1 20 H 43" stroke="#64748b" />
      </svg>
    );
  }
  if (itemKey === 'participant' || itemKey === 'seq-actor') {
    return (
      <svg width="44" height="32" viewBox="0 0 44 32">
        {itemKey === 'participant' ? (
          <rect x="6" y="1" width="32" height="12" rx="2" fill="#e0f2fe" stroke="#0369a1" strokeWidth="1.5" />
        ) : (
          <g transform="translate(14 0)">
            <ShapeGraphic shape="actor" w={16} h={40} fill="#fff" stroke="#0369a1" />
          </g>
        )}
        <path d="M 22 14 V 32" stroke="#0369a1" strokeDasharray="3 2" />
      </svg>
    );
  }
  if (itemKey === 'actor' || itemKey === 'user') {
    return (
      <svg width="44" height="32" viewBox="-7 0 44 32">
        <ShapeGraphic shape="actor" w={30} h={58} fill="#fff" stroke="#1f2937" />
      </svg>
    );
  }
  if (itemKey === 'gantt') {
    return (
      <svg width="44" height="32" viewBox="0 0 44 32">
        <rect x="0.75" y="0.75" width="42.5" height="30.5" rx="2" fill="#fff" stroke="#94a3b8" />
        <rect x="0.75" y="0.75" width="42.5" height="7" fill="#1e3a5f" />
        <path d="M 12 8 V 31" stroke="#cbd5e1" />
        <path d="M 14 13 H 27 M 22 19.5 H 35 M 30 26 H 40" stroke="#2563eb" strokeWidth="4" />
      </svg>
    );
  }
  if (itemKey === 'lane') {
    return (
      <svg width="44" height="32" viewBox="0 0 44 32">
        <rect x="0.75" y="3.75" width="42.5" height="24.5" fill="#fff" stroke="#64748b" strokeWidth="1.5" />
        <rect x="0.75" y="3.75" width="8" height="24.5" fill="#e2e8f0" stroke="#64748b" strokeWidth="1.5" />
      </svg>
    );
  }
  const shape = SHAPE_ALIASES[itemKey]?.shape ?? (itemKey as ShapeKind);
  const d = SHAPE_DEFAULTS[shape];
  if (!d) return null;
  // Fit the default proportions into a 44 × 32 box.
  const scale = Math.min(44 / d.width, 32 / d.height, 1);
  const w = Math.max(d.width * scale, shape === 'bar' ? 40 : 8);
  const h = Math.max(d.height * scale, shape === 'bar' ? 5 : 8);
  return (
    <svg width="44" height="32" viewBox={`${(w - 44) / 2} ${(h - 32) / 2} 44 32`}>
      <ShapeGraphic shape={shape} w={w} h={h} fill={d.fill} stroke={d.stroke} dash={d.format?.strokeStyle === 'dashed' ? '4 2.5' : undefined} />
    </svg>
  );
}

export default function Sidebar({ kind, style, onStyleChange, onTheme, onAdd, onHeaderColorAll, myThemes, fileTheme, onNewTheme, onEditTheme, onExportThemes, onImportThemes }: Props) {
  const themeFile = useRef<HTMLInputElement>(null);
  const [headerColor, setHeaderColor] = useState(TABLE_HEADER_COLOR);
  const onDragStart = (event: DragEvent, key: string) => {
    event.dataTransfer.setData(DND_MIME, key);
    event.dataTransfer.effectAllowed = 'move';
  };

  return (
    <aside className="panel sidebar">
      <section>
        <h3>Elementos</h3>
        <p className="hint">Arrastra al lienzo (o haz clic).</p>
        <div className="palette-grid">
          {PALETTE[kind].map((item) => (
            <div
              key={item.key}
              className="palette-item"
              draggable
              title={item.label}
              onDragStart={(e) => onDragStart(e, item.key)}
              onClick={() => onAdd(item.key)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                e.stopPropagation();
                onAdd(item.key);
              }}
            >
              <Preview itemKey={item.key} />
              <span>{item.label}</span>
            </div>
          ))}
        </div>
        <p className="hint">
          {kind === 'er'
            ? 'Para relacionar tablas, arrastra desde el punto de una columna hasta la columna de otra tabla.'
            : kind === 'sequence'
              ? 'Para enviar un mensaje, arrastra desde el punto bajo un participante hasta otro participante.'
              : kind === 'mindmap'
                ? 'Con un tema seleccionado, Tab agrega un subtema y Enter otro tema a su lado.'
                : kind === 'gantt'
                  ? 'Doble clic sobre el plan para escribir sus tareas.'
                  : 'Para unir dos elementos, arrastra desde uno de sus puntos hasta el otro elemento.'}
        </p>
      </section>

      <section>
        <h3>Estilo del diagrama</h3>
        <div className="look-checks">
          {(
            [
              ['rounded', 'Redondeado'],
              ['sketch', 'Bosquejo'],
              ['shadow', 'Sombra'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="check">
              <input type="checkbox" checked={!!style[key]} onChange={(e) => onStyleChange({ [key]: e.target.checked })} />
              {label}
            </label>
          ))}
        </div>
        <h4>Mis temas</h4>
        {!myThemes.length && <p className="hint">Crea un tema con tus colores y bordes, y úsalo en cualquier diagrama.</p>}
        <div className="theme-grid">
          {myThemes.map((t) => (
            <div key={t.id} className="own-theme">
              <button
                className={`theme-card${themeOf(style).id === t.id ? ' active' : ''}`}
                aria-pressed={themeOf(style).id === t.id}
                title={`Aplicar el tema ${t.label} a todo el diagrama`}
                onClick={() => onTheme(t)}
              >
                <ThemeSwatch theme={t} />
                {t.label}
                {t.id === fileTheme && <small>(solo en este diagrama)</small>}
              </button>
              <button className="theme-edit" title={`Editar el tema ${t.label}`} aria-label={`Editar el tema ${t.label}`} onClick={() => onEditTheme(t)}>
                ✎
              </button>
            </div>
          ))}
          <button className="theme-card new" title="Crear un tema a partir del aspecto actual del diagrama" onClick={onNewTheme}>
            <span aria-hidden="true">+</span>
            Nuevo tema
          </button>
        </div>
        <div className="row small">
          <button onClick={() => themeFile.current?.click()} title="Agregar los temas de un archivo">
            Importar…
          </button>
          <button disabled={!myThemes.length} onClick={onExportThemes} title="Guardar tus temas en un archivo, para otro equipo o navegador">
            Exportar
          </button>
        </div>
        <input
          ref={themeFile}
          type="file"
          accept=".json,application/json"
          aria-label="Archivo de temas"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportThemes(file);
            e.target.value = '';
          }}
        />
        <h4>Temas incluidos</h4>
        <div className="theme-grid">
          {THEMES.map((t) => (
            <button
              key={t.id}
              className={`theme-card${themeOf(style).id === t.id ? ' active' : ''}`}
              aria-pressed={themeOf(style).id === t.id}
              title={`Aplicar el estilo ${t.label} a todo el diagrama`}
              onClick={() => onTheme(t)}
            >
              <ThemeSwatch theme={t} />
              {t.label}
            </button>
          ))}
        </div>
        <label>
          Fuente
          <input
            list="font-list"
            value={style.fontFamily}
            onChange={(e) => onStyleChange({ fontFamily: e.target.value })}
          />
        </label>
        <datalist id="font-list">
          {FONT_SUGGESTIONS.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        <label>
          Tamaño de fuente: {style.fontSize}px
          <input
            type="range"
            min={9}
            max={24}
            value={style.fontSize}
            onChange={(e) => onStyleChange({ fontSize: Number(e.target.value) })}
          />
        </label>
        <div className="row">
          <label>
            Líneas
            <input type="color" value={style.edgeColor} onChange={(e) => onStyleChange({ edgeColor: e.target.value })} />
          </label>
          <label>
            Fondo
            <input type="color" value={style.background} onChange={(e) => onStyleChange({ background: e.target.value })} />
          </label>
        </div>
        {kind === 'er' && (
          <>
            <label>
              Relaciones
              <select
                value={style.relationNotation ?? 'crow'}
                onChange={(e) => {
                  const notation = e.target.value as RelationNotation;
                  // Keep a customized line color; swap only the other notation's default.
                  const usual = Object.values(NOTATION_EDGE_COLOR).includes(style.edgeColor.toLowerCase());
                  onStyleChange(usual ? { relationNotation: notation, edgeColor: NOTATION_EDGE_COLOR[notation] } : { relationNotation: notation });
                }}
              >
                <option value="crow">Pata de gallo (cardinalidad)</option>
                <option value="arrow">Flecha hacia la tabla referenciada</option>
              </select>
            </label>
            {style.relationNotation === 'arrow' && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={style.showCardinality !== false}
                  onChange={(e) => onStyleChange({ showCardinality: e.target.checked })}
                />
                Mostrar cardinalidad (1, 0..1, 1..N, 0..N)
              </label>
            )}
            {onHeaderColorAll && (
              <div className="row header-all">
                <label>
                  Encabezados
                  <input type="color" value={headerColor} onChange={(e) => setHeaderColor(e.target.value)} />
                </label>
                <button onClick={() => onHeaderColorAll(headerColor)} title="Pone este color en el encabezado de todas las tablas">
                  Aplicar a todas
                </button>
              </div>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={style.showLegend !== false}
                onChange={(e) => onStyleChange({ showLegend: e.target.checked })}
              />
              Mostrar leyenda de colores
            </label>
          </>
        )}
        <label className="check">
          <input type="checkbox" checked={style.showGrid} onChange={(e) => onStyleChange({ showGrid: e.target.checked })} />
          Mostrar cuadrícula
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={style.snapToGrid}
            onChange={(e) => onStyleChange({ snapToGrid: e.target.checked })}
          />
          Ajustar a la cuadrícula
        </label>
      </section>
    </aside>
  );
}
