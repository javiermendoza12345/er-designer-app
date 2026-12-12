import { memo, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Handle, NodeResizer, Position, useReactFlow, useUpdateNodeInternals, useViewport, type NodeProps } from '@xyflow/react';
import { dashOf, labelStyle, rotatedSide } from './format';
import { LookContext, seedOf, sketchify } from './sketch';
import NoteEditor, { NoteText } from './NoteEditor';
import { C4_SHAPES, CONTAINER_SHAPES, LABEL_ABOVE, LABEL_OUTSIDE, LANE_HEAD, SERVER_DEPTH, SHAPE_DEFAULTS } from './diagramKinds';
import { laneOwners, stackLanes } from './swimlanes';
import { FrameTitlesContext } from './useTextPlaces';
import type { AppNode, ShapeData, ShapeKind, ShapeNode } from './types';

type GraphicProps = { shape: ShapeKind; w: number; h: number; fill: string; stroke: string; rounded?: boolean; strokeWidth?: number; dash?: string; head?: number };

/** Shapes that open for writing as soon as they are drawn. */
const editOnMount = new Set<string>();
export const openForWriting = (id: string) => {
  editOnMount.add(id);
};

/** SVG drawing of a shape at size w × h. Also used for the palette previews. */
export function ShapeGraphic({ shape, w, h, fill, stroke, rounded, strokeWidth: SW = 1.5, dash, head = 30 }: GraphicProps) {
  const p = { fill, stroke, strokeWidth: SW, strokeDasharray: dash, vectorEffect: 'non-scaling-stroke' as const };
  const i = SW / 2; // keep strokes inside the box
  switch (shape) {
    case 'decision':
      return <polygon {...p} points={`${w / 2},${i} ${w - i},${h / 2} ${w / 2},${h - i} ${i},${h / 2}`} />;
    case 'terminator':
      return <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={(h - SW) / 2} />;
    case 'data': {
      const s = Math.min(w * 0.15, h * 0.5);
      return <polygon {...p} points={`${s},${i} ${w - i},${i} ${w - s},${h - i} ${i},${h - i}`} />;
    }
    case 'document': {
      const wave = Math.min(h * 0.12, 12);
      return (
        <path
          {...p}
          d={`M ${i} ${i} H ${w - i} V ${h - wave} C ${w * 0.75} ${h - wave * 2.6}, ${w * 0.5} ${h + wave * 0.6}, ${w * 0.25} ${h - wave} S ${i} ${h - wave * 1.4}, ${i} ${h - wave * 1.2} Z`}
        />
      );
    }
    case 'subprocess': {
      const s = Math.min(12, w * 0.08);
      return (
        <>
          <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={rounded ? 10 : 0} />
          <path {...p} fill="none" d={`M ${s} ${i} V ${h - i} M ${w - s} ${i} V ${h - i}`} />
        </>
      );
    }
    case 'database': {
      const ry = Math.min(h * 0.14, 14);
      return (
        <>
          <path {...p} d={`M ${i} ${ry} V ${h - ry} A ${w / 2 - i} ${ry - i} 0 0 0 ${w - i} ${h - ry} V ${ry}`} />
          <ellipse {...p} cx={w / 2} cy={ry} rx={w / 2 - i} ry={ry - i} />
        </>
      );
    }
    case 'connector':
    case 'initial':
      return <ellipse {...p} cx={w / 2} cy={h / 2} rx={w / 2 - i} ry={h / 2 - i} />;
    case 'final':
      return (
        <>
          <ellipse {...p} fill="#ffffff" cx={w / 2} cy={h / 2} rx={w / 2 - i} ry={h / 2 - i} />
          <ellipse fill={fill} cx={w / 2} cy={h / 2} rx={w / 2 - 6} ry={h / 2 - 6} />
        </>
      );
    case 'note': {
      const f = Math.min(16, w * 0.2, h * 0.3);
      return (
        <>
          <path {...p} d={`M ${i} ${i} H ${w - f} L ${w - i} ${f} V ${h - i} H ${i} Z`} />
          <path {...p} d={`M ${w - f} ${i} V ${f} H ${w - i}`} />
        </>
      );
    }
    case 'actor': {
      const figH = h - 26;
      const cx = w / 2;
      const r = Math.min(figH * 0.14, w * 0.22);
      const neck = r * 2 + 2;
      const hip = figH * 0.62;
      const arms = neck + figH * 0.12;
      const half = Math.min(w * 0.38, figH * 0.25);
      return (
        <g {...p}>
          <circle cx={cx} cy={r + 1} r={r} />
          <path
            fill="none"
            d={`M ${cx} ${neck} V ${hip} M ${cx - half} ${arms} H ${cx + half} M ${cx} ${hip} L ${cx - half} ${figH} M ${cx} ${hip} L ${cx + half} ${figH}`}
          />
        </g>
      );
    }
    case 'usecase':
      return <ellipse {...p} cx={w / 2} cy={h / 2} rx={w / 2 - i} ry={h / 2 - i} />;
    case 'boundary':
      return (
        <>
          <rect {...p} fill="none" x={i} y={i} width={w - SW} height={h - SW} rx={4} />
          <path {...p} fill="none" d={`M ${i} 30 H ${w - i}`} strokeDasharray="2 3" />
        </>
      );
    case 'package': {
      const tabW = Math.min(w * 0.4, 90);
      return (
        <>
          <rect {...p} x={i} y={i} width={tabW} height={20} />
          <rect {...p} x={i} y={20} width={w - SW} height={h - 20 - i} />
        </>
      );
    }
    case 'action':
      return <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={Math.min(16, h / 2)} />;
    case 'state':
      return (
        <>
          <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={12} />
          <path {...p} d={`M ${i} 30 H ${w - i}`} />
        </>
      );
    case 'service': {
      // UML component: two small tabs on its left side.
      const tab = Math.min(16, w * 0.12);
      const th = Math.min(10, h * 0.16);
      return (
        <>
          <rect {...p} x={tab / 2} y={i} width={w - tab / 2 - i} height={h - SW} rx={rounded ? 10 : 0} />
          <rect {...p} x={i} y={h * 0.25 - th / 2} width={tab} height={th} />
          <rect {...p} x={i} y={h * 0.75 - th / 2} width={tab} height={th} />
        </>
      );
    }
    case 'webapp': {
      const bar = Math.min(16, h * 0.25);
      return (
        <>
          <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={rounded ? 10 : 0} />
          <path {...p} fill="none" d={`M ${i} ${bar} H ${w - i}`} />
        </>
      );
    }
    case 'queue': {
      // A cylinder lying on its side, as a pipe.
      const rx = Math.min(w * 0.1, 12);
      return (
        <>
          <path {...p} d={`M ${w - rx} ${i} H ${rx} A ${rx - i} ${h / 2 - i} 0 0 0 ${rx} ${h - i} H ${w - rx}`} />
          <ellipse {...p} cx={w - rx} cy={h / 2} rx={rx - i} ry={h / 2 - i} />
        </>
      );
    }
    case 'cache': {
      const ry = Math.min(h * 0.12, 10);
      const step = ry * 0.8;
      const arc = (y: number) => `M ${i} ${y} A ${w / 2 - i} ${ry - i} 0 0 0 ${w - i} ${y}`;
      return (
        <>
          <path {...p} d={`M ${i} ${ry} V ${h - ry} A ${w / 2 - i} ${ry - i} 0 0 0 ${w - i} ${h - ry} V ${ry}`} />
          <ellipse {...p} cx={w / 2} cy={ry} rx={w / 2 - i} ry={ry - i} />
          <path {...p} fill="none" d={`${arc(ry + step)} ${arc(ry + step * 2)}`} />
        </>
      );
    }
    case 'external':
      return (
        <>
          <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={rounded ? 10 : 0} />
          <rect {...p} fill="none" x={i + 4} y={i + 4} width={Math.max(0, w - SW - 8)} height={Math.max(0, h - SW - 8)} rx={rounded ? 7 : 0} />
        </>
      );
    case 'zone':
      return <rect {...p} fill="none" x={i} y={i} width={w - SW} height={h - SW} rx={8} />;
    case 'server': {
      const s = Math.min(SERVER_DEPTH, w / 3, h / 3);
      return (
        <>
          <path {...p} fill="none" d={`M ${i} ${i} H ${w - s} L ${w - i} ${s} V ${h - i} H ${s} L ${i} ${h - s} Z`} />
          <path {...p} fill="none" d={`M ${i} ${i} L ${s} ${s} H ${w - i} M ${s} ${s} V ${h - i}`} />
        </>
      );
    }
    case 'lane':
      return (
        <>
          <rect {...p} fill="none" x={i} y={i} width={w - SW} height={h - SW} />
          <rect {...p} x={i} y={i} width={Math.min(LANE_HEAD, w * 0.2)} height={h - SW} />
        </>
      );
    case 'composite':
      return (
        <>
          <rect {...p} fill="none" x={i} y={i} width={w - SW} height={h - SW} rx={12} />
          <path {...p} fill="none" d={`M ${i} ${Math.min(head, h * 0.3)} H ${w - i}`} />
        </>
      );
    case 'startEvent':
      return <ellipse {...p} cx={w / 2} cy={h / 2} rx={w / 2 - i} ry={h / 2 - i} />;
    case 'endEvent': {
      const thick = SW * 2.4;
      return <ellipse {...p} strokeWidth={thick} cx={w / 2} cy={h / 2} rx={(w - thick) / 2} ry={(h - thick) / 2} />;
    }
    case 'messageEvent':
    case 'timerEvent': {
      const [cx, cy] = [w / 2, h / 2];
      const r = Math.min(w, h) / 2;
      const thin = { ...p, strokeWidth: Math.min(SW, 1.5), strokeDasharray: undefined };
      return (
        <>
          <ellipse {...p} cx={cx} cy={cy} rx={cx - i} ry={cy - i} />
          <ellipse {...thin} fill="none" cx={cx} cy={cy} rx={Math.max(1, cx - 4)} ry={Math.max(1, cy - 4)} />
          {shape === 'messageEvent' ? (
            <path {...thin} fill="none" d={`M ${cx - r * 0.45} ${cy - r * 0.3} H ${cx + r * 0.45} V ${cy + r * 0.3} H ${cx - r * 0.45} Z L ${cx} ${cy + r * 0.06} L ${cx + r * 0.45} ${cy - r * 0.3}`} />
          ) : (
            <path {...thin} fill="none" d={`M ${cx} ${cy - r * 0.48} V ${cy} L ${cx + r * 0.32} ${cy + r * 0.18}`} />
          )}
        </>
      );
    }
    case 'gateway':
    case 'parallel': {
      const [cx, cy] = [w / 2, h / 2];
      const a = Math.min(w, h) * (shape === 'gateway' ? 0.15 : 0.23);
      const sign = shape === 'gateway' ? `M ${cx - a} ${cy - a} L ${cx + a} ${cy + a} M ${cx + a} ${cy - a} L ${cx - a} ${cy + a}` : `M ${cx} ${cy - a} V ${cy + a} M ${cx - a} ${cy} H ${cx + a}`;
      return (
        <>
          <polygon {...p} points={`${cx},${i} ${w - i},${cy} ${cx},${h - i} ${i},${cy}`} />
          <path {...p} fill="none" strokeWidth={SW * 1.8} strokeDasharray={undefined} d={sign} />
        </>
      );
    }
    case 'c4person': {
      const r = Math.min(h * 0.19, w * 0.22);
      return (
        <>
          <rect {...p} x={i} y={r * 1.65} width={w - SW} height={Math.max(1, h - r * 1.65 - i)} rx={Math.min(22, h * 0.16)} />
          <ellipse {...p} cx={w / 2} cy={r + i} rx={r} ry={r} />
        </>
      );
    }
    case 'c4store': {
      const ry = Math.min(h * 0.12, 14);
      return (
        <>
          <path {...p} d={`M ${i} ${ry} V ${h - ry} A ${w / 2 - i} ${ry - i} 0 0 0 ${w - i} ${h - ry} V ${ry}`} />
          <ellipse {...p} cx={w / 2} cy={ry} rx={w / 2 - i} ry={ry - i} />
        </>
      );
    }
    case 'c4system':
    case 'c4external':
    case 'c4container':
    case 'c4component':
      return <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={rounded ? 12 : 5} />;
    case 'mindroot':
      return <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={(h - SW) / 2} />;
    case 'topic':
      return <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={Math.min(12, h / 2)} />;
    case 'bar':
      return <rect fill={fill} x={0} y={0} width={w} height={h} rx={2} />;
    case 'process':
    default:
      return <rect {...p} x={i} y={i} width={w - SW} height={h - SW} rx={rounded ? 10 : 0} />;
  }
}

