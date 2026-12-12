import { useEffect, useMemo, useRef, useState } from 'react';
import { searchDiagram, type Hit } from './search';
import type { AppNode } from './types';

type Props = { nodes: AppNode[]; isEr: boolean; onGo: (hit: Hit) => void; onClose: () => void };

const MAX_SHOWN = 100;

/** Finds an element by name and shows it on the canvas. Moving through the list already goes to each result. */
export default function SearchBox({ nodes, isEr, onGo, onClose }: Props) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(-1);
  const hits = useMemo(() => searchDiagram(nodes, text), [nodes, text]);
  const shown = hits.slice(0, MAX_SHOWN);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (index: number) => {
    const next = (index + shown.length) % shown.length;
    setActive(next);
    onGo(shown[next]);
  };
  const label = isEr ? 'Buscar tabla o columna' : 'Buscar elemento';

  return (
    <div
      className="search-box"
      role="search"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        else if (!shown.length) return;
        else if (e.key === 'ArrowDown') go(active + 1);
        else if (e.key === 'ArrowUp') go(active < 0 ? -1 : active - 1);
        else if (e.key === 'Enter') go(e.shiftKey ? (active < 0 ? -1 : active - 1) : active + 1);
        else return;
        e.preventDefault();
      }}
    >
      <div className="search-row">
        <input
          autoFocus
          type="text"
          aria-label={label}
          placeholder={`${label}…`}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setActive(-1);
          }}
        />
        {text.trim() && <span className="hint">{hits.length ? `${active >= 0 ? `${active + 1} de ` : ''}${hits.length}` : 'Sin resultados'}</span>}
        <button onClick={onClose} onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()} title="Cerrar (Esc)">
          ✕
        </button>
      </div>
      {shown.length > 0 && (
        <ul ref={list}>
          {shown.map((hit, i) => (
            <li key={`${hit.nodeId}|${hit.columnId ?? hit.title}|${i}`}>
              <button className={i === active ? 'active' : ''} onClick={() => go(i)}>
                <span>{hit.title}</span>
                <span className="hint">{hit.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {hits.length > MAX_SHOWN && <p className="hint">Se muestran los primeros {MAX_SHOWN}. Escribe más para afinar.</p>}
    </div>
  );
}
