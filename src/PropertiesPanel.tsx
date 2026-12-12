import { ArrangeTab, ColorField, CommonStyle, Inspector, LineStyle, Swatches, TextFormat, type FormatTools } from './Inspector';
import { DIALECTS, DIALECT_LABELS, NEW_TYPES, TYPE_SUGGESTIONS, type Dialect } from './dialects';
import TableLookSection, { type LookTools } from './TableLookSection';
import {
  CARDINALITY_LABELS,
  COLUMN_STATUS_LABELS,
  type ColumnStatus,
  newColumn,
  newId,
  type Cardinality,
  type CheckConstraint,
  type Column,
  type OnDeleteAction,
  type UniqueConstraint,
  type RelationData,
  type RelationEdge,
  type TableData,
  type TableNode,
} from './types';

type Props = {
  table?: TableNode;
  relation?: RelationEdge;
  tableNames: Record<string, string>;
  onTableChange: (id: string, patch: Partial<TableData>) => void;
  onColumnChange: (tableId: string, columnId: string, patch: Partial<Column>) => void;
  onColumnRemoved: (tableId: string, columnId: string) => void;
  onRelationChange: (id: string, patch: Partial<RelationData>) => void;
  onDelete: () => void;
  /** Shown in the relation panel when the cardinality contradicts the FK direction. */
  relationWarning?: string;
  lookTools: LookTools;
  tools: FormatTools;
  /** Color of the diagram's lines. */
  edgeColor: string;
  /** Database the column types are written for. */
  dialect: Dialect;
  /** Writes the whole diagram for another database. */
  onDialectChange: (dialect: Dialect) => void;
};