/** Padding that keeps the label inside the drawable area of each shape. */
function labelBox(shape: ShapeKind, w: number, h: number): CSSProperties {
  switch (shape) {
    case 'decision':
      return { inset: `${h * 0.18}px ${w * 0.2}px` };
    case 'data':
      return { inset: `4px ${Math.min(w * 0.15, h * 0.5)}px` };
    case 'terminator':
      return { inset: `2px ${h * 0.35}px` };
    case 'database':
      return { inset: `${Math.min(h * 0.28, 28)}px 6px 4px` };
    case 'document':
      return { inset: `4px 8px ${Math.min(h * 0.2, 18)}px` };
    case 'subprocess':
      return { inset: `4px ${Math.min(12, w * 0.08) + 4}px` };
    case 'usecase':
      return { inset: `${h * 0.12}px ${w * 0.14}px` };
    case 'actor':
      return { inset: 'auto -40px 0', height: 24, alignItems: 'flex-end' };
    case 'note':
      return { inset: '6px 18px 6px 8px', justifyContent: 'flex-start', alignItems: 'flex-start', textAlign: 'left' };
    case 'boundary':
      return { inset: '0 8px auto', height: 30, justifyContent: 'center', fontWeight: 700 };
    case 'package':
      return { inset: '24px 8px 6px', alignItems: 'flex-start', fontWeight: 700 };
    case 'state':
      return { inset: '0', display: 'block' };
    case 'service':
      return { inset: `4px 8px 4px ${Math.min(16, w * 0.12) + 4}px` };
    case 'webapp':
      return { inset: `${Math.min(16, h * 0.25) + 2}px 8px 4px` };
    case 'queue':
      return { inset: `4px ${Math.min(w * 0.1, 12) * 2 + 2}px 4px 8px` };
    case 'cache':
      return { inset: `${Math.min(h * 0.12, 10) * 3.4}px 6px 4px` };
    case 'external':
      return { inset: '8px 12px' };
    case 'zone':
      return { inset: '0 8px auto', height: 30, justifyContent: 'flex-start', textAlign: 'left', fontWeight: 700 };
    case 'server':
      return { inset: `${SERVER_DEPTH}px 8px auto ${SERVER_DEPTH + 8}px`, height: 28, justifyContent: 'flex-start', textAlign: 'left', fontWeight: 700 };
    case 'lane':
      return { inset: '0 auto 0 0', width: LANE_HEAD, padding: '4px 0', writingMode: 'vertical-rl', transform: 'rotate(180deg)', fontWeight: 700 };
    case 'composite':
      return { inset: '0 8px auto', height: 30, justifyContent: 'center', fontWeight: 700 };
    case 'c4person':
      return { inset: `${Math.min(h * 0.19, w * 0.22) * 2 + 4}px 10px 6px` };
    case 'c4store':
      return { inset: `${Math.min(h * 0.12, 14) * 2}px 10px 6px` };
    case 'mindroot':
      return { inset: `4px ${Math.min(h * 0.35, 24)}px`, fontSize: '1.15em', fontWeight: 700 };
    default:
      return { inset: '4px 8px' };
  }
}

