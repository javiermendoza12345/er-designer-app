import { memo, useContext, useEffect, useRef, type CSSProperties } from 'react';
import { Handle, Position, useReactFlow, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { LookContext, SketchFrame, seedOf } from './sketch';
import { paintStyle, tablePaint } from './tableLook';
import { useRowOffsets } from './useRowOffsets';
import type { TableNode } from './types';

/** An ER table: header plus one row per column, with a connection handle on each side of every row. */
function TableNodeView({ id, data, selected, width, height }: NodeProps<TableNode>) {
  const { updateNodeData } = useReactFlow();
  const { sketch, rounded, theme } = useContext(LookContext);
  const root = useRef<HTMLDivElement>(null);
  const box = useRowOffsets(root, sketch, [width, height, data]);
  const collapsed = !!data.collapsed;
  const updateNodeInternals = useUpdateNodeInternals();
  const handleKey = data.columns.map((c) => c.id).join('|');

  // Handles are created per column, so React Flow must re-measure them when columns change
  // or when the table is collapsed (all its handles move to the header).
  useEffect(() => {
    updateNodeInternals(id);
  }, [id, handleKey, collapsed, updateNodeInternals]);

  const paint = tablePaint(theme, data, true);
  const { vars, className } = paintStyle(paint, data.look);
  const style = {
    ...vars,
    '--header-color': data.headerColor,
    '--header-text': data.headerTextColor,
    fontFamily: data.fontFamily ? `"${data.fontFamily}", var(--er-font)` : undefined,
  } as CSSProperties;

  return (
    <div
      ref={root}
      className={`er-table ${className}${selected ? ' selected' : ''}${data.external ? ' external' : ''}${collapsed ? ' collapsed' : ''}`}
      style={style}
    >
      <div className="er-table-header" title={data.comment || undefined}>
        <button
          className={`er-toggle nodrag${collapsed ? ' is-collapsed' : ''}`}
          title={collapsed ? `Expandir (${data.columns.length} columnas)` : 'Encoger'}
          aria-label={collapsed ? 'Expandir tabla' : 'Encoger tabla'}
          onClick={(e) => {
            e.stopPropagation();
            updateNodeData(id, { collapsed: !collapsed });
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {collapsed ? '+' : '−'}
        </button>
        <span className="er-table-name">{data.name || '(sin nombre)'}</span>
        {data.external && <span className="er-external-tag">externa</span>}
        {/* A collapsed table keeps its relations: every column's points sit on the header. */}
        {collapsed &&
          data.columns.map((col) => (
            <span key={col.id}>
              <Handle type="source" position={Position.Left} id={`${col.id}-l`} isConnectable={false} />
              <Handle type="source" position={Position.Right} id={`${col.id}-r`} isConnectable={false} />
            </span>
          ))}
      </div>
      {!collapsed && data.columns.length === 0 && <div className="er-col er-col-empty">sin columnas</div>}
      {!collapsed && data.columns.map((col) => {
        const unique = (data.uniques ?? []).some((u) => u.columnIds.includes(col.id));
        const keys = [col.pk && 'PK', col.fk && 'FK', unique && !col.pk && 'UK'].filter(Boolean) as string[];
        const tooltip = [col.defaultValue && `DEFAULT ${col.defaultValue}`, col.comment].filter(Boolean).join('\n');
        const classes = [
          'er-col',
          col.pk && 'is-pk',
          col.fk && 'is-fk',
          col.status && col.status !== 'normal' && `status-${col.status}`,
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <div key={col.id} className={classes} title={tooltip || undefined}>
            <Handle type="source" position={Position.Left} id={`${col.id}-l`} />
            <span className="er-key">
              {keys.map((k) => (
                <span key={k} className={`er-key-${k.toLowerCase()}`}>
                  {k}
                </span>
              ))}
            </span>
            <span className="er-col-name">{col.name}</span>
            <span className="er-col-type">
              {col.type}
              {!col.nullable && !col.pk ? <span className="er-nn"> NN</span> : null}
            </span>
            <Handle type="source" position={Position.Right} id={`${col.id}-r`} />
          </div>
        );
      })}
      {data.footer && !collapsed ? <div className="er-table-footer">{data.footer}</div> : null}
      {sketch && (
        <SketchFrame
          {...box}
          rows={box.rows.filter((_, i) => (i === 0 ? paint.headerLine : paint.lines === 'rows' || paint.lines === 'all'))}
          outer={paint.outer}
          radius={paint.radius ?? (rounded ? 12 : 4)}
          seed={seedOf(id)}
        />
      )}
    </div>
  );
}

export default memo(TableNodeView);
