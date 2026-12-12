import { memo } from 'react';
import { CONTAINER_SHAPES } from './diagramKinds';
import { tableSize } from './layout';
import type { AppEdge, AppNode } from './types';

function colorOf(n: AppNode): string {
  if (n.type === 'shape') return n.data.stroke;
  if (n.type === 'lifeline') return n.data.stroke;
  return n.data.headerColor;
}

/** Small schematic drawing of a diagram: one box per element and straight lines between them. */
function MiniDiagram({ nodes, edges, fontSize, width, height }: { nodes: AppNode[]; edges: AppEdge[]; fontSize: number; width: number; height: number }) {
  if (!nodes.length) return <svg width={width} height={height} />;
  const boxes = nodes.map((n) => ({ n, ...n.position, ...tableSize(n, fontSize) }));
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const w = Math.max(...boxes.map((b) => b.x + b.width)) - left;
  const h = Math.max(...boxes.map((b) => b.y + b.height)) - top;
  const pad = Math.max(w, h) * 0.04 + 4;
  const byId = new Map(boxes.map((b) => [b.n.id, b]));
  return (
    <svg className="mini-diagram" width={width} height={height} viewBox={`${left - pad} ${top - pad} ${w + pad * 2} ${h + pad * 2}`} aria-hidden="true">
      {edges.map((e) => {
        const a = byId.get(e.source);
        const b = byId.get(e.target);
        if (!a || !b) return null;
        const y = e.type === 'message' ? e.data?.y : undefined;
        return (
          <line
            key={e.id}
            x1={a.x + a.width / 2}
            y1={y ?? a.y + a.height / 2}
            x2={b.x + b.width / 2}
            y2={y ?? b.y + b.height / 2}
            stroke="#94a3b8"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        );
      })}
      {boxes.map((b) => {
        const frame = b.n.type === 'shape' && CONTAINER_SHAPES.has(b.n.data.shape);
        const boxHeight = b.n.type === 'lifeline' ? 44 : b.height;
        return (
          <g key={b.n.id}>
            <rect x={b.x} y={b.y} width={b.width} height={boxHeight} rx={4} fill={frame ? 'none' : '#fff'} stroke={colorOf(b.n)} strokeWidth="1" vectorEffect="non-scaling-stroke" />
            {(b.n.type === 'table' || b.n.type === 'umlClass' || b.n.type === 'dataTable') && <rect x={b.x} y={b.y} width={b.width} height={Math.min(34, b.height)} rx={4} fill={colorOf(b.n)} />}
          </g>
        );
      })}
    </svg>
  );
}

export default memo(MiniDiagram);