/** The note's editor on the canvas. Its toolbar keeps its size whatever the zoom is. */
function CanvasNoteEditor({ id, data, onClose }: { id: string; data: ShapeData; onClose: () => void }) {
  const { zoom } = useViewport();
  const { updateNodeData } = useReactFlow();
  const before = useRef({ label: data.label, rich: data.rich });
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(data.fontSize || 13);
  useLayoutEffect(() => setSize(parseFloat(getComputedStyle(root.current!).fontSize)), [data.fontSize]);
  return (
    <div ref={root} className="note-on-canvas" style={{ fontSize: data.fontSize ? `${data.fontSize}px` : undefined }}>
      <NoteEditor
        data={data}
        size={size}
        onChange={(patch) => updateNodeData(id, patch)}
        onDone={(keep) => {
          if (!keep) updateNodeData(id, before.current);
          onClose();
        }}
        barStyle={{ transform: `scale(${1 / zoom})`, transformOrigin: 'left bottom' }}
      />
    </div>
  );
}

function ShapeNodeView({ id, data, selected, width, height }: NodeProps<ShapeNode>) {
  const defaults = SHAPE_DEFAULTS[data.shape] ?? SHAPE_DEFAULTS.process;
  const w = width ?? defaults.width;
  const h = height ?? defaults.height;
  const { updateNode, updateNodeData, getNodes, setNodes } = useReactFlow<AppNode>();
  const { sketch, rounded, fontSize } = useContext(LookContext);
  const { format } = data;
  const gradientId = `fill-${seedOf(id)}-${id.replace(/\W/g, '')}`;
  // A line goes through the title of this frame: it moves to one side, in more than one row if it needs them.
  const place = useContext(FrameTitlesContext).get(id);
  const titleHeight = place && Math.max(30, Math.ceil(place.lines * (data.fontSize || fontSize) * 1.1) + 4);
  const graphic = ShapeGraphic({
    head: titleHeight,
    shape: data.shape,
    w,
    h,
    fill: format?.noFill ? 'none' : format?.gradient ? `url(#${gradientId})` : data.fill,
    stroke: format?.noStroke ? 'none' : data.stroke,
    rounded,
    strokeWidth: format?.strokeWidth,
    dash: dashOf(format),
  });
  const rotation = format?.rotation ?? 0;
  const turn = rotation ? `rotate(${rotation}deg)` : undefined;
  const flip = format?.flipH || format?.flipV ? `scale(${format.flipH ? -1 : 1}, ${format.flipV ? -1 : 1})` : '';
  // The connection points move with the figure.
  const updateNodeInternals = useUpdateNodeInternals();
  useEffect(() => updateNodeInternals(id), [id, rotation, updateNodeInternals]);
  const [editing, setEditing] = useState(() => editOnMount.delete(id));
  const [draft, setDraft] = useState(data.label);
  const editor = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (editing) {
      // The canvas must not scroll to show it.
      editor.current?.focus({ preventScroll: true });
      editor.current?.select();
    }
  }, [editing]);

  const startEdit = () => {
    setDraft(data.label);
    setEditing(true);
  };
  const commit = () => {
    setEditing(false);
    if (draft !== data.label) updateNodeData(id, { label: draft });
  };

  const mind = data.shape === 'topic' || data.shape === 'mindroot';
  // What was in each lane before changing the size of one.
  const owners = useRef(new Map<string, string>());
  const resizeLane =
    data.shape === 'lane'
      ? {
          onResizeStart: () => {
            owners.current = laneOwners(getNodes(), 13);
          },
          onResizeEnd: () => setNodes((nodes) => stackLanes(nodes, owners.current, 13, id)),
        }
      : {};

  // A note grows when what was just written does not fit. Not when it is opened or resized: that size is the user's.
  const labelRef = useRef<HTMLDivElement>(null);
  const text = JSON.stringify([data.label, data.rich]);
  const written = useRef(text);
  useLayoutEffect(() => {
    if (editing || written.current === text) return;
    written.current = text;
    const label = labelRef.current;
    if ((data.shape !== 'note' && !mind) || !label) return;
    const missing = label.scrollHeight - label.clientHeight;
    if (missing > 0) updateNode(id, { height: h + missing + 2 });
  }, [editing, text, data.shape, mind, h, id, updateNode]);

  const container = CONTAINER_SHAPES.has(data.shape);
  const outside = LABEL_OUTSIDE.has(data.shape);
  const isNote = data.shape === 'note';
  const textStyle: CSSProperties = {
    color: data.textColor,
    fontFamily: data.fontFamily ? `"${data.fontFamily}", var(--er-font)` : undefined,
    fontSize: data.fontSize ? `${data.fontSize}px` : undefined,
  };

  const [stateName, ...stateBody] = data.label.split('\n');
  const type = /^\s*\[.*\]\s*$/.test(stateBody[0] ?? '') ? stateBody[0] : undefined;

  return (
    <div className={`shape-node shape-${data.shape}${container ? ' shape-frame' : ''}${selected ? ' selected' : ''}`} onDoubleClick={startEdit}>
      <NodeResizer
        isVisible={selected && !format?.locked}
        keepAspectRatio={!!format?.keepRatio}
        minWidth={data.shape === 'bar' ? 20 : 24}
        minHeight={data.shape === 'bar' ? 4 : 20}
        color="#2563eb"
        {...resizeLane}
      />
      <svg className="shape-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={turn || flip ? { transform: `${turn ?? ''} ${flip}` } : undefined}>
        {format?.gradient && !format.noFill && (
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={data.fill} />
              <stop offset="1" stopColor={format.gradient} />
            </linearGradient>
          </defs>
        )}
        {sketch ? sketchify(graphic, seedOf(id)) : graphic}
      </svg>

      {!editing && data.label && (
        <div className="shape-turn" style={outside ? undefined : { transform: turn }}>
        <div
          ref={labelRef}
          className={`shape-label${outside ? ' outside' : ''}${LABEL_ABOVE.has(data.shape) ? ' above' : ''}`}
          style={{ ...(outside ? {} : labelBox(data.shape, w, h)), ...textStyle, ...labelStyle(format), ...(place && { left: place.left, right: place.right, height: titleHeight, lineHeight: 1.1 }) }}
        >
          {data.shape === 'state' ? (
            <>
              <div className="state-name">{stateName}</div>
              {stateBody.length > 0 && <div className="state-body">{stateBody.join('\n')}</div>}
            </>
          ) : C4_SHAPES.has(data.shape) ? (
            <div className="c4-text">
              <div className="c4-name">{stateName}</div>
              {type && <div className="c4-type">{type.trim()}</div>}
              {stateBody.length > (type ? 1 : 0) && <div className="c4-description">{stateBody.slice(type ? 1 : 0).join('\n')}</div>}
            </div>
          ) : isNote ? (
            <NoteText data={data} />
          ) : (
            data.label
          )}
        </div>
        </div>
      )}
      {editing && isNote && <CanvasNoteEditor id={id} data={data} onClose={() => setEditing(false)} />}
      {editing && !isNote && (
        <textarea
          ref={editor}
          className="shape-editor nodrag nowheel"
          style={textStyle}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            // Enter saves; Shift+Enter adds a line; Esc cancels.
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              commit();
            } else if (e.key === 'Escape') {
              setEditing(false);
            } else if (e.key === 'Tab' && mind) {
              // Goes on writing in a new topic under this one.
              e.preventDefault();
              commit();
              setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' })));
            }
            e.stopPropagation();
          }}
        />
      )}

      {(!container || data.shape === 'composite') &&
        (['t', 'r', 'b', 'l'] as const).map((side) => {
          const at = rotatedSide(side, w, h, rotation);
          return (
            <Handle
              key={side}
              id={side}
              type="source"
              position={{ t: Position.Top, r: Position.Right, b: Position.Bottom, l: Position.Left }[at.side]}
              style={rotation ? { left: at.x, top: at.y, right: 'auto', bottom: 'auto', transform: 'translate(-50%, -50%)' } : undefined}
            />
          );
        })}
    </div>
  );
}

export default memo(ShapeNodeView);
