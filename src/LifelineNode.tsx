import { memo, useContext, type CSSProperties } from 'react';
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react';
import { ShapeGraphic } from './ShapeNode';
import { LookContext, roughPath, seedOf, sketchify } from './sketch';
import { LIFELINE_WIDTH, lifelineHeaderHeight } from './diagramKinds';
import type { LifelineNode } from './types';

/** Sequence participant: header box (or actor figure) with a dashed lifeline below it. */
function LifelineNodeView({ id, data, selected, width, height }: NodeProps<LifelineNode>) {
  const { sketch, rounded } = useContext(LookContext);
  const seed = seedOf(id);
  const w = width ?? LIFELINE_WIDTH;
  const h = height ?? 360;
  const header = lifelineHeaderHeight(data.actor);
  const textStyle: CSSProperties = {
    color: data.textColor,
    fontFamily: data.fontFamily ? `"${data.fontFamily}", var(--er-font)` : undefined,
  };

  const fill = data.format?.noFill ? 'none' : data.fill;
  const stroke = data.format?.noStroke ? 'none' : data.stroke;
  const head = data.actor ? (
    <g transform={`translate(${w / 2 - 30} 0)`}>{ShapeGraphic({ shape: 'actor', w: 60, h: header, fill, stroke })}</g>
  ) : (
    <rect x={0.75} y={0.75} width={w - 1.5} height={header - 1.5} rx={rounded ? 12 : 4} fill={fill} stroke={stroke} strokeWidth={1.5} />
  );

  return (
    <div className={`lifeline${selected ? ' selected' : ''}`}>
      <NodeResizer isVisible={selected && !data.format?.locked} keepAspectRatio={!!data.format?.keepRatio} minWidth={80} minHeight={header + 40} color="#2563eb" />
      <svg className="shape-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <path className="lifeline-line" d={sketch ? roughPath(`M ${w / 2} ${header} L ${w / 2} ${h}`, seed, 0.5) : `M ${w / 2} ${header} V ${h}`} stroke={stroke} />
        {sketch ? sketchify(head, seed + 1) : head}
      </svg>
      <div
        className="lifeline-name"
        style={{ ...textStyle, top: data.actor ? header - 24 : 0, height: data.actor ? 24 : header }}
      >
        {data.name || '(sin nombre)'}
      </div>
      <Handle id="h" type="source" position={Position.Bottom} style={{ top: header, bottom: 'auto' }} />
    </div>
  );
}

export default memo(LifelineNodeView);
