import { memo, useContext, useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Handle, Position, useReactFlow, type NodeProps } from '@xyflow/react';
import { describeTask, dragTask, ganttLayout, spansOf, type GanttRow } from './gantt';
import { LookContext, seedOf, sketchify } from './sketch';
import type { GanttData, GanttNode, GanttTask } from './types';

type Drag = { id: string; how: 'move' | 'end'; from: number; days: number };

/** Work plan on a calendar. Its bars can be dragged to change the dates. */
function GanttNodeView({ id, data, selected }: NodeProps<GanttNode>) {
  const look = useContext(LookContext);
  const { theme, rounded, sketch } = look;
  const fontSize = data.fontSize ?? look.fontSize;
  const { getZoom, updateNodeData } = useReactFlow();
  const [drag, setDrag] = useState<Drag | null>(null);
  const latest = useRef(drag);
  latest.current = drag;
  const clip = useId();

  const tasks = useMemo(() => (drag?.days ? dragTask(data.tasks, drag.id, drag.days, drag.how) : data.tasks), [data.tasks, drag?.id, drag?.days, drag?.how]); // eslint-disable-line react-hooks/exhaustive-deps
  // While dragging, the calendar stays as it was: otherwise it would run away from the pointer.
  const still = useMemo(() => ganttLayout(data, fontSize), [data, fontSize]);
  const plan = useMemo(() => (tasks === data.tasks ? still : shifted(still, { ...data, tasks }, fontSize)), [still, tasks, data, fontSize]);
  const spans = useMemo(() => spansOf(tasks), [tasks]);

  const start = (event: PointerEvent, task: GanttTask, how: Drag['how']) => {
    if (event.button !== 0 || event.shiftKey || data.format?.locked) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ id: task.id, how, from: event.clientX, days: 0 });
  };
  const move = (event: PointerEvent) => {
    const now = latest.current;
    if (!now) return;
    const days = Math.round((event.clientX - now.from) / getZoom() / plan.dayWidth);
    if (days !== now.days) setDrag({ ...now, days });
  };
  const end = (keep: boolean) => {
    const now = latest.current;
    setDrag(null);
    if (keep && now?.days) updateNodeData(id, { tasks: dragTask(data.tasks, now.id, now.days, now.how) } satisfies Partial<GanttData>);
  };

  const { width, height, title, header, row, names } = plan;
  const body = title + header;
  const bar = row * 0.6;
  const line = theme.line ?? theme.border;
  const radius = rounded ? 10 : 4;
  const halfHeader = title + header / 2;
  const baseline = { dominantBaseline: 'central' as const };

  const drawBar = (r: GanttRow) => {
    const middle = r.y + row / 2;
    const top = middle - bar / 2;
    if (r.task.kind === 'milestone') {
      const half = row * 0.3;
      return <polygon points={`${r.x},${middle - half} ${r.x + half},${middle} ${r.x},${middle + half} ${r.x - half},${middle}`} fill={data.barColor} stroke={data.barColor} />;
    }
    if (r.task.kind === 'phase') {
      const thick = bar * 0.42;
      const foot = Math.min(6, r.width / 2);
      const bottom = top + bar * 0.95;
      return <path d={`M ${r.x} ${top + 1} H ${r.x + r.width} V ${bottom} L ${r.x + r.width - foot} ${top + thick} H ${r.x + foot} L ${r.x} ${bottom} Z`} fill={theme.bodyText} stroke={theme.bodyText} />;
    }
    const rx = Math.min(4, r.width / 2);
    return (
      <>
        <rect x={r.x} y={top} width={r.width} height={bar} rx={rx} fill={data.barColor} fillOpacity={0.3} stroke={data.barColor} />
        {r.progress > 0 && <rect x={r.x} y={top} width={(r.width * r.progress) / 100} height={bar} rx={rx} fill={data.barColor} />}
      </>
    );
  };

  return (
    <div className={`gantt${selected ? ' selected' : ''}`} style={{ width, height, fontFamily: data.fontFamily ? `"${data.fontFamily}", var(--er-font)` : undefined }}>
      {data.title && (
        <div className="gantt-title" style={{ height: title }}>
          {data.title}
        </div>
      )}
      <svg className="gantt-chart" width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontSize }}>
        <defs>
          <clipPath id={clip}>
            <rect x={0} y={title} width={width} height={height - title} rx={radius} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <rect className="gantt-back" x={0} y={title} width={width} height={height - title} fill={theme.body} />
          {plan.weekends.map((w) => (
            <rect key={w.x} x={w.x} y={body} width={w.width} height={height - body} fill={theme.bodyText} opacity={0.07} />
          ))}
          <rect x={0} y={title} width={width} height={header} fill={data.headerColor} />
          <path d={plan.ticks.map((t) => `M ${t.x} ${body} V ${height}`).join(' ')} stroke={line} opacity={0.45} />
          <path d={plan.rows.map((r) => `M 0 ${r.y + row} H ${width}`).join(' ')} stroke={line} opacity={0.7} />
          <path d={`M ${names} ${title} V ${height}`} stroke={line} />
          <g fill={data.headerTextColor}>
            <path d={`M ${names} ${halfHeader} H ${width} ${plan.months.map((m) => `M ${m.x} ${title} V ${halfHeader}`).join(' ')} ${plan.ticks.map((t) => `M ${t.x} ${halfHeader} V ${body}`).join(' ')}`} stroke={data.headerTextColor} opacity={0.35} />
            <text x={10} y={title + header / 2} fontWeight={700} {...baseline}>
              Tarea
            </text>
            {plan.months.map((m) => (
              <text key={m.x} x={m.x + m.width / 2} y={title + header / 4} textAnchor="middle" fontWeight={700} {...baseline}>
                {m.label}
              </text>
            ))}
            {plan.ticks.map((t) => (
              <text key={t.x} x={t.x + t.width / 2} y={title + header * 0.75} textAnchor="middle" fontSize="0.88em" {...baseline}>
                {t.label}
              </text>
            ))}
          </g>
          {plan.rows.map((r) => (
            <text key={r.task.id} x={10 + (r.task.kind === 'phase' ? 0 : plan.indent)} y={r.y + row / 2} fill={theme.bodyText} fontWeight={r.task.kind === 'phase' ? 700 : undefined} fontStyle={r.task.kind === 'milestone' ? 'italic' : undefined} {...baseline}>
              {r.name}
            </text>
          ))}
        </g>
        {(() => {
          const frame = <rect x={0.5} y={title + 0.5} width={width - 1} height={height - title - 1} rx={radius} fill="none" stroke={theme.border} />;
          return sketch ? sketchify(frame, seedOf(id)) : frame;
        })()}
        {plan.today !== undefined && <path className="gantt-today" d={`M ${plan.today} ${body} V ${height}`} stroke="#dc2626" strokeWidth={1.5} strokeDasharray="5 3" />}
        {plan.rows.map((r) => (
          <g key={r.task.id}>
            {sketch ? sketchify(drawBar(r), seedOf(r.task.id)) : drawBar(r)}
            {r.task.kind !== 'milestone' && r.progress > 0 && (
              <text x={r.textX} y={r.y + row / 2} fontSize="0.85em" fill={theme.bodyText} opacity={0.8} {...baseline}>
                {r.progress} %
              </text>
            )}
          </g>
        ))}
        {plan.arrows.map((a) => {
          const [x, y] = a.points[a.points.length - 1];
          const down = a.points[a.points.length - 2][0] === x;
          return (
            <g key={a.id} className="gantt-arrow" stroke={theme.bodyText} fill={theme.bodyText} opacity={0.75}>
              <path d={`M ${a.points.map((p) => p.join(' ')).join(' L ')}`} fill="none" strokeWidth={1.2} />
              <path d={down ? `M ${x} ${y} l -3.5 -6 h 7 Z` : `M ${x} ${y} l -6 -3.5 v 7 Z`} stroke="none" />
            </g>
          );
        })}
        {plan.rows.map((r) => {
          const wide = r.task.kind === 'milestone' ? row * 0.6 : r.width;
          const x = r.task.kind === 'milestone' ? r.x - row * 0.3 : r.x;
          const handlers = { onPointerMove: move, onPointerUp: () => end(true), onPointerCancel: () => end(false) };
          return (
            <g key={r.task.id} className="gantt-grab nodrag">
              <rect data-task={r.task.id} x={x} y={r.y + row * 0.15} width={wide} height={row * 0.7} fill="transparent" style={{ cursor: 'ew-resize' }} onPointerDown={(e) => start(e, r.task, 'move')} {...handlers}>
                <title>{describeTask(r, spans.get(r.task.id)!)}</title>
              </rect>
              {r.task.kind === 'task' && (
                <rect data-task-end={r.task.id} x={x + wide - Math.min(5, wide / 3)} y={r.y + row * 0.15} width={Math.min(5, wide / 3) + 5} height={row * 0.7} fill="transparent" style={{ cursor: 'col-resize' }} onPointerDown={(e) => start(e, r.task, 'end')} {...handlers} />
              )}
            </g>
          );
        })}
      </svg>
      {(['t', 'r', 'b', 'l'] as const).map((side) => (
        <Handle key={side} id={side} type="source" position={{ t: Position.Top, r: Position.Right, b: Position.Bottom, l: Position.Left }[side]} />
      ))}
    </div>
  );
}

/** The plan with other dates, over the same calendar. */
function shifted(still: ReturnType<typeof ganttLayout>, data: GanttData, fontSize: number) {
  const next = ganttLayout(data, fontSize);
  const at = (l: typeof still, id: string) => l.rows.find((r) => r.task.id === id)!;
  // Both calendars have the same scale, so one differs from the other by a fixed distance.
  const anchor = spansOf(still.rows.map((r) => r.task));
  const moved = spansOf(data.tasks);
  const id = data.tasks[0].id;
  const dx = at(still, id).x + (moved.get(id)!.start - anchor.get(id)!.start) * still.dayWidth - at(next, id).x;
  return {
    ...still,
    rows: next.rows.map((r) => ({ ...r, x: r.x + dx })),
    arrows: next.arrows.map((a) => ({ ...a, points: a.points.map(([x, y]): [number, number] => [x + dx, y]) })),
  };
}

export default memo(GanttNodeView);
