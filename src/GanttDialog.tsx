import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_TASKS, cleanLinks, dayOf, newTask, pushDependents, spansOf, textOf, thisMonday } from './gantt';
import type { GanttData, GanttTask } from './types';
import { useEscape } from './useEscape';

type Props = { data: GanttData; onSave: (data: GanttData) => void; onClose: () => void };

const KINDS: [GanttTask['kind'], string][] = [
  ['task', 'Tarea'],
  ['phase', 'Fase'],
  ['milestone', 'Hito'],
];

/** Row numbers separated by commas, applied when leaving the field. */
function AfterField({ tasks, index, onChange }: { tasks: GanttTask[]; index: number; onChange: (after: string[]) => void }) {
  const shown = tasks[index].after.map((id) => tasks.findIndex((t) => t.id === id) + 1).filter((n) => n > 0).join(', ');
  const [draft, setDraft] = useState<string | null>(null);
  const apply = () => {
    if (draft === null) return;
    setDraft(null);
    const rows = draft.split(/[^\d]+/).filter(Boolean).map(Number);
    onChange(rows.flatMap((n) => (tasks[n - 1] ? [tasks[n - 1].id] : [])));
  };
  return (
    <input
      type="text"
      aria-label={`Fila ${index + 1}: después de`}
      placeholder={tasks[index].kind === 'phase' ? '' : 'p. ej. 2'}
      disabled={tasks[index].kind === 'phase'}
      value={draft ?? shown}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => e.key === 'Enter' && apply()}
    />
  );
}

