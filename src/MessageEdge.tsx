import { memo, useContext } from 'react';
import { BaseEdge, useInternalNode, type EdgeProps } from '@xyflow/react';
import { EndMarker } from './LinkEdge';
import { lineVars } from './format';
import { LookContext, roughPath, seedOf } from './sketch';
import { LIFELINE_WIDTH } from './diagramKinds';
import type { MessageEdge } from './types';

const SELF_WIDTH = 44;
const SELF_HEIGHT = 26;

/**
 * Sequence message: a horizontal arrow between the lifelines of two participants,
 * at the height stored in the message (not at the connection points).
 */
function MessageEdgeView({ id, source, target, data, selected }: EdgeProps<MessageEdge>) {
  const from = useInternalNode(source);
  const to = useInternalNode(target);
  const { sketch } = useContext(LookContext);
  if (!from || !to || !data) return null;

  const centerX = (n: typeof from) =>
    n.internals.positionAbsolute.x + (n.measured.width ?? n.width ?? LIFELINE_WIDTH) / 2;
  const x1 = centerX(from);
  const x2 = centerX(to);
  const y = data.y;
  const dashed = data.kind === 'reply' || data.kind === 'create';
  const head = data.kind === 'sync' ? 'arrow' : 'open-arrow';
  const self = source === target;

  const path = self
    ? `M ${x1} ${y} L ${x1 + SELF_WIDTH} ${y} L ${x1 + SELF_WIDTH} ${y + SELF_HEIGHT} L ${x1} ${y + SELF_HEIGHT}`
    : `M ${x1} ${y} L ${x2} ${y}`;
  const labelX = self ? x1 + SELF_WIDTH + 6 : (x1 + x2) / 2;

  return (
    <g style={lineVars(data)} className={data?.color ? 'own-color' : undefined}>
      <BaseEdge id={id} path={sketch ? roughPath(path, seedOf(id), 0.6) : path} className={`link-path${dashed ? ' dashed' : ''}${selected ? ' selected' : ''}`} />
      <EndMarker
        x={x2}
        y={self ? y + SELF_HEIGHT : y}
        angle={self || x2 < x1 ? 0 : 180}
        kind={head}
      />
      {data.label && (
        <text
          className="er-edge-label message-label"
          x={labelX}
          y={self ? y + SELF_HEIGHT / 2 : y - 9}
          textAnchor={self ? 'start' : 'middle'}
          dominantBaseline={self ? 'central' : 'auto'}
        >
          {data.label}
        </text>
      )}
    </g>
  );
}

export default memo(MessageEdgeView);
