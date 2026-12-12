import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useReactFlow, useViewport } from '@xyflow/react';

/* ---------- Icons (simple 24×24 stroke drawings) ---------- */

const ICONS: Record<string, ReactNode> = {
  new: <path d="M6 3h8l5 5v13H6z M14 3v5h5" />,
  open: <path d="M3 19V5h6l2 2h10v12z" />,
  save: <path d="M5 3h11l3 3v15H5z M8 3v5h7 M8 21v-7h8v7" />,
  zoomIn: <path d="M11 4a7 7 0 1 1 0 14a7 7 0 1 1 0-14z M21 21l-5-5 M11 8v6 M8 11h6" />,
  search: <path d="M11 4a7 7 0 1 1 0 14a7 7 0 1 1 0-14z M21 21l-5-5" />,
  zoomOut: <path d="M11 4a7 7 0 1 1 0 14a7 7 0 1 1 0-14z M21 21l-5-5 M8 11h6" />,
  fit: <path d="M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5" />,
  undo: <path d="M9 14L4 9l5-5 M4 9h10a6 6 0 0 1 0 12h-3" />,
  redo: <path d="M15 14l5-5-5-5 M20 9H10a6 6 0 0 0 0 12h3" />,
  trash: <path d="M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6" />,
  duplicate: <path d="M10 8h10v12H10z M4 16V4h12" />,
  front: (
    <>
      <path d="M4 14V4h10" />
      <path d="M10 10h10v10H10z" fill="currentColor" fillOpacity="0.35" />
    </>
  ),
  back: (
    <>
      <path d="M4 4h10v10H4z" fill="currentColor" fillOpacity="0.35" />
      <path d="M14 10h6v10H10v-6" />
    </>
  ),
  layout: <path d="M3 3h6v6H3z M15 3h6v6h-6z M9 15h6v6H9z M6 9v3h12V9 M12 12v3" />,
  alignLeft: <path d="M4 3v18 M8 6h12v4H8z M8 14h7v4H8z" />,
  alignCenter: <path d="M12 3v18 M6 6h12v4H6z M8 14h8v4H8z" />,
  alignRight: <path d="M20 3v18 M4 6h12v4H4z M9 14h7v4H9z" />,
  alignTop: <path d="M3 4h18 M6 8h4v12H6z M14 8h4v7h-4z" />,
  alignMiddle: <path d="M3 12h18 M6 6h4v12H6z M14 8h4v8h-4z" />,
  alignBottom: <path d="M3 20h18 M6 4h4v12H6z M14 9h4v7h-4z" />,
  image: <path d="M3 4h18v16H3z M9 8a2 2 0 1 1 0 4a2 2 0 1 1 0-4z M21 16l-5-5-9 9" />,
  database: (
    <path d="M4 5c0-1.7 3.6-3 8-3s8 1.3 8 3s-3.6 3-8 3s-8-1.3-8-3z M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
  ),
  export: <path d="M12 15V3 M7 8l5-5 5 5 M4 14v7h16v-7" />,
  collapse: <path d="M4 4h16v6H4z M8 7h8 M12 21v-7 M9 17l3-3 3 3" />,
  expand: <path d="M4 4h16v6H4z M8 7h8 M12 14v7 M9 18l3 3 3-3" />,
  import: <path d="M12 3v12 M7 10l5 5 5-5 M4 21h16" />,
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />,
  sun: <path d="M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4" />,
  panelLeft: <path d="M3 4h18v16H3z M9 4v16" />,
  panelRight: <path d="M3 4h18v16H3z M15 4v16" />,
};

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

/* ---------- Menu bar ---------- */

export type MenuEntry =
  | 'sep'
  | {
      label: string;
      onClick: () => void;
      shortcut?: string;
      disabled?: boolean;
      /** Shows a check mark (for on/off options). */
      checked?: boolean;
    };
export type Menu = { label: string; items: (MenuEntry | false | undefined)[] };

export type Tool =
  | 'sep'
  | 'spacer'
  | { icon: string; title: string; onClick: () => void; label?: string; disabled?: boolean; active?: boolean };

type Props = {
  brand: ReactNode;
  menus: Menu[];
  /** Shown beside the menus when the diagram has changes not saved to a file. */
  unsaved?: { text: string; onClick: () => void };
  /** Brief confirmation, e.g. after saving. */
  notice?: string;
  tools: (Tool | false | undefined)[];
};

const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/** Top of the window: a menu bar (Archivo, Editar…) and a row of icon buttons below it. */
export default function TopBar({ brand, menus, unsaved, notice, tools }: Props) {
  // Read here, not in the editor, so panning does not re-render the whole app.
  const { zoom } = useViewport();
  const { zoomTo } = useReactFlow();
  const onZoom = (value: number) => zoomTo(value, { duration: 200 });
  const [open, setOpen] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);

  // Close the open menu on a click elsewhere or with Esc.
  useEffect(() => {
    if (open === null) return;
    const onDown = (e: MouseEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const percent = Math.round(zoom * 100);

  return (
    <header className="topbar">
      <div className="menubar" ref={bar}>
        {brand}
        <nav className="menus">
          {menus.map((menu, i) => (
            <div key={menu.label} className="menu">
              <button
                className={`menu-title${open === i ? ' open' : ''}`}
                onClick={() => setOpen(open === i ? null : i)}
                // Once a menu is open, moving across the bar switches menus (like a desktop app).
                onMouseEnter={() => open !== null && setOpen(i)}
              >
                {menu.label}
              </button>
              {open === i && (
                <div className="menu-list" role="menu">
                  {menu.items.map((item, j) =>
                    !item ? null : item === 'sep' ? (
                      <div key={j} className="menu-sep" />
                    ) : (
                      <button
                        key={j}
                        role="menuitem"
                        className="menu-item"
                        disabled={item.disabled}
                        onClick={() => {
                          setOpen(null);
                          item.onClick();
                        }}
                      >
                        <span className="menu-check">{item.checked ? '✓' : ''}</span>
                        <span className="menu-label">{item.label}</span>
                        {item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>
          ))}
        </nav>
        {unsaved && (
          <button className="unsaved" onClick={unsaved.onClick}>
            {unsaved.text}
          </button>
        )}
        <span className="saved-notice" role="status">
          {!unsaved && notice}
        </span>
      </div>

      <div className="iconbar">
        <select
          className="zoom-select"
          title="Zoom"
          value={ZOOM_STEPS.includes(zoom) ? String(zoom) : 'actual'}
          onChange={(e) => onZoom(Number(e.target.value))}
        >
          {!ZOOM_STEPS.includes(zoom) && <option value="actual">{percent}%</option>}
          {ZOOM_STEPS.map((z) => (
            <option key={z} value={z}>
              {Math.round(z * 100)}%
            </option>
          ))}
        </select>
        {tools.map((tool, i) =>
          !tool ? null : tool === 'sep' ? (
            <span key={i} className="iconbar-sep" />
          ) : tool === 'spacer' ? (
            <span key={i} className="iconbar-spacer" />
          ) : (
            <button
              key={i}
              className={`tool${tool.active ? ' active' : ''}${tool.label ? ' with-label' : ''}`}
              title={tool.title}
              aria-label={tool.title}
              disabled={tool.disabled}
              onClick={tool.onClick}
            >
              <Icon name={tool.icon} />
              {tool.label && <span>{tool.label}</span>}
            </button>
          ),
        )}
      </div>
    </header>
  );
}