/** A number that can be left empty while it is being written. */
function NumberCell({ label, value, min, max, disabled, onChange }: { label: string; value: number; min: number; max: number; disabled?: boolean; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      aria-label={label}
      min={min}
      max={max}
      disabled={disabled}
      value={draft ?? value}
      onChange={(e) => {
        const n = Number(e.target.value);
        const valid = e.target.value !== '' && Number.isInteger(n) && n >= min && n <= max;
        setDraft(valid ? null : e.target.value);
        if (valid) onChange(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** Editor of a work plan: one row per task. */
export default function GanttDialog({ data, onSave, onClose }: Props) {
  const [title, setTitle] = useState(data.title);
  const [tasks, setTasks] = useState(data.tasks);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const list = useRef<HTMLTableSectionElement>(null);
  const focusRow = useRef<string | null>(null);

  const changed = title !== data.title || tasks !== data.tasks;
  const close = useCallback(() => {
    if (changed && !confirm('¿Cerrar sin guardar los cambios del plan?')) return;
    onClose();
  }, [changed, onClose]);
  useEscape(close);

  useEffect(() => {
    if (!focusRow.current) return;
    list.current?.querySelector<HTMLInputElement>(`[data-row="${focusRow.current}"] .gantt-name`)?.focus();
    focusRow.current = null;
  }, [tasks]);

  const change = (next: GanttTask[]) => {
    setTasks(next);
    setError('');
    setNotice('');
  };
  const set = (index: number, patch: Partial<GanttTask>) => change(tasks.map((t, i) => (i === index ? { ...t, ...patch } : t)));
  const setStart = (index: number, start: string) => {
    const t = tasks[index];
    const [from, to, next] = [dayOf(t.start), dayOf(t.end), dayOf(start)];
    // Changing the start keeps the length.
    set(index, from !== null && to !== null && next !== null && to >= from ? { start, end: dayOf(textOf(next + to - from)) === null ? start : textOf(next + to - from) } : { start });
  };
  const add = (kind: GanttTask['kind']) => {
    const last = tasks[tasks.length - 1];
    const after = last && last.kind !== 'phase' ? (dayOf(last.end) ?? thisMonday()) + 1 : ((last && dayOf(last.start)) ?? thisMonday());
    const task = newTask(after, kind === 'milestone' ? 1 : 5, kind === 'phase' ? 'Nueva fase' : kind === 'milestone' ? 'Nuevo hito' : 'Nueva tarea', { kind });
    focusRow.current = task.id;
    change([...tasks, task]);
  };
  const move = (index: number, to: number) => {
    if (to < 0 || to >= tasks.length) return;
    const next = tasks.filter((_, i) => i !== index);
    next.splice(to, 0, tasks[index]);
    change(next);
  };
  const remove = (index: number) => {
    const { id } = tasks[index];
    change(tasks.filter((_, i) => i !== index).map((t) => (t.after.includes(id) ? { ...t, after: t.after.filter((k) => k !== id) } : t)));
  };
  const setAfter = (index: number, after: string[]) => {
    const next = tasks.map((t, i) => (i === index ? { ...t, after: after.filter((k) => k !== t.id) } : t));
    const clean = cleanLinks(next);
    change(clean);
    if (clean[index].after.length < new Set(after).size) setNotice('Se quitó una dependencia: no puede ser con una fase, con la misma tarea ni formar un círculo.');
  };

  /** The problem to fix before saving, if there is one. */
  const problem = (): string => {
    for (const [i, t] of tasks.entries()) {
      const [start, end] = [dayOf(t.start), dayOf(t.end)];
      if (start === null || (t.kind !== 'milestone' && end === null)) return `Fila ${i + 1}: escribe una fecha válida (años 1970 a 2200).`;
      if (t.kind !== 'milestone' && end! < start) return `Fila ${i + 1}: el fin es anterior al inicio.`;
    }
    return '';
  };
  const ready = () => {
    const found = problem();
    setError(found);
    return !found;
  };
  const push = () => {
    if (!ready()) return;
    const next = pushDependents(tasks);
    const count = next.filter((t, i) => t !== tasks[i]).length;
    if (count) change(next);
    setNotice(count ? `Fechas ajustadas en ${count} ${count === 1 ? 'fila' : 'filas'}.` : 'Las fechas ya respetan las dependencias.');
  };
  const save = () => {
    if (!ready()) return;
    onSave({ ...data, title: title.trim(), tasks: cleanLinks(tasks.map((t) => (t.kind === 'milestone' ? { ...t, end: t.start, progress: 0 } : t))) });
  };
  const spans = spansOf(tasks);
  const hasTasks = (index: number) => tasks[index].kind === 'phase' && index + 1 < tasks.length && tasks[index + 1].kind !== 'phase';

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal gantt-dialog" role="dialog" aria-label="Plan de trabajo">
        <header className="modal-header">
          <h3>Plan de trabajo</h3>
          <button onClick={close} title="Cerrar (Esc)">
            ✕
          </button>
        </header>
        <input type="text" aria-label="Título del plan" placeholder="Título (opcional)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="table-tools">
          <button disabled={tasks.length >= MAX_TASKS} onClick={() => add('task')}>
            + Tarea
          </button>
          <button disabled={tasks.length >= MAX_TASKS} onClick={() => add('phase')}>
            + Fase
          </button>
          <button disabled={tasks.length >= MAX_TASKS} onClick={() => add('milestone')}>
            + Hito
          </button>
          <button onClick={push} title="Recorre las tareas que empiezan antes de que termine lo que esperan">
            Ajustar fechas a las dependencias
          </button>
        </div>
        <div className="gantt-rows">
          <table>
            <thead>
              <tr>
                <th>N.º</th>
                <th>Tipo</th>
                <th>Nombre</th>
                <th>Inicio</th>
                <th>Fin</th>
                <th>Días</th>
                <th>Avance %</th>
                <th title="Números de fila de las tareas que deben terminar antes">Después de</th>
                <th />
              </tr>
            </thead>
            <tbody ref={list}>
              {tasks.map((t, i) => {
                const own = hasTasks(i);
                const { start, end } = spans.get(t.id)!;
                const valid = dayOf(t.start) !== null && dayOf(t.end) !== null;
                const row = `Fila ${i + 1}`;
                return (
                  <tr key={t.id} data-row={t.id} className={`is-${t.kind}`}>
                    <td className="gantt-number">{i + 1}</td>
                    <td>
                      <select aria-label={`${row}: tipo`} value={t.kind} onChange={(e) => change(cleanLinks(tasks.map((o, j) => (j === i ? { ...o, kind: e.target.value as GanttTask['kind'] } : o))))}>
                        {KINDS.map(([kind, label]) => (
                          <option key={kind} value={kind}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input className="gantt-name" type="text" aria-label={`${row}: nombre`} value={t.name} onChange={(e) => set(i, { name: e.target.value })} />
                    </td>
                    <td>
                      <input type="date" aria-label={`${row}: inicio`} disabled={own} title={own ? 'La fase toma sus fechas de sus tareas' : undefined} value={own ? textOf(start) : t.start} onChange={(e) => setStart(i, e.target.value)} />
                    </td>
                    <td>
                      {t.kind !== 'milestone' && <input type="date" aria-label={`${row}: fin`} disabled={own} value={own ? textOf(end) : t.end} onChange={(e) => set(i, { end: e.target.value })} />}
                    </td>
                    <td>
                      {t.kind !== 'milestone' && (
                        <NumberCell label={`${row}: días`} min={1} max={3650} disabled={own || !valid} value={end - start + 1} onChange={(days) => dayOf(textOf(start + days - 1)) !== null && set(i, { end: textOf(start + days - 1) })} />
                      )}
                    </td>
                    <td>{t.kind === 'task' && <NumberCell label={`${row}: avance`} min={0} max={100} value={t.progress} onChange={(progress) => set(i, { progress })} />}</td>
                    <td>
                      <AfterField tasks={tasks} index={i} onChange={(after) => setAfter(i, after)} />
                    </td>
                    <td className="gantt-row-tools">
                      <button title="Subir" aria-label={`Subir la fila ${i + 1}`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                        ↑
                      </button>
                      <button title="Bajar" aria-label={`Bajar la fila ${i + 1}`} disabled={i === tasks.length - 1} onClick={() => move(i, i + 1)}>
                        ↓
                      </button>
                      <button title="Quitar la fila" aria-label={`Quitar la fila ${i + 1}`} onClick={() => remove(i)}>
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!tasks.length && <p className="hint">El plan no tiene tareas. Agrega la primera con «+ Tarea».</p>}
        </div>
        <p className="hint">Una fase agrupa las filas que tiene debajo, hasta la siguiente fase. Los días son de calendario: cuentan los fines de semana.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && <p className="hint">{notice}</p>}
        <footer className="modal-footer">
          <button onClick={close}>Cancelar</button>
          <button className="primary" onClick={save}>
            Guardar
          </button>
        </footer>
      </div>
    </div>
  );
}
