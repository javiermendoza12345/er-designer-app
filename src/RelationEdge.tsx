import { createContext, memo, useContext } from 'react';
import { BaseEdge, Position, useInternalNode, type EdgeProps } from '@xyflow/react';
import { lineVars } from './format';
import { LookContext, roughPath, seedOf } from './sketch';
import { relationPath, type Lane } from './lanes';
import type { Point } from './routes';
import { columnIdFromHandle, parentSide } from './ddl';
import type { Cardinality, RelationEdge, RelationNotation, TableNode } from './types';

/** How the diagram draws relations; edge types are static, so it comes through context. */
export type RelationLook = { notation: RelationNotation; showCardinality: boolean };
export const RelationNotationContext = createContext<RelationLook>({ notation: 'crow', showCardinality: true });

/** Where the vertical segment goes for relations that share their way with others (see lanes.ts). */
export const RelationLanesContext = createContext<Map<string, Lane>>(new Map());
/** The texts that do not go in the middle of their line. */
export const RelationTextsContext = createContext<Map<string, Point>>(new Map());

/** Multiplicity written next to a table in arrow notation (same wording as the panel). */
const MULTIPLICITY: Record<Cardinality, string> = { one: '1', 'zero-one': '0..1', many: '1..N', 'zero-many': '0..N' };

/** Small multiplicity text beside an edge end, just outside the table and above (or beside) the line. */
function Multiplicity({ x, y, position, card }: { x: number; y: number; position: Position; card: Cardinality }) {
  const horizontal = position === Position.Left || position === Position.Right;
  const d = position === Position.Left || position === Position.Top ? -1 : 1;
  const tx = horizontal ? x + d * 15 : x + 7;
  const ty = horizontal ? y - 7 : y + d * 17;
  const anchor = horizontal ? (d < 0 ? 'end' : 'start') : 'start';
  return (
    <text className="er-multiplicity" x={tx} y={ty} textAnchor={anchor} dominantBaseline="central">
      {MULTIPLICITY[card]}
    </text>
  );
}

/**
 * Crow's foot symbol drawn at an edge endpoint. Plain SVG inside the edge
 * (no <marker> defs) so it is included when the diagram is exported as an image.
 */
function CardinalityMark({ x, y, position, card }: { x: number; y: number; position: Position; card: Cardinality }) {
  // Direction pointing away from the table.
  const d = position === Position.Left ? -1 : position === Position.Right ? 1 : 0;
  const dy = position === Position.Top ? -1 : position === Position.Bottom ? 1 : 0;
  // Point at distance `o` along the edge, shifted `s` across it.
  const p = (o: number, s = 0) => `${x + d * o + dy * s} ${y + dy * o + d * s}`;

  const many = card === 'many' || card === 'zero-many';
  const zero = card === 'zero-one' || card === 'zero-many';

  return (
    <g className="er-mark">
      {many ? (
        <path d={`M ${p(14)} L ${p(0, -7)} M ${p(14)} L ${p(0, 7)}`} />
      ) : (
        <path d={`M ${p(10, -7)} L ${p(10, 7)}`} />
      )}
      {zero ? (
        <circle className="er-mark-zero" cx={x + d * 22} cy={y + dy * 22} r={4} />
      ) : (
        <path d={`M ${p(18, -7)} L ${p(18, 7)}`} />
      )}
    </g>
  );
}

/** Filled arrow head touching the table at (x, y), pointing into it. */
function ArrowHead({ x, y, position }: { x: number; y: number; position: Position }) {
  const d = position === Position.Left ? -1 : position === Position.Right ? 1 : 0;
  const dy = position === Position.Top ? -1 : position === Position.Bottom ? 1 : 0;
  const p = (o: number, s = 0) => `${x + d * o + dy * s},${y + dy * o + d * s}`;
  return <polygon className="er-arrow" points={`${p(0)} ${p(11, -5)} ${p(11, 5)}`} />;
}

/** Which end is the referenced (parent) table, from the column flags and the cardinality. */
function useParentEnd(props: EdgeProps<RelationEdge>): 'source' | 'target' {
  const source = useInternalNode<TableNode>(props.source);
  const target = useInternalNode<TableNode>(props.target);
  const sourceCol = source?.data.columns?.find((c) => c.id === columnIdFromHandle(props.sourceHandleId));
  const targetCol = target?.data.columns?.find((c) => c.id === columnIdFromHandle(props.targetHandleId));
  const sourceCard = props.data?.sourceCard ?? 'one';
  const targetCard = props.data?.targetCard ?? 'many';
  const side = sourceCol && targetCol ? parentSide(sourceCol, targetCol, sourceCard, targetCard) : null;
  return side ?? 'source';
}

/** React Flow ends lines at the outer side of the connection point, 3 px away from the table: bring them to its border. */
const onBorder = (x: number, position: Position) => (position === Position.Left ? x + 3.5 : position === Position.Right ? x - 3.5 : x);

function RelationEdgeView(props: EdgeProps<RelationEdge>) {
  const { id, sourceY, targetY, sourcePosition, targetPosition, data } = props;
  const sourceX = onBorder(props.sourceX, sourcePosition);
  const targetX = onBorder(props.targetX, targetPosition);
  const { notation, showCardinality } = useContext(RelationNotationContext);
  const parent = useParentEnd(props);
  const lane = useContext(RelationLanesContext).get(id);
  const { sketch, rounded } = useContext(LookContext);
  const textAt = useContext(RelationTextsContext).get(id);
  const [path, middleX, middleY] = relationPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition }, lane, notation, rounded);
  const [labelX, labelY] = textAt ?? [middleX, middleY];

  return (
    <g style={lineVars(data)} className={data?.color ? 'own-color' : undefined}>
      <BaseEdge id={id} path={sketch ? roughPath(path, seedOf(id)) : path} className="er-edge-path" />
      {notation === 'crow' ? (
        <>
          <CardinalityMark x={sourceX} y={sourceY} position={sourcePosition} card={data?.sourceCard ?? 'one'} />
          <CardinalityMark x={targetX} y={targetY} position={targetPosition} card={data?.targetCard ?? 'many'} />
        </>
      ) : (
        <>
          {parent === 'source' ? (
            <ArrowHead x={sourceX} y={sourceY} position={sourcePosition} />
          ) : (
            <ArrowHead x={targetX} y={targetY} position={targetPosition} />
          )}
          {showCardinality && (
            <>
              <Multiplicity x={sourceX} y={sourceY} position={sourcePosition} card={data?.sourceCard ?? 'one'} />
              <Multiplicity x={targetX} y={targetY} position={targetPosition} card={data?.targetCard ?? 'many'} />
            </>
          )}
        </>
      )}
      {data?.label ? (
        <text className="er-edge-label" x={labelX} y={labelY} textAnchor="middle" dominantBaseline="central">
          {data.label}
        </text>
      ) : null}
    </g>
  );
}

export default memo(RelationEdgeView);