export default function PropertiesPanel(props: Props) {
  const { table, relation } = props;
  return (
    <aside className="panel properties">
      {table ? (
        <TableProperties {...props} table={table} />
      ) : relation ? (
        <RelationProperties {...props} relation={relation} />
      ) : (
        <section>
          <h3>Propiedades</h3>
          <p className="hint">Selecciona una tabla o una relación para editarla.</p>
          <label>
            Base de datos
            <select value={props.dialect} onChange={(e) => props.onDialectChange(e.target.value as Dialect)}>
              {DIALECTS.map((d) => (
                <option key={d} value={d}>
                  {DIALECT_LABELS[d]}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">Al cambiarla, los tipos y los valores por defecto de las tablas se convierten a los de esa base. Se puede deshacer.</p>
          <p className="hint">
            Atajos: <kbd>Supr</kbd> borra lo seleccionado, <kbd>Shift</kbd> + arrastrar selecciona varios,
            rueda del ratón para zoom.
          </p>
        </section>
      )}
    </aside>
  );
}

function TableProperties({ table, onTableChange, onColumnChange, onColumnRemoved, lookTools, tools, dialect }: Props & { table: TableNode }) {
  const { id, data } = table;
  const setData = (patch: Partial<TableData>) => onTableChange(id, patch);
  const setColumn = (colId: string, patch: Partial<Column>) => onColumnChange(id, colId, patch);
  const moveColumn = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= data.columns.length) return;
    const columns = [...data.columns];
    [columns[index], columns[target]] = [columns[target], columns[index]];
    setData({ columns });
  };
  const removeColumn = (colId: string) => {
    // Unique constraints forget the column too; one left without columns goes away.
    const uniques = data.uniques
      ?.map((u) => ({ ...u, columnIds: u.columnIds.filter((id) => id !== colId) }))
      .filter((u, i) => u.columnIds.length > 0 || !data.uniques![i].columnIds.length);
    setData({ columns: data.columns.filter((c) => c.id !== colId), ...(uniques ? { uniques } : {}) });
    onColumnRemoved(id, colId);
  };

  const several = tools.selected.length > 1;
  const style = (
    <>
      <Swatches header onPick={tools.onStyle} />
      <div className="row">
        <ColorField label="Encabezado" value={data.headerColor} onChange={(headerColor) => tools.onStyle({ headerColor })} />
        <ColorField label="Texto del encabezado" value={data.headerTextColor} onChange={(headerTextColor) => tools.onStyle({ headerTextColor })} />
      </div>
      {!several && <TableLookSection {...lookTools} data={data} onChange={setData} />}
      <CommonStyle tools={tools} format={data.format} />
    </>
  );
  const arrange = (
    <ArrangeTab node={table} tools={tools} deleteText="Eliminar tabla">
      <label className="check">
        <input type="checkbox" checked={!!data.collapsed} onChange={(e) => setData({ collapsed: e.target.checked })} />
        Encogida (solo se ve el nombre)
      </label>
    </ArrangeTab>
  );
  const content = (
    <>
      <label>
        Nombre
        <input value={data.name} onChange={(e) => setData({ name: e.target.value })} />
      </label>
      <label>
        Comentario
        <input
          value={data.comment ?? ''}
          placeholder="(opcional)"
          onChange={(e) => setData({ comment: e.target.value })}
        />
      </label>
      <label>
        Pie de tabla
        <input
          value={data.footer ?? ''}
          placeholder="(opcional, p. ej. + campos de auditoría)"
          onChange={(e) => setData({ footer: e.target.value })}
        />
      </label>
      <label className="check" title="Tabla que existe fuera de este diagrama: se dibuja punteada y no se genera en el SQL.">
        <input type="checkbox" checked={!!data.external} onChange={(e) => setData({ external: e.target.checked })} />
        Tabla externa (no se genera en el SQL)
      </label>
      <datalist id="type-list">
        {TYPE_SUGGESTIONS[dialect].map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      <h4>Columnas</h4>
      <div className="columns-editor">
        {data.columns.map((col, i) => (
          <div key={col.id} className={`column-editor status-${col.status ?? 'normal'}`}>
            <div className="row">
              <input
                className="grow"
                value={col.name}
                placeholder="nombre"
                onChange={(e) => setColumn(col.id, { name: e.target.value })}
              />
              <input
                className="grow"
                list="type-list"
                value={col.type}
                placeholder="tipo"
                onChange={(e) => setColumn(col.id, { type: e.target.value })}
              />
            </div>
            <div className="row small">
              <label className="check">
                <input
                  type="checkbox"
                  checked={col.pk}
                  onChange={(e) => setColumn(col.id, { pk: e.target.checked, nullable: e.target.checked ? false : col.nullable })}
                />
                PK
              </label>
              <label className="check">
                <input type="checkbox" checked={col.fk} onChange={(e) => setColumn(col.id, { fk: e.target.checked })} />
                FK
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={col.nullable}
                  disabled={col.pk}
                  onChange={(e) => setColumn(col.id, { nullable: e.target.checked })}
                />
                Nulo
              </label>
              <label className="check" title="Autonumérica: la base de datos pone el número (IDENTITY, AUTO_INCREMENT o SERIAL)">
                <input
                  type="checkbox"
                  checked={!!col.identity}
                  onChange={(e) => setColumn(col.id, e.target.checked ? { identity: true, nullable: false } : { identity: undefined })}
                />
                Auto
              </label>
              <span className="spacer" />
              <button title="Subir" onClick={() => moveColumn(i, -1)} disabled={i === 0}>
                ↑
              </button>
              <button title="Bajar" onClick={() => moveColumn(i, 1)} disabled={i === data.columns.length - 1}>
                ↓
              </button>
              <button title="Eliminar columna" className="danger" onClick={() => removeColumn(col.id)}>
                ✕
              </button>
            </div>
            <div className="row">
              <input
                className="column-comment default-input"
                value={col.defaultValue ?? ''}
                placeholder="DEFAULT"
                title="Valor por defecto, tal como se escribe en SQL: 0, 'A', CURRENT_TIMESTAMP…"
                onChange={(e) => setColumn(col.id, { defaultValue: e.target.value })}
              />
              <input
                className="column-comment grow"
                value={col.comment ?? ''}
                placeholder="comentario (opcional)"
                onChange={(e) => setColumn(col.id, { comment: e.target.value })}
              />
            </div>
            <div className="status-picker" role="radiogroup" aria-label="Estado de la columna">
              {(Object.keys(COLUMN_STATUS_LABELS) as ColumnStatus[]).map((status) => (
                <button
                  key={status}
                  role="radio"
                  aria-checked={(col.status ?? 'normal') === status}
                  className={`${status}${(col.status ?? 'normal') === status ? ' active' : ''}`}
                  onClick={() => setColumn(col.id, { status })}
                >
                  {COLUMN_STATUS_LABELS[status]}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button onClick={() => setData({ columns: [...data.columns, newColumn(undefined, NEW_TYPES[dialect].text)] })}>+ Agregar columna</button>

      <ConstraintsEditor data={data} setData={setData} />
    </>
  );
  return (
    <Inspector
      title={several ? `${tools.selected.length} elementos seleccionados` : 'Tabla'}
      tab={tools.tab}
      onTab={tools.onTab}
      style={style}
      text={
        <>
          {!several && content}
          <TextFormat tools={tools} data={data} />
        </>
      }
      arrange={arrange}
    />
  );
}

/** PK name, UNIQUE and CHECK constraints of a table. */
function ConstraintsEditor({ data, setData }: { data: TableData; setData: (patch: Partial<TableData>) => void }) {
  const uniques = data.uniques ?? [];
  const checks = data.checks ?? [];
  const setUnique = (id: string, patch: Partial<UniqueConstraint>) =>
    setData({ uniques: uniques.map((u) => (u.id === id ? { ...u, ...patch } : u)) });
  const setCheck = (id: string, patch: Partial<CheckConstraint>) =>
    setData({ checks: checks.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const toggleColumn = (unique: UniqueConstraint, columnId: string) =>
    setUnique(unique.id, {
      columnIds: unique.columnIds.includes(columnId)
        ? unique.columnIds.filter((id) => id !== columnId)
        : // Keep the table's column order.
          data.columns.map((c) => c.id).filter((id) => id === columnId || unique.columnIds.includes(id)),
    });

  return (
    <>
      <h4>Restricciones</h4>
      <label>
        Nombre de la PK
        <input
          value={data.pkName ?? ''}
          placeholder={`PK_${data.name || 'TABLA'} (automático)`}
          onChange={(e) => setData({ pkName: e.target.value })}
        />
      </label>

      <div className="constraint-list">
        <span className="constraint-title">UNIQUE</span>
        {uniques.map((unique) => (
          <div key={unique.id} className="constraint-editor">
            <div className="row">
              <input
                className="grow"
                value={unique.name}
                placeholder="nombre (automático)"
                onChange={(e) => setUnique(unique.id, { name: e.target.value })}
              />
              <button
                title="Eliminar UNIQUE"
                className="danger"
                onClick={() => setData({ uniques: uniques.filter((u) => u.id !== unique.id) })}
              >
                ✕
              </button>
            </div>
            <div className="chips">
              {data.columns.map((col) => (
                <button
                  key={col.id}
                  className={`chip${unique.columnIds.includes(col.id) ? ' active' : ''}`}
                  onClick={() => toggleColumn(unique, col.id)}
                >
                  {col.name || '(sin nombre)'}
                </button>
              ))}
            </div>
          </div>
        ))}
        <button onClick={() => setData({ uniques: [...uniques, { id: newId('uk'), name: '', columnIds: [] }] })}>
          + UNIQUE
        </button>
      </div>

      <div className="constraint-list">
        <span className="constraint-title">CHECK</span>
        {checks.map((check) => (
          <div key={check.id} className="constraint-editor">
            <div className="row">
              <input
                className="grow"
                value={check.name}
                placeholder="nombre (automático)"
                onChange={(e) => setCheck(check.id, { name: e.target.value })}
              />
              <button
                title="Eliminar CHECK"
                className="danger"
                onClick={() => setData({ checks: checks.filter((c) => c.id !== check.id) })}
              >
                ✕
              </button>
            </div>
            <input
              className="mono"
              value={check.expression}
              placeholder="condición, p. ej. ACTIVE_FLG IN (0,1)"
              onChange={(e) => setCheck(check.id, { expression: e.target.value })}
            />
          </div>
        ))}
        <button onClick={() => setData({ checks: [...checks, { id: newId('ck'), name: '', expression: '' }] })}>
          + CHECK
        </button>
      </div>
    </>
  );
}

function RelationProperties({ relation, tableNames, onRelationChange, onDelete, relationWarning, tools, edgeColor }: Props & { relation: RelationEdge }) {
  const data = relation.data ?? { sourceCard: 'one', targetCard: 'many', label: '' };
  const set = (patch: Partial<RelationData>) => onRelationChange(relation.id, patch);
  const options = Object.entries(CARDINALITY_LABELS) as [Cardinality, string][];

  return (
    <Inspector
      title="Relación"
      tab={tools.tab}
      onTab={tools.onTab}
      style={
        <>
          <p className="hint">
            {tableNames[relation.source] ?? '?'} → {tableNames[relation.target] ?? '?'}
          </p>
          <label>
            Lado {tableNames[relation.source] ?? 'origen'}
            <select value={data.sourceCard} onChange={(e) => set({ sourceCard: e.target.value as Cardinality })}>
              {options.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <label>
            Lado {tableNames[relation.target] ?? 'destino'}
            <select value={data.targetCard} onChange={(e) => set({ targetCard: e.target.value as Cardinality })}>
              {options.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          {relationWarning && <p className="warning-box">{relationWarning}</p>}
          <h4>Línea</h4>
          <LineStyle data={data} color={edgeColor} width={2} onChange={set} />
        </>
      }
      text={
        <>
          <p className="hint">
            {tableNames[relation.source] ?? '?'} → {tableNames[relation.target] ?? '?'}
          </p>
          <label>
            Etiqueta
            <input value={data.label} placeholder="(opcional)" onChange={(e) => set({ label: e.target.value })} />
          </label>
          <h4>Llave foránea</h4>
          {data.fkGroup && <p className="hint">Es parte de una FK compuesta: el nombre y ON DELETE se aplican a todas sus columnas.</p>}
          <label>
            Nombre de la constraint
            <input
              value={data.constraintName ?? ''}
              placeholder="FK_… (automático)"
              onChange={(e) => set({ constraintName: e.target.value })}
            />
          </label>
          <label>
            ON DELETE
            <select value={data.onDelete ?? ''} onChange={(e) => set({ onDelete: e.target.value as OnDeleteAction })}>
              <option value="">(ninguno)</option>
              <option value="CASCADE">CASCADE</option>
              <option value="SET NULL">SET NULL</option>
            </select>
          </label>
        </>
      }
      arrange={
        <>
          <p className="hint">
            {tableNames[relation.source] ?? '?'} → {tableNames[relation.target] ?? '?'}
          </p>
          <button onClick={() => set({ sourceCard: data.targetCard, targetCard: data.sourceCard })}>⇄ Invertir</button>
          {relationWarning && <p className="warning-box">{relationWarning}</p>}
          <p className="hint">La línea se acomoda sola al mover sus tablas.</p>
          <hr />
          <button className="danger" onClick={onDelete}>
            Eliminar relación
          </button>
        </>
      }
    />
  );
}
