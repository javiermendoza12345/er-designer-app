import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Viewport } from '@xyflow/react';
import { recallLink, type FileLink } from './fileLinks';
import type { HistoryState } from './history';
import { diagramHash, saveToBrowser, toDiagramFile, watchOtherTabs } from './io';
import { saveProject } from './projects';
import type { Start } from './start';
import { loadTabs, saveTabs, type Tab } from './tabs';
import { newId, type AppEdge, type AppNode, type DiagramKind, type DiagramStyle } from './types';

/** Where a diagram is being saved. */
export type OpenProject = {
  id: string;
  /** Last state written to localStorage, and to the project database. */
  stored: string;
  filed: string;
  /** Hash of a diagram nobody has edited yet (it is not listed as a recent project), or null. */
  untouched: string | null;
};

/** A diagram with all that is needed to go on with it after showing another one. */
export type OpenDiagram = {
  project: OpenProject;
  name: string;
  kind: DiagramKind;
  nodes: AppNode[];
  edges: AppEdge[];
  style: DiagramStyle;
  savedKey: string;
  fileKey: string;
  link: Promise<FileLink | null>;
  /** Without it, the view is fitted to the diagram. */
  viewport?: Viewport;
  history?: HistoryState;
};

/** What is on the canvas. `paused` stops the autosave while something is only being tried. */
type Shown = { name: string; kind: DiagramKind; nodes: AppNode[]; edges: AppEdge[]; style: DiagramStyle; fitPending: boolean; paused: boolean };

/** The project on the canvas, the other open tabs, and saving them on their own in this browser. */
export function useOpenProject(start: Start, { name, kind, nodes, edges, style, fitPending, paused }: Shown) {
  const initial = start.file;
  /**
   * Autosave. A moment after each change the diagram goes to two places: localStorage, which is immediate and
   * restores what was open, and the project database, which keeps every recent project.
   * "Unsaved changes" means something else: different from the last .json saved or opened (only a hash is kept).
   */
  const [savedKey, setSavedKey] = useState<string>(() => start.savedHash ?? diagramHash(initial));
  const [fileKey, setFileKey] = useState(() => diagramHash(initial));
  const [storageFailed, setStorageFailed] = useState(false);
  const project = useRef<OpenProject>({
    id: start.projectId,
    stored: '',
    filed: '',
    // The example is not listed as a recent project until it is edited.
    untouched: start.savedHash === null ? diagramHash(initial) : null,
  });
  /**
   * Open tabs. Only one diagram is on the canvas; the others wait in `parked`. A tab that is not there
   * (after reloading the page) is read from the project database when it is shown.
   */
  const [activeId, setActiveId] = useState(start.projectId);
  const [tabs, setTabs] = useState<Tab[]>(() => {
    const open = loadTabs();
    return open.some((t) => t.id === start.projectId) ? open : [...open, { id: start.projectId, name: initial.name, kind: initial.kind ?? 'er', unsaved: false }];
  });
  const parked = useRef(new Map<string, OpenDiagram>());
  const latest = useRef({ name, kind, nodes, edges, style, savedKey, fitPending, paused: false });
  latest.current = { name, kind, nodes, edges, style, savedKey, fitPending, paused };
  const persist = useCallback(() => {
    const now = latest.current;
    if (now.paused) return;
    const file = toDiagramFile(now.name, now.kind, now.nodes, now.edges, now.style);
    const key = diagramHash(file);
    setFileKey(key);
    const open = project.current;
    const state = `${key}|${now.savedKey}`;
    if (open.stored === state) return;
    open.stored = state;
    const kept = saveToBrowser(file, open.id, now.savedKey);
    if (open.untouched === key || open.filed === state) return;
    open.untouched = null;
    open.filed = state;
    saveProject({ id: open.id, updatedAt: Date.now(), file, savedHash: now.savedKey }).then(
      () => setStorageFailed(false),
      () => {
        open.stored = open.filed = ''; // try again with the next change
        setStorageFailed(!kept);
      },
    );
  }, []);
  useEffect(() => {
    const timer = setTimeout(persist, 400);
    return () => clearTimeout(timer);
  }, [name, kind, nodes, edges, style, savedKey, paused, persist]);
  useEffect(() => {
    // Closing the page (or the browser going to the background) must not lose the last moment of work.
    const onHide = () => document.visibilityState === 'hidden' && persist();
    window.addEventListener('pagehide', persist);
    document.addEventListener('visibilitychange', onHide);
    const unwatch = watchOtherTabs((id) => {
      // A diagram waiting in a tab here was saved in another window: the next time, the newer one is read.
      if (id !== project.current.id) {
        if (parked.current.get(id)?.project.stored) parked.current.delete(id);
        return;
      }
      // The one on the canvas: it goes on as a separate project, so neither window overwrites the other.
      const own = newId('p');
      project.current.id = own;
      setActiveId(own);
      setTabs((open) => open.map((t) => (t.id === id ? { ...t, id: own } : t)));
    });
    // Asks the browser not to delete the projects when the disk runs low.
    navigator.storage?.persist?.().catch(() => {});
    return () => {
      window.removeEventListener('pagehide', persist);
      document.removeEventListener('visibilitychange', onHide);
      unwatch();
    };
  }, [persist]);

  const unsaved = savedKey !== fileKey && nodes.length > 0;
  const shownTabs = useMemo(() => tabs.map((t) => (t.id === activeId ? { ...t, name, kind, unsaved } : t)), [tabs, activeId, name, kind, unsaved]);
  useEffect(() => {
    const { name, kind, nodes, edges, style } = latest.current;
    const file = project.current.untouched === null ? undefined : toDiagramFile(name, kind, nodes, edges, style);
    saveTabs(shownTabs.map((t) => (t.id === activeId ? { ...t, file } : t)));
  }, [shownTabs, activeId, fileKey]);
  /** The .json file of the open project. A promise because it is read from the browser's database. */
  const link = useRef<Promise<FileLink | null>>(Promise.resolve(null));
  const [fileName, setFileName] = useState('');
  const attachFile = useCallback((next: Promise<FileLink | null>) => {
    link.current = next;
    setFileName('');
    next.then((found) => link.current === next && setFileName(found?.handle.name ?? '')).catch(() => {}); // without its name, the next save asks where
  }, []);
  useEffect(() => attachFile(recallLink(start.projectId)), [start.projectId, attachFile]);
  return { savedKey, setSavedKey, setFileKey, storageFailed, project, activeId, setActiveId, tabs, setTabs, parked, latest, persist, unsaved, shownTabs, link, fileName, attachFile };
}
