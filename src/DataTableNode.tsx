import { memo, useContext, useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { DEFAULT_CELL_WIDTH, flagOf } from './dataTable';
import { LookContext, SketchFrame, seedOf } from './sketch';
import { useRowOffsets } from './useRowOffsets';
import { paintStyle, tablePaint } from './tableLook';
import type { DataTableData, DataTableNode, Theme } from './types';

type ViewProps = { data: DataTableData; theme: Theme; selected?: boolean; frame?: Ref<HTMLDivElement>; overlay?: ReactNode; children?: ReactNode };

/** The table itself, without anything from the canvas. */
export function DataTableView({ data, theme, selected, frame, overlay, children }: ViewProps) {
  const { vars, className } = paintStyle(tablePaint(theme, data), data.look);
  const style = {
    ...vars,
    '--header-color': data.headerColor,
    '--header-text': data.headerTextColor,
    '--cell-width': `${data.cellWidth ?? DEFAULT_CELL_WIDTH}px`,
    fontFamily: data.fontFamily ? `"${data.fontFamily}", ${/consolas|courier|mono/i.test(data.fontFamily) ? '"Courier New", monospace' : 'var(--er-font)'}` : undefined,
  } as CSSProperties;

  return (
    <div className={`data-table ${className}${data.zebra ? ' zebra' : ''}${selected ? ' selected' : ''}`} style={style}>
      {data.title && <div className="data-table-title">{data.title}</div>}
      <div ref={frame} className="data-table-frame">
        <table>
          <thead>
            <tr>
              {data.columns.map((name, c) => (
                <th key={c}>
                  <div>{name || '\u00a0'}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, r) => {
              const flag = data.flagColumn === undefined ? '' : flagOf(row[data.flagColumn]);
              return (
                <tr key={r} className={flag === 'off' ? 'off' : undefined}>
                  {row.map((text, c) => (
                    <td key={c} className={flag === 'on' && c === data.flagColumn ? 'on' : undefined}>
                      <div>{text || '\u00a0'}</div>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        {overlay}
      </div>
      {children}
    </div>
  );
}

/** Table of plain text cells, as used in documents. */
function DataTableNodeView({ id, data, selected, width, height }: NodeProps<DataTableNode>) {
  const { sketch, rounded, theme } = useContext(LookContext);
  const frame = useRef<HTMLDivElement>(null);
  const box = useRowOffsets(frame, sketch, [width, height, data, theme]);
  const paint = tablePaint(theme, data);
  return (
    <DataTableView
      data={data}
      theme={theme}
      selected={selected}
      frame={frame}
      overlay={sketch && <SketchFrame {...box} outer={paint.outer} radius={paint.radius ?? (rounded ? 12 : 4)} seed={seedOf(id)} />}
    >
      {(['t', 'r', 'b', 'l'] as const).map((side) => (
        <Handle
          key={side}
          id={side}
          type="source"
          position={{ t: Position.Top, r: Position.Right, b: Position.Bottom, l: Position.Left }[side]}
        />
      ))}
    </DataTableView>
  );
}

export default memo(DataTableNodeView);
