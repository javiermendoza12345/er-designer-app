import { useEffect, useRef } from 'react';
import { KIND_INFO } from './diagramKinds';
import type { Tab } from './tabs';

type Props = {
  tabs: Tab[];
  activeId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onNew: () => void;
};

/** The diagrams that are open, to go from one to another. */
export default function TabBar({ tabs, activeId, onSelect, onClose, onNew }: Props) {
  const active = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In braces: recent browsers return a promise here, which React would take for a cleanup function.
    active.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId, tabs.length]);

  return (
    <nav className="tabbar" aria-label="Diagramas abiertos">
      <div className="tabs">
        {tabs.map((t, i) => {
          const current = t.id === activeId;
          const name = t.name || 'Sin nombre';
          return (
            <div
              key={t.id}
              ref={current ? active : undefined}
              className={`tab${current ? ' active' : ''}`}
              // The middle button closes, like in a browser (and must not start its scrolling).
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
              onAuxClick={(e) => e.button === 1 && onClose(t.id)}
            >
              <button
                className="tab-open"
                aria-current={current || undefined}
                title={`${name} · ${KIND_INFO[t.kind].label}${t.unsaved ? ' · cambios sin guardar en archivo' : ''}${i < 9 ? ` (Alt+${i + 1})` : ''}`}
                onClick={() => onSelect(t.id)}
              >
                <span className="tab-name">{name}</span>
                <span className="tab-kind">{KIND_INFO[t.kind].label}</span>
                {t.unsaved && <span className="tab-dot" aria-label="Cambios sin guardar en archivo" />}
              </button>
              {tabs.length > 1 && (
                <button className="tab-close" title="Cerrar la pestaña. El diagrama sigue en Proyectos recientes." aria-label={`Cerrar ${name}`} onClick={() => onClose(t.id)}>
                  ✕
                </button>
              )}
            </div>
          );
        })}
      </div>
      <button className="tab-new" title="Nuevo diagrama en otra pestaña" aria-label="Nuevo diagrama en otra pestaña" onClick={onNew}>
        +
      </button>
    </nav>
  );
}
