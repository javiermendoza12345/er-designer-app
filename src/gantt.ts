import { newId, type GanttData, type GanttNode, type GanttScale, type GanttTask } from './types';

/* Dates are plain YYYY-MM-DD texts, counted in whole days from 1970, so time zones never move them. */

const DAY = 86_400_000;
export const MAX_TASKS = 300;
const FIRST_YEAR = 1970;
const LAST_YEAR = 2200;

/** Days since 1970, or null when the text is not a real date. */
export function dayOf(text: unknown): number | null {
  const m = typeof text === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(text) : null;
  if (!m) return null;
  const [year, month, day] = m.slice(1).map(Number);
  if (year < FIRST_YEAR || year > LAST_YEAR) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.getTime() / DAY : null;
}

export const textOf = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10);
const dateOf = (day: number) => new Date(day * DAY);
/** 0 is Monday. 1970-01-01 was a Thursday. */
const weekday = (day: number) => (((day + 3) % 7) + 7) % 7;

/** Today's date where the user is. */
export function today(): number {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const shortDate = (day: number) => `${dateOf(day).getUTCDate()} ${MONTHS[dateOf(day).getUTCMonth()]}`;
export const SCALE_LABELS: Record<GanttScale, string> = { day: 'Días', week: 'Semanas', month: 'Meses' };
const DAY_WIDTH: Record<GanttScale, number> = { day: 26, week: 10, month: 3.2 };

export type Span = { start: number; end: number };

/** First and last day of each task. A phase covers the tasks under it, up to the next phase. */
export function spansOf(tasks: GanttTask[]): Map<string, Span> {
  const spans = new Map<string, Span>();
  for (const t of tasks) {
    const start = dayOf(t.start) ?? 0;
    spans.set(t.id, { start, end: t.kind === 'milestone' ? start : Math.max(start, dayOf(t.end) ?? start) });
  }
  tasks.forEach((t, i) => {
    if (t.kind !== 'phase') return;
    const inside: Span[] = [];
    for (let j = i + 1; j < tasks.length && tasks[j].kind !== 'phase'; j++) inside.push(spans.get(tasks[j].id)!);
    if (inside.length) spans.set(t.id, { start: Math.min(...inside.map((s) => s.start)), end: Math.max(...inside.map((s) => s.end)) });
  });
  return spans;
}

/** Progress of a phase: that of its tasks, by their length. */
export function progressOf(tasks: GanttTask[], index: number, spans = spansOf(tasks)): number {
  if (tasks[index].kind !== 'phase') return tasks[index].progress;
  let days = 0;
  let done = 0;
  for (let j = index + 1; j < tasks.length && tasks[j].kind !== 'phase'; j++) {
    if (tasks[j].kind === 'milestone') continue;
    const { start, end } = spans.get(tasks[j].id)!;
    days += end - start + 1;
    done += (end - start + 1) * tasks[j].progress;
  }
  return days ? Math.round(done / days) : tasks[index].progress;
}

/** Whether `id` waits, directly or not, for `other`. */
export function waitsFor(tasks: GanttTask[], id: string, other: string): boolean {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const queue = [id];
  while (queue.length) {
    const key = queue.pop()!;
    if (key === other) return true;
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push(...(byId.get(key)?.after ?? []));
  }
  return false;
}

/** Drops the dependencies that do not exist, repeat, point at a phase or would form a circle. */
export function cleanLinks(tasks: GanttTask[]): GanttTask[] {
  const usable = new Set(tasks.filter((t) => t.kind !== 'phase').map((t) => t.id));
  const result = tasks.map((t) => ({ ...t, after: [] as string[] }));
  tasks.forEach((t, i) => {
    if (!usable.has(t.id)) return;
    for (const key of new Set(t.after)) if (usable.has(key) && !waitsFor(result, key, t.id)) result[i].after.push(key);
  });
  return result;
}

const inRange = (day: number) => day >= 0 && day <= Date.UTC(LAST_YEAR, 11, 31) / DAY;
const movedBy = (t: GanttTask, days: number): GanttTask => ({ ...t, start: textOf(dayOf(t.start)! + days), end: textOf(dayOf(t.end)! + days) });

/** Moves forward the tasks that start before what they wait for has ended. A milestone can be on that same day. */
export function pushDependents(tasks: GanttTask[]): GanttTask[] {
  const result = new Map(tasks.map((t) => [t.id, t]));
  const done = new Set<string>();
  const endOf = (t: GanttTask) => dayOf(t.kind === 'milestone' ? t.start : t.end) ?? 0;
  const visit = (id: string) => {
    if (done.has(id)) return;
    done.add(id);
    const t = result.get(id)!;
    let earliest = -Infinity;
    for (const key of t.after) {
      if (!result.has(key)) continue;
      visit(key);
      earliest = Math.max(earliest, endOf(result.get(key)!) + (t.kind === 'milestone' ? 0 : 1));
    }
    const late = earliest - (dayOf(t.start) ?? 0);
    if (late > 0 && late < Infinity && inRange(endOf(t) + late)) result.set(id, movedBy(t, late));
  };
  for (const t of tasks) visit(t.id);
  return tasks.map((t) => result.get(t.id)!);
}

/** Moves a task (with a phase, all its tasks) or changes its last day, and then whatever waits for it. */
export function dragTask(tasks: GanttTask[], id: string, days: number, how: 'move' | 'end'): GanttTask[] {
  const at = tasks.findIndex((t) => t.id === id);
  if (at < 0 || !days) return tasks;
  const moving = new Set([id]);
  if (how === 'move' && tasks[at].kind === 'phase') for (let j = at + 1; j < tasks.length && tasks[j].kind !== 'phase'; j++) moving.add(tasks[j].id);
  // Beyond the allowed years nothing changes.
  if (tasks.some((t) => moving.has(t.id) && !(inRange(dayOf(t.start)! + (how === 'move' ? days : 0)) && inRange(dayOf(t.end)! + days)))) return tasks;
  return pushDependents(
    tasks.map((t) => {
      if (!moving.has(t.id)) return t;
      return how === 'move' ? movedBy(t, days) : { ...t, end: textOf(Math.max(dayOf(t.start)!, dayOf(t.end)! + days)) };
    }),
  );
}

/** Fills what is missing or wrong in tasks read from a file. */
export function cleanTasks(value: unknown): GanttTask[] {
  const seen = new Set<string>();
  const tasks: GanttTask[] = [];
  for (const v of Array.isArray(value) ? value.slice(0, MAX_TASKS) : []) {
    if (!v || typeof v !== 'object' || typeof v.id !== 'string' || seen.has(v.id)) continue;
    seen.add(v.id);
    const start = dayOf(v.start) ?? dayOf(v.end) ?? today();
    const kind = v.kind === 'phase' || v.kind === 'milestone' ? v.kind : 'task';
    const end = kind === 'milestone' ? start : Math.max(start, dayOf(v.end) ?? start);
    const progress = typeof v.progress === 'number' && Number.isFinite(v.progress) ? Math.round(Math.min(100, Math.max(0, v.progress))) : 0;
    tasks.push({
      id: v.id,
      kind,
      name: typeof v.name === 'string' ? v.name : '',
      start: textOf(start),
      end: textOf(end),
      progress,
      after: Array.isArray(v.after) ? v.after.filter((k: unknown): k is string => typeof k === 'string') : [],
    });
  }
  return cleanLinks(tasks);
}

/* ---------- Drawing ---------- */

export type GanttRow = { task: GanttTask; name: string; y: number; x: number; width: number; progress: number; textX: number };
export type Tick = { x: number; width: number; label: string };
export type GanttLayout = {
  width: number;
  height: number;
  /** Height of the title, over the chart. */
  title: number;
  /** Height of the two header rows together. */
  header: number;
  row: number;
  /** Width of the column with the names. */
  names: number;
  indent: number;
  /** Scale in use: a very long plan uses a wider one than the chosen. */
  scale: GanttScale;
  dayWidth: number;
  months: Tick[];
  ticks: Tick[];
  weekends: { x: number; width: number }[];
  rows: GanttRow[];
  /** Dependencies: the corners of each line. The last one is the arrow's tip. */
  arrows: { id: string; points: [x: number, y: number][] }[];
  today?: number;
};

const CHAR = 0.56;
const cut = (text: string, width: number, fontSize: number) => {
  const room = Math.floor(width / (fontSize * CHAR));
  return text.length > room ? `${text.slice(0, Math.max(1, room - 1)).trimEnd()}…` : text;
};

/** Start of the month `months` after the one `day` is in. */
const monthStart = (day: number, months = 0) => Date.UTC(dateOf(day).getUTCFullYear(), dateOf(day).getUTCMonth() + months, 1) / DAY;

/** Place and size of every part of the chart. Everything starts at (0, 0), with the title on top. */
export function ganttLayout(data: GanttData, fontSize: number, now: number | null = today()): GanttLayout {
  const spans = spansOf(data.tasks);
  const all = [...spans.values()];
  const base = now ?? 0;
  const first = all.length ? Math.min(...all.map((s) => s.start)) : base;
  const last = all.length ? Math.max(...all.map((s) => s.end)) : base + 20;
  const length = last - first;
  const scale: GanttScale = length > 3000 ? 'month' : length > 500 && data.scale === 'day' ? 'week' : data.scale;
  const zoom = fontSize / 13;
  const dayWidth = DAY_WIDTH[scale] * zoom;

  // Whole weeks or months, with some room after the last task for its label.
  const spare = Math.ceil((58 * zoom) / dayWidth);
  const firstDay = scale === 'month' ? monthStart(first) : first - weekday(first);
  let endDay = scale === 'month' ? monthStart(last + spare, 1) : last + spare;
  if (scale !== 'month') endDay += 7 - weekday(endDay);

  const row = Math.round(fontSize * 2.3);
  const header = row * 2;
  const title = data.title ? Math.round(fontSize * 2.4) : 0;
  const indent = data.tasks.some((t) => t.kind === 'phase') ? fontSize * 1.1 : 0;
  const longest = Math.max(6, ...data.tasks.map((t) => t.name.length * (t.kind === 'phase' ? 1.08 : 1)));
  const names = Math.round(Math.min(320 * zoom, Math.max(150 * zoom, longest * fontSize * CHAR + indent + 24)));
  const at = (day: number) => names + (day - firstDay) * dayWidth;
  const width = Math.round(at(endDay));
  const top = title + header;

  const months: Tick[] = [];
  const ticks: Tick[] = [];
  for (let d = monthStart(firstDay); d < endDay; d = monthStart(d, 1)) {
    const from = Math.max(d, firstDay);
    const space = (Math.min(monthStart(d, 1), endDay) - from) * dayWidth;
    const date = dateOf(d);
    const month = MONTHS[date.getUTCMonth()];
    if (scale === 'month') {
      if (!months.length || date.getUTCMonth() === 0) months.push({ x: at(from), width: 0, label: String(date.getUTCFullYear()) });
      months[months.length - 1].width += space;
      ticks.push({ x: at(d), width: space, label: month });
    } else {
      const label = `${month} ${date.getUTCFullYear()}`;
      months.push({ x: at(from), width: space, label: space > label.length * fontSize * CHAR + 8 ? label : '' });
    }
  }
  if (scale !== 'month') {
    const step = scale === 'week' ? 7 : 1;
    for (let d = firstDay; d < endDay; d += step) ticks.push({ x: at(d), width: dayWidth * step, label: String(dateOf(d).getUTCDate()) });
  }

  const weekends: GanttLayout['weekends'] = [];
  if (scale !== 'month' && data.weekends !== false) for (let d = firstDay + 5; d < endDay; d += 7) weekends.push({ x: at(d), width: dayWidth * 2 });

  const rows = data.tasks.map((task, i): GanttRow => {
    const { start, end } = spans.get(task.id)!;
    const milestone = task.kind === 'milestone';
    const phase = task.kind === 'phase';
    return {
      task,
      name: cut(task.name, names - 20 - (phase ? 0 : indent), fontSize * (phase ? 1.08 : 1)),
      y: top + i * row,
      // A milestone is a point: the middle of its day.
      x: milestone ? at(start + 0.5) : at(start),
      width: milestone ? 0 : (end - start + 1) * dayWidth,
      progress: progressOf(data.tasks, i, spans),
      // Its percentage goes after the bar, clear of the arrows that leave from it.
      textX: at(end + 1) + (data.tasks.some((t) => t.after.includes(task.id)) ? 14 : 6),
    };
  });

  const byId = new Map(rows.map((r) => [r.task.id, r]));
  const arrows: GanttLayout['arrows'] = [];
  const half = row * 0.3;
  for (const to of rows) {
    for (const key of to.task.after) {
      const from = byId.get(key);
      if (!from) continue;
      const milestone = to.task.kind === 'milestone';
      const y1 = from.y + row / 2;
      const x1 = from.x + from.width + (from.task.kind === 'milestone' ? half : 0);
      const x2 = to.x - (milestone ? half : 0);
      const y2 = to.y + row / 2;
      const lower = to.y > from.y;
      let points: [number, number][];
      if (x2 - x1 >= 16) points = [[x1, y1], [x1 + 8, y1], [x1 + 8, y2], [x2, y2]];
      else if (lower && x2 + 8 >= x1 + 4) {
        // It starts right after: down into the top of its bar.
        const x = milestone ? to.x : x2 + 8;
        points = [[x1, y1], [x, y1], [x, y2 - half]];
      } else {
        const between = lower ? to.y : to.y + row;
        points = [[x1, y1], [x1 + 8, y1], [x1 + 8, between], [x2 - 12, between], [x2 - 12, y2], [x2, y2]];
      }
      arrows.push({ id: `${key}-${to.task.id}`, points });
    }
  }

  return {
    width,
    height: top + Math.max(1, rows.length) * row,
    title,
    header,
    row,
    names,
    indent,
    scale,
    dayWidth,
    months,
    ticks,
    weekends,
    rows,
    arrows,
    ...(now !== null && data.showToday !== false && now >= firstDay && now < endDay ? { today: at(now + 0.5) } : {}),
  };
}

/** Texts for the tooltip of a bar. */
export function describeTask(row: GanttRow, { start, end }: Span): string {
  const { task } = row;
  if (task.kind === 'milestone') return `${task.name}\n${shortDate(start)}`;
  return `${task.name}\n${shortDate(start)} – ${shortDate(end)} (${end - start + 1} ${end === start ? 'día' : 'días'}) · ${row.progress} %`;
}

/* ---------- New plans ---------- */

export const newTask = (start: number, days: number, name: string, patch: Partial<GanttTask> = {}): GanttTask => ({
  id: newId('t'),
  kind: 'task',
  name,
  start: textOf(start),
  end: textOf(start + Math.max(1, days) - 1),
  progress: 0,
  after: [],
  ...patch,
});

export const thisMonday = () => today() - weekday(today());

export function newGantt(position: { x: number; y: number }, patch: Partial<GanttData> = {}): GanttNode {
  const monday = thisMonday();
  const first = newTask(monday, 5, 'Primera tarea');
  const second = newTask(monday + 7, 5, 'Segunda tarea', { after: [first.id] });
  return {
    id: newId('g'),
    type: 'gantt',
    position,
    data: {
      title: 'Plan de trabajo',
      tasks: [newTask(monday, 12, 'Fase 1', { kind: 'phase' }), first, second, newTask(monday + 11, 1, 'Entrega', { kind: 'milestone', after: [second.id] })],
      scale: 'week',
      headerColor: '#1e3a5f',
      headerTextColor: '#ffffff',
      barColor: '#2563eb',
      fontFamily: '',
      ...patch,
    },
  };
}
