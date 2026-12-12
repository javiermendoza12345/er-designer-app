import { GRID_LINES, LINE_KINDS, MAX_LINE, MAX_RADIUS, PADDINGS, compact, tablePaint, type TablePaint } from './tableLook';
import { THEMES, themeTable } from './themes';
import type { CellPadding, DataTableData, GridLines, LineKind, TableData, TableLook, Theme } from './types';

/** What the panels need to change how tables look. */
export type LookTools = {
  theme: Theme;
  /** The user's own themes. */
  themes: Theme[];
  /** Roundness that tables without their own get from the diagram. */
  radius: number;
  onApplyAll: (data: TableData | DataTableData) => void;
  onNewTheme: (data: TableData | DataTableData) => void;
};

const ER_LINES: GridLines[] = ['rows', 'header', 'none'];

/** Borders and spacing: for one table, or for all the tables of a theme. */
export function TableLookFields({ paint, radius, er, onChange }: { paint: TablePaint; radius: number; er?: boolean; onChange: (patch: TableLook) => void }) {
  // The rows of an ER table have no cells to separate.
  const lines = !er ? paint.lines : paint.lines === 'all' ? 'rows' : paint.lines === 'columns' ? 'none' : paint.lines;
  return (
    <>
      <div className="row">
        <label>
          Líneas interiores
          <select value={lines} onChange={(e) => onChange({ lines: e.target.value as GridLines })}>
            {(er ? ER_LINES : (Object.keys(GRID_LINES) as GridLines[])).map((key) => (
              <option key={key} value={key}>
                {GRID_LINES[key]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tipo de línea
          <select value={paint.borderLine} onChange={(e) => onChange({ borderLine: e.target.value as LineKind })}>
            {Object.entries(LINE_KINDS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={paint.outer} onChange={(e) => onChange({ outer: e.target.checked })} />
        Borde exterior
      </label>
      <div className="row">
        <label>
          Grosor del borde: {paint.borderWidth}px
          <input type="range" min={1} max={MAX_LINE} disabled={!paint.outer} value={paint.borderWidth} onChange={(e) => onChange({ borderWidth: Number(e.target.value) })} />
        </label>
        <label>
          Grosor de líneas: {paint.lineWidth}px
          <input type="range" min={1} max={MAX_LINE} disabled={lines === 'none'} value={paint.lineWidth} onChange={(e) => onChange({ lineWidth: Number(e.target.value) })} />
        </label>
      </div>
      <label>
        Esquinas redondeadas: {paint.radius ?? radius}px
        <input type="range" min={0} max={MAX_RADIUS} value={paint.radius ?? radius} onChange={(e) => onChange({ radius: Number(e.target.value) })} />
      </label>
      <div className="row">
        <label>
          Espacio
          <select value={paint.padding} onChange={(e) => onChange({ padding: e.target.value as CellPadding })}>
            {Object.entries(PADDINGS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Encabezado
          <select value={paint.headerAlign} onChange={(e) => onChange({ headerAlign: e.target.value as 'left' | 'center' })}>
            <option value="left">A la izquierda</option>
            <option value="center">Centrado</option>
          </select>
        </label>
      </div>
    </>
  );
}

type Props = LookTools & {
  data: TableData | DataTableData;
  onChange: (patch: Partial<TableData & DataTableData>) => void;
};

/** Part of the properties panel with the borders, the colors and the themes of the selected table. */
export default function TableLookSection({ data, theme, themes, radius, onChange, onApplyAll, onNewTheme }: Props) {
  const er = !('rows' in data);
  const paint = tablePaint(theme, data, er);
  const set = (patch: TableLook) => onChange({ look: compact({ ...data.look, ...patch }) });
  const color = (label: string, key: 'borderColor' | 'lineColor' | 'bodyColor' | 'altColor' | 'textColor', value: string) => (
    <label>
      {label}
      <input type="color" value={value} onChange={(e) => set({ [key]: e.target.value })} />
    </label>
  );
  const options = (list: Theme[]) =>
    list.map((t) => (
      <option key={t.id} value={t.id}>
        {t.label}
      </option>
    ));

  return (
    <details className="look-section" open>
      <summary>Bordes y aspecto</summary>
      <label>
        Aplicar un tema solo a esta tabla
        <select
          value=""
          onChange={(e) => {
            const chosen = [...themes, ...THEMES].find((t) => t.id === e.target.value);
            if (chosen) onChange(themeTable(data, chosen, theme));
          }}
        >
          <option value="">Elegir tema…</option>
          {themes.length > 0 && <optgroup label="Mis temas">{options(themes)}</optgroup>}
          <optgroup label="Incluidos">{options(THEMES)}</optgroup>
        </select>
      </label>
      <TableLookFields paint={paint} radius={radius} er={er} onChange={set} />
      <div className="row">
        {color('Borde', 'borderColor', paint.border)}
        {color('Líneas', 'lineColor', paint.line)}
      </div>
      <div className="row">
        {color('Fondo', 'bodyColor', paint.body)}
        {color('Alternado', 'altColor', paint.alt)}
        {color('Letra', 'textColor', paint.text)}
      </div>
      <button onClick={() => onApplyAll(data)} title="Copia el encabezado, los bordes y los colores de esta tabla a las demás tablas del diagrama">
        Usar en todas las tablas
      </button>
      <button onClick={() => onNewTheme(data)} title="Crea un tema con el aspecto de esta tabla, para usarlo en otros diagramas">
        Guardar como tema…
      </button>
      {data.look && (
        <button onClick={() => onChange({ look: undefined })} title="Vuelve a los bordes y colores del tema del diagrama">
          Quitar lo personalizado
        </button>
      )}
    </details>
  );
}
