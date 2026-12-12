import { useCallback, useEffect, useState } from 'react';
import MiniDiagram from './MiniDiagram';
import { KIND_INFO } from './diagramKinds';
import { deleteProject, listProjects, type Project } from './projects';
import { useEscape } from './useEscape';

type Props = {
  currentId: string;
  /** Projects open in a tab: they cannot be deleted. */
  openIds: string[];
  onOpen: (project: Project) => void;
  onClose: () => void;
};

const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });

/** Projects saved automatically in this browser. */
export default function RecentDialog({ currentId, openIds, onOpen, onClose }: Props) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  useEscape(onClose);

  const load = useCallback(() => {
    listProjects()
      .then(setProjects)
      .catch(() => setError('Este navegador no permite guardar proyectos (por ejemplo, en una ventana privada). Guarda tus diagramas con Ctrl+S.'));
  }, []);
  useEffect(load, [load]);

  const remove = async (project: Project) => {
    if (!confirm(`¿Eliminar «${project.file.name}» de los proyectos recientes? No se puede deshacer.`)) return;
    try {
      await deleteProject(project.id);
    } catch {
      setError('No se pudo eliminar el proyecto.');
    }
    load();
  };

  const shown = projects?.filter((p) => p.file.name.toLowerCase().includes(filter.trim().toLowerCase())) ?? [];

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal recents" role="dialog" aria-label="Proyectos recientes">
        <header className="modal-header">
          <h3>Proyectos recientes</h3>
          <button onClick={onClose} title="Cerrar (Esc)">
            ✕
          </button>
        </header>
        {projects && projects.length > 5 && <input type="search" placeholder="Buscar por nombre…" value={filter} onChange={(e) => setFilter(e.target.value)} />}
        {error && <p className="warning-box">{error}</p>}
        <div className="project-list">
          {!projects && !error && <p className="hint">Cargando…</p>}
          {projects && !shown.length && <p className="hint">{projects.length ? 'Ningún proyecto coincide.' : 'Todavía no hay proyectos. Se guardan solos en cuanto editas un diagrama.'}</p>}
          {shown.map((p) => (
            <div key={p.id} className={`project${p.id === currentId ? ' current' : ''}`}>
              <button className="project-open" disabled={p.id === currentId} onClick={() => onOpen(p)}>
                <MiniDiagram nodes={p.file.nodes} edges={p.file.edges} fontSize={p.file.style.fontSize} width={110} height={64} />
                <span className="project-text">
                  <strong>{p.file.name}</strong>
                  <span>
                    {KIND_INFO[p.file.kind ?? 'er'].label} · {p.file.nodes.length} elementos
                  </span>
                  <span>{p.id === currentId ? 'Abierto ahora' : openIds.includes(p.id) ? 'Abierto en otra pestaña' : dateFormat.format(p.updatedAt)}</span>
                </span>
              </button>
              {!openIds.includes(p.id) && (
                <button className="danger" title="Eliminar de recientes" aria-label={`Eliminar ${p.file.name}`} onClick={() => remove(p)}>
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
        <footer className="modal-footer">
          <span className="hint">
            Se guardan solos en este navegador y en este equipo. Se pierden si borras los datos del navegador: para conservarlos o compartirlos, usa Ctrl+S.
          </span>
          <button className="primary" onClick={onClose}>
            Cerrar
          </button>
        </footer>
      </div>
    </div>
  );
}
