import { memo, useContext } from 'react';
import { BaseEdge, Position, type EdgeProps } from '@xyflow/react';
import { lineVars } from './format';
import { linkPath, pathPoints, pointAt } from './routes';
import { LookContext, roughPath, seedOf } from './sketch';
import type { LinkEdge, MarkerKind } from './types';

const DIRS: Record<Position, [number, number]> = {
  [Position.Left]: [-1, 0],
  [Position.Right]: [1, 0],
  [Position.Top]: [0, -1],
  [Position.Bottom]: [0, 1],
};

/**
 * Symbol at one end of a link, drawn as plain SVG (no <marker>) so it appears in exported images.
 * In local coordinates the tip is at (0,0) and the line leaves along +x.
 */
export function EndMarker({ x, y, angle, kind }: { x: number; y: number; angle: number; kind: MarkerKind }) {
  if (kind === 'none') return null;
  let shape;
  switch (kind) {
    case 'arrow':
      shape = <path className="link-mark-filled" d="M 0 0 L 12 -6 L 12 6 Z" />;
      break;
    case 'open-arrow':
      shape = <path className="link-mark-open" d="M 12 -7 L 0 0 L 12 7" />;
      break;
    case 'triangle':
      shape = <path className="link-mark-hollow" d="M 0 0 L 15 -9 L 15 9 Z" />;
      break;
    case 'diamond':
      shape = <path className="link-mark-hollow" d="M 0 0 L 11 -6.5 L 22 0 L 11 6.5 Z" />;
      break;
    case 'diamond-filled':
      shape = <path className="link-mark-filled" d="M 0 0 L 11 -6.5 L 22 0 L 11 6.5 Z" />;
      break;
  }
  return <g transform={`translate(${x} ${y}) rotate(${angle})`}>{shape}</g>;
}

function EndText({ x, y, dir, text }: { x: number; y: number; dir: [number, number]; text?: string }) {
  if (!text) return null;
  // Beside the line, a little away from the element.
  const px = x + dir[0] * 22 + (dir[1] !== 0 ? 12 : 0);
  const py = y + dir[1] * 22 + (dir[0] !== 0 ? -10 : 0);
  return (
    <text className="link-end-label" x={px} y={py} textAnchor={dir[1] !== 0 ? 'start' : 'middle'} dominantBaseline="central">
      {text}
    </text>
  );
}

function LinkEdgeView(props: EdgeProps<LinkEdge>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected } = props;
  const { sketch, rounded } = useContext(LookContext);
  const kind = data?.path ?? 'step';
  const [path, middleX, middleY] = linkPath(kind, { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }, rounded);
  const textAt = data?.textAt;
  const [labelX, labelY] = data?.label && typeof textAt === 'number' && textAt > 0 && textAt < 1 ? pointAt(pathPoints(path), textAt) : [middleX, middleY];

  // Direction in which the line leaves each end.
  let sourceDir: [number, number];
  let targetDir: [number, number];
  if (kind === 'straight') {
    const len = Math.hypot(targetX - sourceX, targetY - sourceY) || 1;
    sourceDir = [(targetX - sourceX) / len, (targetY - sourceY) / len];
    targetDir = [-sourceDir[0], -sourceDir[1]];
  } else {
    sourceDir = DIRS[sourcePosition];
    targetDir = DIRS[targetPosition];
  }
  const angle = (d: [number, number]) => (Math.atan2(d[1], d[0]) * 180) / Math.PI;

  return (
    <g style={lineVars(data)} className={data?.color ? 'own-color' : undefined}>
      <BaseEdge
        id={id}
        path={sketch ? roughPath(path, seedOf(id)) : path}
        className={`link-path${data?.dashed ? ' dashed' : ''}${selected ? ' selected' : ''}`}
      />
      <EndMarker x={sourceX} y={sourceY} angle={angle(sourceDir)} kind={data?.startMarker ?? 'none'} />
      <EndMarker x={targetX} y={targetY} angle={angle(targetDir)} kind={data?.endMarker ?? 'none'} />
      <EndText x={sourceX} y={sourceY} dir={sourceDir} text={data?.startLabel} />
      <EndText x={targetX} y={targetY} dir={targetDir} text={data?.endLabel} />
      {data?.label ? (
        <text className="er-edge-label" x={labelX} y={labelY} textAnchor="middle" dominantBaseline="central">
          {data.label}
        </text>
      ) : null}
    </g>
  );
}

export default memo(LinkEdgeView);
