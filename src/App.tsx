import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { flushSync } from 'react-dom';
import {
  addEdge,
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type FinalConnectionState,
  type NodeChangeset,
  type Viewport,
  type XYPosition,
} from '@xyflow/react';
import TableNodeView from './TableNode';
import RelationEdgeView, { RelationLanesContext, RelationNotationContext } from './RelationEdge';
import { relationLanes } from './lanes';
import ShapeNodeView, { openForWriting } from './ShapeNode';
import GanttNodeView from './GanttNode';
import GanttDialog from './GanttDialog';
import { newGantt } from './gantt';
import { addTopic, branchOf, isTopic } from './mindmap';
import { isLane, laneOwners, stackLanes } from './swimlanes';
import ClassNodeView from './ClassNode';
import DataTableNodeView from './DataTableNode';
import DataTableDialog from './DataTableDialog';
import { copyTable, newDataTable } from './dataTable';
import LifelineNodeView from './LifelineNode';
import LinkEdgeView from './LinkEdge';
import MessageEdgeView from './MessageEdge';
import Sidebar, { DND_MIME } from './Sidebar';
import PropertiesPanel from './PropertiesPanel';
import ElementPanel from './ElementPanel';
import type { Align, FormatTools, InspectorTab, Stack } from './Inspector';
import { applyStyle, displayNode, isLocked, patchStyle, plainNode, resetStyle, styleOf, withFormat, withGroups, type CopiedStyle } from './format';
import Legend, { legendItems } from './Legend';
import { cardinalityConflict, columnIdFromHandle, convertTables, pairKey, parentSide } from './ddl';
import type { Dialect } from './dialects';
import TopBar, { Icon, type Menu, type Tool } from './TopBar';
import ShortcutsDialog from './ShortcutsDialog';
import { snapshotOf, useHistory, type HistoryState, type Snapshot } from './history';
import { plainNote } from './noteText';
import TabBar from './TabBar';
import { freeName, loadTabs, neighbor, saveTabs, type Tab } from './tabs';
import CompareDialog from './CompareDialog';
import DdlDialog from './DdlDialog';
import ExportDialog from './ExportDialog';
import ImageDialog from './ImageDialog';
import OrganizeDialog from './OrganizeDialog';
import RecentDialog from './RecentDialog';
import { getProject, listProjects, saveProject, type Project } from './projects';
import { canLinkFiles, pickFileToOpen, pickFileToSave, recallLink, rememberLink, writeFile, type FileLink } from './fileLinks';
import SearchBox from './SearchBox';
import type { Hit } from './search';
import { LookContext } from './sketch';
import ThemeDialog from './ThemeDialog';
import { tablePaint } from './tableLook';
import { THEMES, canvasVars, cleanTheme, themeFrom, themeNode, themeOf, themeStyle, type Theme } from './themes';
import { addThemes, loadThemes, parseThemes, putTheme, removeTheme, themesFile, watchThemes } from './themeStore';
import ImportDialog from './ImportDialog';
import MermaidDialog from './MermaidDialog';
import { OPEN_EXTENSIONS, openAny } from './openers';
import NewDiagramDialog from './NewDiagramDialog';
import { layoutTables, orientEdges, tableSize } from './layout';
import { routeLinks } from './routes';
import { contentsOf } from './arrange';
import { CONTAINER_SHAPES, KIND_INFO, LINK_PRESETS, NESTED_KINDS, PALETTE, YES_NO, createElement, lifelineHeaderHeight } from './diagramKinds';
import { sampleElements } from './samples';
import type { ImportOptions, ImportResult } from './sqlImport';
import {
  diagramHash,
  downloadJson,
  jsonFileName,
  jsonText,
  loadFromBrowser,
  sampleDiagram,
  saveToBrowser,
  toDiagramFile,
  watchOtherTabs,
  downloadText,
} from './io';
import {
  DEFAULT_STYLE,
  isMessage,
  isRelation,
  isTable,
  newId,
  type AppEdge,
  type AppNode,
  type ClassData,
  type Column,
  type DataTableData,
  type DiagramFile,
  type DiagramKind,
  type GanttData,
  type DiagramStyle,
  type LifelineData,
  type LinkData,
  type MessageData,
  type MessageEdge,
  type RelationData,
  type ShapeData,
  type TableData,
} from './types';

const nodeTypes = { table: TableNodeView, shape: ShapeNodeView, umlClass: ClassNodeView, lifeline: LifelineNodeView, dataTable: DataTableNodeView, gantt: GanttNodeView };
const edgeTypes = { relation: RelationEdgeView, link: LinkEdgeView, message: MessageEdgeView };
const DELETE_KEYS = ['Delete', 'Backspace'];
const GRID = 20;
const MESSAGE_GAP = 40;
/** The tab of the right panel used last. */
const TAB_KEY = 'er-designer:panel-tab';
const readSetting = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const writeSetting = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not available: it is only remembered while the page is open.
  }
};

/** Text that identifies an element in the properties panel (table, class or participant name, shape text). */
function elementName(node: AppNode): string {
  if (node.type === 'shape') return (node.data.shape === 'note' ? plainNote(node.data) : node.data.label).split('\n')[0] || node.data.shape;
  if (node.type === 'dataTable') return node.data.title || 'Tabla de datos';
  if (node.type === 'gantt') return node.data.title || 'Plan de trabajo';
  return node.data.name;
}

/** A mind map starts with its central topic and a Gantt with a plan to fill in; the others start empty. */
function startingNodes(kind: DiagramKind): AppNode[] {
  if (kind === 'gantt') return [newGantt({ x: 0, y: 0 })];
  if (kind === 'mindmap') return [createElement('mindroot', { x: 0, y: 0 }, 0)!];
  return [];
}

/** Height for a new sequence message: below the last one, or under the participants' headers. */
function nextMessageY(nodes: AppNode[], edges: AppEdge[]): number {
  const ys = edges.filter(isMessage).map((e) => e.data?.y ?? 0);
  if (ys.length) return Math.max(...ys) + MESSAGE_GAP;
  const lifelines = nodes.filter((n) => n.type === 'lifeline');
  if (!lifelines.length) return 100;
  return Math.max(...lifelines.map((n) => n.position.y + lifelineHeaderHeight(n.type === 'lifeline' && n.data.actor))) + 40;
}

/** Makes every lifeline long enough to reach the lowest message. */
function growLifelines(nodes: AppNode[], edges: AppEdge[]): AppNode[] {
  const ys = edges.filter(isMessage).map((e) => (e.data?.y ?? 0) + (e.source === e.target ? 26 : 0));
  if (!ys.length) return nodes;
  const bottom = Math.max(...ys) + 50;
  let changed = false;
  const next = nodes.map((n) => {
    if (n.type !== 'lifeline') return n;
    const height = n.height ?? 360;
    if (n.position.y + height >= bottom) return n;
    changed = true;
    return { ...n, height: bottom - n.position.y };
  });
  return changed ? next : nodes;
}

const MANUAL_URL = 'https://github.com/javiermendoza12345/er-designer-app/blob/main/docs/Manual%20de%20uso%20ER%20Designer.pdf';

/** Where a diagram is being saved. */
type OpenProject = {
  id: string;
  /** Last state written to localStorage, and to the project database. */
  stored: string;
  filed: string;
  /** Hash of a diagram nobody has edited yet (it is not listed as a recent project), or null. */
  untouched: string | null;
};

/** A diagram with all that is needed to go on with it after showing another one. */
type OpenDiagram = {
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

/** What the editor opens with. */
type Start = { file: DiagramFile; projectId: string; savedHash: string | null };

const sampleStart = (): Start => ({ file: sampleDiagram(), projectId: newId('p'), savedHash: null });

function Editor({ start }: { start: Start }) {
  const initial = start.file;
  const [kind, setKind] = useState<DiagramKind>(initial.kind ?? 'er');
  const [nodes, setNodes, onNodesChange] = useNodesState<AppNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<AppEdge>(initial.edges);
  const [style, setStyle] = useState<DiagramStyle>(initial.style);
  const [name, setName] = useState(initial.name);
  const [showDdl, setShowDdl] = useState(false);
  const closeDdl = useCallback(() => setShowDdl(false), []);
  /** The diagram as it is when the dialog opens. */
  const [comparing, setComparing] = useState<DiagramFile | null>(null);
  const closeCompare = useCallback(() => setComparing(null), []);
  const [showMermaid, setShowMermaid] = useState(false);
  const closeMermaid = useCallback(() => setShowMermaid(false), []);
  const [showImport, setShowImport] = useState(false);
  const closeImport = useCallback(() => setShowImport(false), []);
  const [showNew, setShowNew] = useState(false);
  const closeNew = useCallback(() => setShowNew(false), []);
  const fileInput = useRef<HTMLInputElement>(null);
  const { screenToFlowPosition, flowToScreenPosition, fitView, setViewport, getViewport, getNodes, getEdges, getInternalNode, zoomIn, zoomOut, zoomTo, getZoom, setCenter } = useReactFlow<AppNode, AppEdge>();
  const [showLeft, setShowLeft] = useState(true);
  const [showRight, setShowRight] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const closeShortcuts = useCallback(() => setShowShortcuts(false), []);
  const [showRecent, setShowRecent] = useState(false);
  const closeRecent = useCallback(() => setShowRecent(false), []);
  const [searching, setSearching] = useState(false);
  const [showImage, setShowImage] = useState(false);
  const closeImage = useCallback(() => setShowImage(false), []);
  /** The data table being edited; without `id` it is a new one. */
  const [editingTable, setEditingTable] = useState<{ id?: string; data: DataTableData } | null>(null);
  const closeTable = useCallback(() => setEditingTable(null), []);
  /** The work plan being edited. */
  const [editingPlan, setEditingPlan] = useState<{ id: string; data: GanttData } | null>(null);
  const closePlan = useCallback(() => setEditingPlan(null), []);
  /** The user's own themes, and the one open in its editor. */
  const [myThemes, setMyThemes] = useState(loadThemes);
  useEffect(() => watchThemes(setMyThemes), []);
  const [editingTheme, setEditingTheme] = useState<{ theme: Theme; isNew: boolean } | null>(null);
  const closeTheme = useCallback(() => setEditingTheme(null), []);
  /** The diagram to export and what was selected, while the export dialog is open. */
  const [exporting, setExporting] = useState<{ file: DiagramFile; selectedIds: Set<string> } | null>(null);
  /** The diagram as it was before trying arrangements, while that dialog is open. */
  const [organizing, setOrganizing] = useState<{ nodes: AppNode[]; edges: AppEdge[] } | null>(null);

  // Fit the view once the new elements have been measured (a fixed delay is not enough for big diagrams).
  // Our own node state is checked (not the store): right after a load the store still holds the old diagram.
  const [fitPending, setFitPending] = useState(true);
  const nodesReady = nodes.every((n) => n.measured?.width);
  useEffect(() => {
    if (!fitPending || !nodesReady) return;
    setFitPending(false);
    // An empty diagram has nothing to fit: show it at 100 %.
    if (nodes.length === 0) setViewport({ x: 0, y: 0, zoom: 1 });
    else {
      requestAnimationFrame(() => {
        // Keep the diagram clear of the organize dialog, which covers the right side.
        const canvas = document.querySelector('.canvas')?.getBoundingClientRect();
        const dialog = document.querySelector('.modal.organize')?.getBoundingClientRect();
        const covered = canvas && dialog && dialog.left - canvas.left > 200 ? Math.max(0, canvas.right - dialog.left) : 0;
        fitView({ duration: 300, maxZoom: 1.5, ...(covered ? { padding: { top: '30px', left: '30px', bottom: '30px', right: `${Math.round(covered) + 30}px` } } : {}) });
      });
    }
  }, [fitPending, nodesReady, nodes.length, fitView, setViewport]);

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
  latest.current = { name, kind, nodes, edges, style, savedKey, fitPending, paused: organizing !== null };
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
  }, [name, kind, nodes, edges, style, savedKey, organizing, persist]);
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

  // An object, so that saving twice in a row shows the same text for its full time.
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const saving = useRef(false);
  /** Saves to the project's own file; the first time (or with `saveAs`) asks where. */
  const saveFile = async (saveAs = false) => {
    if (saving.current) return; // a second Ctrl+S while the first one is still asking or writing
    saving.current = true;
    const open = project.current;
    const file = toDiagramFile(name, kind, getNodes(), getEdges(), style);
    const text = jsonText(file);
    let target: FileLink | null = null;
    try {
      if (canLinkFiles()) {
        target = saveAs ? null : await link.current;
        const picked = !target;
        target ??= await pickFileToSave(jsonFileName(file));
        if (!target) return; // cancelled: still unsaved
        let result = await writeFile(target, text, picked);
        if (result.status === 'changed') {
          if (!confirm(`${target.handle.name} cambió fuera de esta ventana desde la última vez que lo abriste o guardaste.\n\n¿Reemplazarlo con este diagrama? Para conservar los dos, cancela y usa Archivo → Guardar como…`)) return;
          result = await writeFile(target, text, true);
        }
        if (result.status === 'missing') {
          // Asked again with the next click: the browser only shows its file window right after one.
          if (project.current === open) attachFile(Promise.resolve(null));
          alert(`No se encontró ${target.handle.name}: se movió, se renombró o se borró. Tus cambios siguen aquí: guarda otra vez para elegir dónde.`);
          return;
        }
        if (result.status !== 'saved') {
          alert(`No se pudo guardar en ${target.handle.name}: el navegador no tiene permiso para escribir en él. Inténtalo de nuevo y acepta el permiso, o usa Archivo → Guardar como…`);
          return;
        }
        target = result.link;
        void rememberLink(open.id, target);
      } else {
        downloadJson(file);
      }
    } catch {
      // For example a full disk or a file in use: a download keeps the work safe.
      downloadJson(file);
      alert('No se pudo escribir en el archivo, así que se descargó una copia en tu carpeta de descargas.');
      target = null;
    } finally {
      saving.current = false;
    }
    const key = diagramHash(file);
    if (project.current !== open) {
      // Another tab was shown meanwhile.
      const waiting = parked.current.get(open.id);
      if (!waiting) return;
      waiting.savedKey = key;
      if (target) waiting.link = Promise.resolve(target);
      setTabs((list) => list.map((t) => (t.id === open.id ? { ...t, unsaved: waiting.fileKey !== key } : t)));
      return;
    }
    if (target) attachFile(Promise.resolve(target));
    setNotice({ text: target ? `✓ Guardado en ${target.handle.name}` : '✓ Copia descargada' });
    setSavedKey(key);
    setFileKey(key); // anything edited while saving is noticed by the next autosave
  };

  const restore = useCallback(
    (snapshot: Snapshot) => {
      // Keeping the measured sizes avoids the lines blinking until the elements are measured again.
      setNodes((nds) => {
        const measured = new Map(nds.map((n) => [n.id, n.measured]));
        return snapshot.nodes.map((n) => (measured.get(n.id) ? { ...n, measured: measured.get(n.id) } : n));
      });
      setEdges(snapshot.edges);
      if (snapshot.style) setStyle(snapshot.style);
    },
    [setNodes, setEdges],
  );
  const history = useHistory(nodes, edges, restore, style, organizing !== null);
  const { checkpoint } = history;

  const tables = useMemo(() => nodes.filter(isTable), [nodes]);
  const dialect = style.dialect ?? 'oracle';
  const legend = useMemo(() => legendItems(nodes), [nodes]);
  // Recomputed when tables move or are measured, so parallel lines never sit on top of each other.
  const lanes = useMemo(() => relationLanes(nodes, edges, getInternalNode), [nodes, edges, getInternalNode]);
  // Pointing at a table (or a line), or selecting tables, highlights their lines and fades the rest.
  const [hovered, setHovered] = useState<{ node?: string; edge?: string } | null>(null);
  const displayEdges = useMemo(() => {
    const focusNodes = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
    if (hovered?.node) focusNodes.add(hovered.node);
    const focusEdge = hovered?.edge;
    if (!focusNodes.size && !focusEdge) return edges;
    return edges.map((e) => {
      const related = e.id === focusEdge || e.selected || focusNodes.has(e.source) || focusNodes.has(e.target);
      return { ...e, className: related ? 'related' : 'faded', zIndex: related ? 1 : 0 };
    });
  }, [edges, nodes, hovered]);
  const relationLook = useMemo(
    () => ({ notation: style.relationNotation ?? 'crow', showCardinality: style.showCardinality !== false }),
    [style.relationNotation, style.showCardinality],
  );
  const relations = useMemo(() => edges.filter(isRelation), [edges]);
  const selectedNode = nodes.find((n) => n.selected);
  const selectedEdge = selectedNode ? undefined : edges.find((e) => e.selected);
  const names = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, elementName(n)])), [nodes]);

  const onConnect = useCallback(
    (params: Connection) => {
      const sourceColumn = columnIdFromHandle(params.sourceHandle);
      const targetColumn = columnIdFromHandle(params.targetHandle);
      if (params.source === params.target && (params.sourceHandle === params.targetHandle || (sourceColumn && sourceColumn === targetColumn))) return;
      checkpoint();
      const all = getNodes();
      const source = all.find((n) => n.id === params.source);
      const target = all.find((n) => n.id === params.target);
      if (!source || !target) return;

      if (source.type === 'table' && target.type === 'table') {
        const from = source.data.columns.find((c) => c.id === sourceColumn);
        const to = target.data.columns.find((c) => c.id === targetColumn);
        if (!from || !to) return;
        // One relation per pair of columns, whichever side or direction it was drawn from.
        const pair = pairKey(from.id, to.id);
        const exists = getEdges().some(
          (e) => isRelation(e) && pairKey(columnIdFromHandle(e.sourceHandle), columnIdFromHandle(e.targetHandle)) === pair,
        );
        if (exists) return;
        // The "many" side is the table that holds the foreign key, even when the line was drawn from it.
        const reversed = parentSide(from, to, 'one', 'many') === 'target';
        const data: RelationData = { sourceCard: reversed ? 'many' : 'one', targetCard: reversed ? 'one' : 'many', label: '' };
        setEdges((eds) => addEdge<AppEdge>({ ...params, id: newId('e'), type: 'relation', data }, eds));
        return;
      }
      if (source.type === 'lifeline' && target.type === 'lifeline') {
        const message: MessageEdge = {
          ...params,
          id: newId('m'),
          type: 'message',
          data: { label: 'mensaje()', kind: 'sync', y: nextMessageY(all, getEdges()) },
        };
        const nextEdges = [...getEdges(), message];
        setEdges(nextEdges);
        setNodes((nds) => growLifelines(nds, nextEdges));
        return;
      }
      // Lines to a note are dashed; otherwise the kind's usual line.
      const isNote = (n: AppNode) => n.type === 'shape' && n.data.shape === 'note';
      const presets = LINK_PRESETS[kind];
      const data: LinkData = (isNote(source) || isNote(target)
        ? presets.find((p) => p.name === 'Línea de nota')
        : presets[0])?.data ?? presets[0].data;
      // The first two lines leaving a decision are labeled Yes and No (editable afterwards).
      let label = data.label;
      if (source.type === 'shape' && (source.data.shape === 'decision' || source.data.shape === 'gateway') && YES_NO[kind]) {
        const used = getEdges().filter((e) => e.type === 'link' && e.source === source.id).map((e) => e.data?.label);
        const [yes, no] = YES_NO[kind];
        label = !used.includes(yes) ? yes : !used.includes(no) ? no : '';
      }
      setEdges((eds) => addEdge<AppEdge>({ ...params, id: newId('e'), type: 'link', data: { ...data, label } }, eds));
    },
    [checkpoint, getNodes, getEdges, kind, setEdges, setNodes],
  );

  /**
   * Dropping a new line anywhere on a figure (not only on one of its points) also connects it.
   * The target side is the one facing where the line comes from. Tables still need a column.
   */
  const onConnectEnd = useCallback(
    (_: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid || !('fromNode' in state) || !state.fromNode || !state.fromHandle || !state.to) return;
      const { x, y } = state.to;
      const all = getNodes();
      const target = [...all].reverse().find((n) => {
        if (n.type === 'table' || (n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape))) return false;
        const size = tableSize(n, style.fontSize);
        return x >= n.position.x && x <= n.position.x + size.width && y >= n.position.y && y <= n.position.y + size.height;
      });
      if (!target) return;
      const sourceId = state.fromNode.id;
      if (target.type === 'lifeline') {
        if (target.id === sourceId) addSelfMessage(sourceId);
        else onConnect({ source: sourceId, sourceHandle: state.fromHandle.id ?? 'h', target: target.id, targetHandle: 'h' });
        return;
      }
      if (target.id === sourceId) return;
      const source = all.find((n) => n.id === sourceId);
      const a = source ? tableSize(source, style.fontSize) : { width: 0, height: 0 };
      const b = tableSize(target, style.fontSize);
      const dx = target.position.x + b.width / 2 - ((source?.position.x ?? 0) + a.width / 2);
      const dy = target.position.y + b.height / 2 - ((source?.position.y ?? 0) + a.height / 2);
      const targetHandle =
        Math.abs(dx) / (a.width + b.width) >= Math.abs(dy) / (a.height + b.height) ? (dx >= 0 ? 'l' : 'r') : dy >= 0 ? 't' : 'b';
      onConnect({ source: sourceId, sourceHandle: state.fromHandle.id ?? null, target: target.id, targetHandle });
    },
    [getNodes, onConnect, style.fontSize],
  );

  const addAt = useCallback(
    (key: string, position: { x: number; y: number }) => {
      const created = createElement(key, position, nodes.length, style.dialect);
      if (!created) return;
      const currentTheme = themeOf(style);
      const element = currentTheme.id === 'classic' ? created : themeNode(created, currentTheme);
      checkpoint();
      // Center the element on the drop point.
      const size = element.width && element.height ? { width: element.width, height: element.height } : element.type === 'table' ? null : tableSize(element, style.fontSize);
      if (size) element.position = { x: position.x - size.width / 2, y: position.y - size.height / 2 };
      if (element.type === 'lifeline') {
        // Participants share one top line and the same length.
        const others = nodes.filter((n) => n.type === 'lifeline');
        if (others.length) {
          element.position.y = others[0].position.y;
          element.height = Math.max(...others.map((n) => n.height ?? 360));
        } else {
          element.position.y = position.y - 20;
        }
      }
      if (isLane(element)) {
        // A new lane goes under the others and is as wide as they are.
        const lanes = nodes.filter(isLane);
        if (lanes.length) {
          element.position = { x: lanes[0].position.x, y: Math.max(...lanes.map((n) => n.position.y + tableSize(n, style.fontSize).height)) };
          element.width = tableSize(lanes[0], style.fontSize).width;
        }
      }
      const isFrame = element.type === 'shape' && CONTAINER_SHAPES.has(element.data.shape);
      setNodes((nds) => {
        const cleared = nds.map((n) => ({ ...n, selected: false }));
        const added = { ...element, selected: true };
        // Frames go first so they are drawn behind the other elements.
        return isFrame ? [added, ...cleared] : [...cleared, added];
      });
    },
    [checkpoint, nodes, setNodes, style],
  );

  const onDragOver = useCallback((event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: DragEvent) => {
      event.preventDefault();
      const key = event.dataTransfer.getData(DND_MIME);
      if (!PALETTE[kind].some((item) => item.key === key)) return;
      addAt(key, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
    },
    [addAt, kind, screenToFlowPosition],
  );

  /** Adds a topic next to the selected one and opens it for writing. Returns whether there was one. */
  const addTopicTo = (how: 'child' | 'sibling'): boolean => {
    const chosen = nodes.filter((n) => n.selected);
    if (kind !== 'mindmap' || chosen.length !== 1 || !isTopic(chosen[0])) return false;
    const added = addTopic(nodes, edges, chosen[0].id, how, { fontSize: style.fontSize, theme: themeOf(style) });
    if (!added) return false;
    checkpoint();
    openForWriting(added.id);
    setNodes(added.nodes);
    setEdges(added.edges);
    // Out of sight it could not be written.
    const node = added.nodes.find((n) => n.id === added.id)!;
    const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
    const corner = flowToScreenPosition(node.position);
    const [w, h] = [node.width! * getZoom(), node.height! * getZoom()];
    if (pane && (corner.x < pane.left || corner.y < pane.top || corner.x + w > pane.right || corner.y + h > pane.bottom)) {
      setCenter(node.position.x + node.width! / 2, node.position.y + node.height! / 2, { zoom: getZoom(), duration: 200 });
    }
    return true;
  };

  const addInCenter = (key: string) => {
    if (key === 'topic' && addTopicTo('child')) return;
    const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
    const center = pane ? { x: pane.left + pane.width / 2, y: pane.top + pane.height / 2 } : { x: 0, y: 0 };
    const position = screenToFlowPosition(center);
    // Tables are placed by their top-left corner.
    addAt(key, key === 'table' ? { x: position.x - 100, y: position.y - 60 } : position);
  };

  const updateTable = (id: string, patch: Partial<TableData>) =>
    setNodes((nds) => nds.map((n) => (n.id === id && n.type === 'table' ? { ...n, data: { ...n.data, ...patch } } : n)));

  const updateElement = (id: string, patch: Partial<ShapeData & ClassData & LifelineData & DataTableData & GanttData>) =>
    setNodes((nds) => nds.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...patch } } as AppNode) : n)));

  // Functional update so quick successive edits to different columns never overwrite each other.
  const updateColumn = (tableId: string, columnId: string, patch: Partial<Column>) =>
    setNodes((nds) =>
      nds.map((n) =>
        n.id === tableId && n.type === 'table'
          ? {
              ...n,
              data: { ...n.data, columns: n.data.columns.map((c) => (c.id === columnId ? { ...c, ...patch } : c)) },
            }
          : n,
      ),
    );

  const removeColumnEdges = (tableId: string, columnId: string) =>
    setEdges((eds) =>
      eds.filter(
        (e) =>
          !(e.source === tableId && e.sourceHandle?.startsWith(`${columnId}-`)) &&
          !(e.target === tableId && e.targetHandle?.startsWith(`${columnId}-`)),
      ),
    );

  const updateRelation = (id: string, patch: Partial<RelationData>) =>
    setEdges((eds) => {
      const group = eds.find((e) => e.id === id && isRelation(e))?.data;
      const fkGroup = group && 'fkGroup' in group ? group.fkGroup : undefined;
      // Name and ON DELETE belong to the whole (possibly composite) foreign key.
      const shared: Partial<RelationData> = {};
      if ('constraintName' in patch) shared.constraintName = patch.constraintName;
      if ('onDelete' in patch) shared.onDelete = patch.onDelete;
      return eds.map((e) => {
        if (!isRelation(e)) return e;
        const base = { sourceCard: 'one' as const, targetCard: 'many' as const, label: '', ...e.data };
        if (e.id === id) return { ...e, data: { ...base, ...patch } };
        if (fkGroup && e.data?.fkGroup === fkGroup && Object.keys(shared).length) return { ...e, data: { ...base, ...shared } };
        return e;
      });
    });

  const updateLink = (id: string, patch: Partial<LinkData>) =>
    setEdges((eds) => eds.map((e) => (e.id === id && e.type === 'link' && e.data ? { ...e, data: { ...e.data, ...patch } } : e)));

  const updateMessage = (id: string, patch: Partial<MessageData>) => {
    const next = getEdges().map((e) => (e.id === id && isMessage(e) && e.data ? { ...e, data: { ...e.data, ...patch } } : e));
    setEdges(next);
    if ('y' in patch) setNodes((nds) => growLifelines(nds, next));
  };

  /** Swaps a message's height with the one just above or below it. */
  const moveMessage = (id: string, delta: -1 | 1) => {
    const messages = getEdges()
      .filter(isMessage)
      .sort((a, b) => (a.data?.y ?? 0) - (b.data?.y ?? 0));
    const index = messages.findIndex((m) => m.id === id);
    const other = messages[index + delta];
    if (index < 0 || !other) return;
    const y1 = messages[index].data?.y ?? 0;
    const y2 = other.data?.y ?? 0;
    setEdges((eds) =>
      eds.map((e) => {
        if (!isMessage(e) || !e.data) return e;
        if (e.id === id) return { ...e, data: { ...e.data, y: y2 } };
        if (e.id === other.id) return { ...e, data: { ...e.data, y: y1 } };
        return e;
      }),
    );
  };

  const reverseMessage = (id: string) =>
    setEdges((eds) =>
      eds.map((e) =>
        e.id === id ? { ...e, source: e.target, target: e.source, sourceHandle: e.targetHandle, targetHandle: e.sourceHandle } : e,
      ),
    );

  const addSelfMessage = (lifelineId: string) => {
    const message: MessageEdge = {
      id: newId('m'),
      type: 'message',
      source: lifelineId,
      sourceHandle: 'h',
      target: lifelineId,
      targetHandle: 'h',
      data: { label: 'mensaje()', kind: 'sync', y: nextMessageY(getNodes(), getEdges()) },
    };
    const next = [...getEdges(), message];
    setEdges(next);
    setNodes((nds) => growLifelines(nds, next));
  };

  const deleteSelected = () => {
    checkpoint();
    const removed = new Set(getNodes().filter((n) => n.selected && !isLocked(n)).map((n) => n.id));
    setNodes((nds) => nds.filter((n) => !removed.has(n.id)));
    setEdges((eds) => eds.filter((e) => !e.selected && !removed.has(e.source) && !removed.has(e.target)));
  };


  // Copy/paste uses an internal clipboard (not the system one): it holds diagram elements.
  const clipboard = useRef<Snapshot | null>(null);
  /** The project it was copied from. */
  const copiedFrom = useRef('');
  const pasteCount = useRef(0);

  const copySelection = () => {
    const selected = getNodes().filter((n) => n.selected);
    if (!selected.length) return false;
    const ids = new Set(selected.map((n) => n.id));
    // Lines are copied only when both of their ends are copied.
    const lines = getEdges().filter((e) => ids.has(e.source) && ids.has(e.target));
    clipboard.current = snapshotOf(selected, lines);
    copiedFrom.current = project.current.id;
    pasteCount.current = 0;
    return true;
  };

  const paste = () => {
    const copied = clipboard.current;
    if (!copied) return;
    checkpoint();
    const pane = document.querySelector('.react-flow')?.getBoundingClientRect();
    if (copiedFrom.current !== project.current.id && pane) {
      // Copied in another tab: those coordinates may be out of sight here, so it goes to the middle of the view.
      const center = screenToFlowPosition({ x: pane.left + pane.width / 2, y: pane.top + pane.height / 2 });
      const box = copied.nodes.map((n) => ({ ...n.position, ...tableSize(n, style.fontSize) }));
      const middle = (low: number[], high: number[]) => (Math.min(...low) + Math.max(...high)) / 2;
      const dx = center.x - middle(box.map((b) => b.x), box.map((b) => b.x + b.width));
      const dy = center.y - middle(box.map((b) => b.y), box.map((b) => b.y + b.height));
      copied.nodes = copied.nodes.map((n) => ({ ...n, position: { x: n.position.x + dx, y: n.position.y + (n.type === 'lifeline' ? 0 : dy) } }));
      copiedFrom.current = project.current.id;
      pasteCount.current = -1;
    }
    pasteCount.current += 1;
    const shift = 30 * pasteCount.current;
    const ids = new Map<string, string>();
    const prefix: Record<string, string> = { table: 't', shape: 's', umlClass: 'k', lifeline: 'l', dataTable: 'd' };
    const ownGroups = new Map<string, string>();
    const pasted: AppNode[] = copied.nodes.map((n): AppNode => {
      const id = newId(prefix[n.type ?? 'shape'] ?? 'n');
      ids.set(n.id, id);
      // Sequence participants keep their top line and move only sideways.
      const offset = n.type === 'lifeline' ? { x: 170 * pasteCount.current, y: 0 } : { x: shift, y: shift };
      const copy = structuredClone(n);
      const group = copy.data.format?.group;
      if (group && !ownGroups.has(group)) ownGroups.set(group, newId('g'));
      return { ...(group ? withFormat(copy, { group: ownGroups.get(group) }) : copy), id, selected: true, position: { x: n.position.x + offset.x, y: n.position.y + offset.y } };
    });
    // A composite foreign key stays one group, under a new name.
    const groups = new Map<string, string>();
    const pastedEdges: AppEdge[] = copied.edges.map((e) => {
      const data = structuredClone(e.data) as AppEdge['data'];
      if (data && 'fkGroup' in data && data.fkGroup) {
        if (!groups.has(data.fkGroup)) groups.set(data.fkGroup, newId('fk'));
        data.fkGroup = groups.get(data.fkGroup);
      }
      return { ...e, id: newId('e'), source: ids.get(e.source)!, target: ids.get(e.target)!, data, selected: true } as AppEdge;
    });
    const isFrame = (n: AppNode) => n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape);
    setNodes((nds) => {
      const cleared = nds.map((n) => ({ ...n, selected: false }));
      // Frames go first so they stay behind the other elements.
      return [...pasted.filter(isFrame), ...cleared, ...pasted.filter((n) => !isFrame(n))];
    });
    setEdges((eds) => [...eds.map((e) => ({ ...e, selected: false })), ...pastedEdges]);
  };

  /** Copies and pastes the selection in one step, keeping what was on the clipboard. */
  const duplicate = () => {
    const kept = clipboard.current;
    const keptCount = pasteCount.current;
    if (copySelection()) paste();
    clipboard.current = kept;
    pasteCount.current = keptCount;
  };

  const selectAll = () => {
    setNodes((nds) => nds.map((n) => ({ ...n, selected: true })));
    setEdges((eds) => eds.map((e) => ({ ...e, selected: true })));
  };

  /** Moves the selected elements above (or below) the others. */
  const restack = (to: Stack) => {
    checkpoint();
    setNodes((nds) => {
      const picked = nds.filter((n) => n.selected);
      const rest = nds.filter((n) => !n.selected);
      if (to === 'front') return [...rest, ...picked];
      if (to === 'back') return [...picked, ...rest];
      // One place up or down, each one past its neighbor that is not selected.
      const next = to === 'forward' ? [...nds].reverse() : [...nds];
      for (let i = 1; i < next.length; i++) if (next[i].selected && !next[i - 1].selected) [next[i - 1], next[i]] = [next[i], next[i - 1]];
      return to === 'forward' ? next.reverse() : next;
    });
  };

  const align = (how: Align) => {
    const picked = getNodes().filter((n) => n.selected);
    if (picked.length < 2) return;
    checkpoint();
    const box = picked.map((n) => ({ n, ...tableSize(n, style.fontSize) }));
    const left = Math.min(...box.map((b) => b.n.position.x));
    const right = Math.max(...box.map((b) => b.n.position.x + b.width));
    const top = Math.min(...box.map((b) => b.n.position.y));
    const bottom = Math.max(...box.map((b) => b.n.position.y + b.height));
    const moved = new Map(
      box.map(({ n, width, height }) => {
        const { x, y } = n.position;
        const pos =
          how === 'left' ? { x: left, y }
          : how === 'center' ? { x: (left + right) / 2 - width / 2, y }
          : how === 'right' ? { x: right - width, y }
          : how === 'top' ? { x, y: top }
          : how === 'middle' ? { x, y: (top + bottom) / 2 - height / 2 }
          : { x, y: bottom - height };
        return [n.id, isLocked(n) ? n.position : pos];
      }),
    );
    setNodes((nds) => nds.map((n) => (moved.has(n.id) ? { ...n, position: moved.get(n.id)! } : n)));
  };

  /** Spreads 3 or more selected elements with equal gaps between them. */
  const distribute = (axis: 'x' | 'y') => {
    const picked = getNodes().filter((n) => n.selected);
    if (picked.length < 3) return;
    checkpoint();
    const dim = axis === 'x' ? 'width' : 'height';
    const box = picked
      .map((n) => ({ n, size: tableSize(n, style.fontSize)[dim] }))
      .sort((a, b) => a.n.position[axis] - b.n.position[axis]);
    const start = box[0].n.position[axis];
    const end = box[box.length - 1].n.position[axis] + box[box.length - 1].size;
    const gap = (end - start - box.reduce((sum, b) => sum + b.size, 0)) / (box.length - 1);
    const moved = new Map<string, number>();
    let cursor = start;
    for (const b of box) {
      if (!isLocked(b.n)) moved.set(b.n.id, cursor);
      cursor += b.size + gap;
    }
    setNodes((nds) =>
      nds.map((n) => (moved.has(n.id) ? { ...n, position: { ...n.position, [axis]: moved.get(n.id)! } } : n)),
    );
  };

  /* ---------- Right panel: changes to everything that is selected ---------- */

  const [tab, setTab] = useState<InspectorTab>(() => {
    const last = readSetting(TAB_KEY);
    return last === 'style' || last === 'arrange' ? last : 'text';
  });
  const [copiedStyle, setCopiedStyle] = useState<CopiedStyle | null>(null);
  const [copiedSize, setCopiedSize] = useState<{ width: number; height: number } | null>(null);
  const changeSelected = (change: (n: AppNode) => AppNode) => setNodes((nds) => nds.map((n) => (n.selected ? change(n) : n)));
  const sizeOf = (n: AppNode) => tableSize(n, style.fontSize);

  /** Moves or resizes the selected elements, except the locked ones. */
  const setGeometry = (patch: { x?: number; y?: number; width?: number; height?: number }) => {
    const moved = new Set<string>();
    const next = nodes.map((n): AppNode => {
      // Sequence participants share their top line.
      const y = n.type === 'lifeline' && patch.y !== undefined && nodes.some((o) => o.selected && o.type === 'lifeline') ? patch.y : undefined;
      if ((!n.selected && y === undefined) || isLocked(n)) return n;
      moved.add(n.id);
      if (!n.selected) return { ...n, position: { ...n.position, y: y! } };
      const position = { x: patch.x ?? n.position.x, y: patch.y ?? n.position.y };
      if (patch.width === undefined && patch.height === undefined) return { ...n, position };
      if (n.type === 'table' || n.type === 'umlClass') return patch.width === undefined ? n : withFormat(n, { minWidth: patch.width });
      if (n.type === 'dataTable' || n.type === 'gantt') return n;
      const { width: w, height: h } = sizeOf(n);
      let { width = w, height = h } = patch;
      if (n.data.format?.keepRatio && (patch.width === undefined || patch.height === undefined)) {
        if (patch.width === undefined) width = Math.round((height * w) / h);
        else height = Math.round((width * h) / w);
      }
      return { ...n, position, width, height };
    });
    checkpoint();
    setNodes(next);
    setEdges((eds) => routeLinks(next, orientEdges(next, eds, style.fontSize), style.fontSize, moved));
  };
  const snapSelected = () => {
    checkpoint();
    changeSelected((n) => (isLocked(n) ? n : { ...n, position: { x: Math.round(n.position.x / GRID) * GRID, y: n.type === 'lifeline' ? n.position.y : Math.round(n.position.y / GRID) * GRID } }));
  };
  const selectedNodes = nodes.filter((n) => n.selected);
  const formatTools: FormatTools = {
    tab,
    onTab: (next) => {
      setTab(next);
      writeSetting(TAB_KEY, next);
    },
    selected: selectedNodes,
    sizeOf,
    fontSize: style.fontSize,
    shadowed: !!style.shadow,
    onFormat: (patch) => changeSelected((n) => withFormat(n, patch)),
    onStyle: (patch) => changeSelected((n) => patchStyle(n, patch)),
    onGeometry: setGeometry,
    onStack: restack,
    onAlign: align,
    onDistribute: distribute,
    onSnap: snapSelected,
    onGroup: () => {
      checkpoint();
      const group = newId('g');
      changeSelected((n) => withFormat(n, { group }));
    },
    onUngroup: () => {
      checkpoint();
      changeSelected((n) => withFormat(n, { group: undefined }));
    },
    onCopyStyle: () => {
      if (!selectedNodes[0]) return;
      setCopiedStyle(styleOf(selectedNodes[0]));
      setNotice({ text: '✓ Estilo copiado: selecciona otro elemento y usa Pegar estilo' });
    },
    onPasteStyle: copiedStyle
      ? () => {
          checkpoint();
          changeSelected((n) => applyStyle(n, copiedStyle));
        }
      : undefined,
    onResetStyle: () => {
      checkpoint();
      changeSelected((n) => resetStyle(n, themeOf(style)));
    },
    onCopySize: () => {
      if (!selectedNodes[0]) return;
      setCopiedSize(sizeOf(selectedNodes[0]));
      setNotice({ text: '✓ Tamaño copiado: selecciona otro elemento y usa Pegar tamaño' });
    },
    onPasteSize: copiedSize ? () => setGeometry({ width: Math.round(copiedSize.width), height: Math.round(copiedSize.height) }) : undefined,
    onDelete: deleteSelected,
  };

  /** Pressing one element of a group selects the whole group, before a drag starts. */
  const selectGroup = (event: React.PointerEvent) => {
    if (event.button !== 0 || event.shiftKey || event.ctrlKey || event.metaKey) return;
    const id = (event.target as Element).closest?.('.react-flow__node')?.getAttribute('data-id');
    const pressed = nodes.find((n) => n.id === id);
    if (!pressed?.data.format?.group || pressed.selected) return;
    const ids = withGroups(nodes, new Set([pressed.id]));
    setNodes((nds) => nds.map((n) => (!!n.selected === ids.has(n.id) ? n : { ...n, selected: ids.has(n.id) })));
    setEdges((eds) => eds.map((e) => (e.selected ? { ...e, selected: false } : e)));
  };
  /** The box drawn with Shift may touch only a part of a group. */
  const completeGroups = () =>
    setNodes((nds) => {
      const ids = withGroups(nds, new Set(nds.filter((n) => n.selected).map((n) => n.id)));
      return nds.map((n) => (ids.has(n.id) && !n.selected ? { ...n, selected: true } : n));
    });
  const shownNodes = useMemo(() => nodes.map(displayNode), [nodes]);

  const fit = () => fitView({ duration: 300, maxZoom: 1.5 });

  const openSearch = () => {
    setSearching(true);
    // Already open: select the text to type a new search.
    const input = document.querySelector<HTMLInputElement>('.search-box input');
    input?.focus();
    input?.select();
  };
  const closeSearch = useCallback(() => setSearching(false), []);
  /** Selects the element, centers it (or its column) and flashes what was found. */
  const goToHit = (hit: Hit) => {
    const node = getNodes().find((n) => n.id === hit.nodeId);
    if (!node) return;
    setNodes((nds) => nds.map((n) => (!!n.selected === (n.id === hit.nodeId) ? n : { ...n, selected: n.id === hit.nodeId })));
    setEdges((eds) => eds.map((e) => (e.selected ? { ...e, selected: false } : e)));
    const size = tableSize(node, style.fontSize);
    const zoom = Math.min(1.5, Math.max(0.8, getZoom()));
    const element = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(node.id)}"]`);
    const row = hit.columnId ? element?.querySelector(`[data-handleid="${CSS.escape(hit.columnId)}-l"]`)?.closest<HTMLElement>('.er-col') : null;
    let y = node.position.y + size.height / 2;
    if (row && element) {
      const [r, box] = [row.getBoundingClientRect(), element.getBoundingClientRect()];
      y = node.position.y + (r.top + r.height / 2 - box.top) / getZoom();
    }
    setCenter(node.position.x + size.width / 2, y, { zoom, duration: 300 });
    (row ?? element)?.animate([{ boxShadow: 'inset 0 0 0 100px rgba(250, 204, 21, 0.55)' }, { boxShadow: 'inset 0 0 0 100px rgba(250, 204, 21, 0)' }], { duration: 1600, easing: 'ease-in' });
  };

  // Keyboard shortcuts. While typing in a field the browser's own undo/copy/paste apply instead.
  const actions = {
    undo: history.undo,
    redo: history.redo,
    copySelection,
    paste,
    deleteSelected,
    duplicate,
    selectAll,
    save: () => saveFile(),
    saveAs: () => saveFile(true),
    open: openFile,
    find: openSearch,
    fit,
    goToTab: (index: number) => {
      const tab = tabs[index];
      // Leaving the field first keeps what was being typed.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (tab) setTimeout(() => shortcuts.current.activate(tab.id));
    },
    activate: (id: string) => activate(id),
    addTopic: addTopicTo,
  };
  const shortcuts = useRef(actions);
  shortcuts.current = actions;
  const dialogOpen = showDdl || showMermaid || comparing !== null || showImport || showNew || showShortcuts || showRecent || showImage || editingTable !== null || editingPlan !== null || editingTheme !== null || exporting !== null || organizing !== null;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const actions = shortcuts.current;
      const digit = event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && /^Digit([1-9])$/.exec(event.code);
      if (digit && !dialogOpen) {
        event.preventDefault();
        actions.goToTab(Number(digit[1]) - 1);
        return;
      }
      // Mind map: Tab adds a topic under the selected one, and Enter beside it. Only from the canvas, so Tab still walks through the panels.
      if ((event.key === 'Tab' || event.key === 'Enter') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !dialogOpen) {
        const from = event.target instanceof Element ? event.target : document.activeElement;
        const onCanvas = !from || from === document.body || (from.closest('.react-flow') && !from.closest('input, textarea, button, a, [contenteditable="true"]'));
        if (onCanvas && actions.addTopic(event.key === 'Tab' ? 'child' : 'sibling')) event.preventDefault();
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (dialogOpen) {
        if (key === 's') event.preventDefault(); // not the browser's "save page"
        return;
      }
      // Ctrl+S saves even while typing (instead of the browser's "save page").
      if (key === 's') {
        event.preventDefault();
        if (event.shiftKey) actions.saveAs();
        else actions.save();
        return;
      }
      if (key === 'f' && !event.shiftKey) {
        event.preventDefault(); // the browser's own search does not move the canvas
        actions.find();
        return;
      }
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (key === 'z' && !event.shiftKey) actions.undo();
      else if (key === 'y' || (key === 'z' && event.shiftKey)) actions.redo();
      else if (key === 'c') actions.copySelection();
      else if (key === 'x') {
        if (actions.copySelection()) actions.deleteSelected();
      } else if (key === 'v') actions.paste();
      else if (key === 'd') actions.duplicate();
      else if (key === 'a') actions.selectAll();
      else if (key === 'o') actions.open();
      else if (key === 'h' && event.shiftKey) actions.fit();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogOpen]);

  // Double-clicking a line edits its label in place.
  const [labelEditor, setLabelEditor] = useState<{ id: string; value: string; x: number; y: number } | null>(null);
  const onEdgeDoubleClick = useCallback((event: React.MouseEvent, edge: AppEdge) => {
    const canvas = (event.currentTarget as HTMLElement).closest('.canvas')?.getBoundingClientRect();
    if (!canvas) return;
    setLabelEditor({ id: edge.id, value: edge.data?.label ?? '', x: event.clientX - canvas.left, y: event.clientY - canvas.top });
  }, []);
  const commitLabel = () => {
    if (!labelEditor) return;
    const { id, value } = labelEditor;
    setLabelEditor(null);
    checkpoint();
    setEdges((eds) =>
      eds.map((e) => (e.id === id && e.data ? ({ ...e, data: { ...e.data, label: value } } as AppEdge) : e)),
    );
  };

  /** Puts the diagram on the canvas aside, as it is, to show another one. */
  const park = () => {
    persist(); // its last changes
    // From the ref: opening several files in a row, the values of this render are those of the first one.
    const { name, kind, nodes, edges, style, savedKey, fitPending } = latest.current;
    const open = project.current;
    const file = toDiagramFile(name, kind, nodes, edges, style);
    const key = diagramHash(file);
    parked.current.set(open.id, {
      project: open,
      name,
      kind,
      // Without the measured sizes: its elements are measured again when they are drawn again.
      nodes: nodes.map(({ measured: _, ...n }) => n as AppNode),
      edges,
      style,
      savedKey,
      fileKey: key,
      link: link.current,
      viewport: fitPending ? undefined : getViewport(),
      history: history.take(),
    });
    const tab: Tab = { id: open.id, name, kind, unsaved: savedKey !== key && nodes.length > 0, file: open.untouched === null ? undefined : file };
    setTabs((list) => list.map((t) => (t.id === open.id ? tab : t)));
  };

  // In one go: a timer (autosave, history) must never find the new project with the old content.
  const show = (next: OpenDiagram) =>
    flushSync(() => {
      const { id } = next.project;
      parked.current.delete(id);
      next.project.stored = ''; // so it is what opens the next time
      project.current = next.project;
      history.switchTo(next.history);
      setActiveId(id);
      setTabs((list) => (list.some((t) => t.id === id) ? list : [...list, { id, name: next.name, kind: next.kind, unsaved: false }]));
      setSavedKey(next.savedKey);
      setFileKey(next.fileKey);
      setNotice(null);
      setSearching(false);
      attachFile(next.link);
      setKind(next.kind);
      setNodes(next.nodes);
      setEdges(next.edges);
      setStyle(next.style);
      setName(next.name);
      setHovered(null);
      setLabelEditor(null);
      setFitPending(!next.viewport);
      if (next.viewport) setViewport(next.viewport);
    });

  /** Opens a diagram in a tab of its own. Without `from` it starts a new project. */
  const loadDiagram = (file: DiagramFile, from?: Pick<Project, 'id' | 'savedHash'>, { untouched = false, filed = false } = {}) => {
    park();
    const key = diagramHash(file);
    // A diagram just opened or created has nothing unsaved yet.
    const savedKey = from?.savedHash ?? key;
    show({
      project: { id: from?.id ?? newId('p'), stored: '', filed: filed ? `${key}|${savedKey}` : '', untouched: untouched ? key : null },
      name: file.name,
      kind: file.kind ?? 'er',
      nodes: file.nodes,
      edges: file.edges,
      style: file.style,
      savedKey,
      fileKey: key,
      link: from ? recallLink(from.id) : Promise.resolve(null),
    });
  };

  /** Shows the diagram of a tab. Returns false when it no longer exists. */
  const activate = async (id: string): Promise<boolean> => {
    const waiting = parked.current.get(id);
    if (id === project.current.id) return true;
    if (waiting) {
      park();
      show(waiting);
      return true;
    }
    const tab = tabs.find((t) => t.id === id);
    const before = project.current;
    const saved = await getProject(id).catch(() => null);
    if (project.current !== before) return true; // another tab was chosen meanwhile
    if (saved) loadDiagram(saved.file, { id, savedHash: saved.savedHash }, { filed: true });
    else if (tab?.file) loadDiagram(tab.file, { id, savedHash: null }, { untouched: true });
    else {
      alert(`«${tab?.name ?? ''}» ya no está en este navegador. Si lo guardaste en un archivo, ábrelo con Archivo → Abrir…`);
      setTabs((list) => list.filter((t) => t.id !== id));
      return false;
    }
    return true;
  };

  /** Closes a tab. What was edited stays in the recent projects. */
  const closeTab = async (id: string) => {
    const tab = shownTabs.find((t) => t.id === id);
    const next = neighbor(tabs, id);
    if (!tab || !next) return;
    if (storageFailed && tab.unsaved && !confirm(`Este navegador no está guardando tus cambios. ¿Cerrar «${tab.name}» y perder lo que no guardaste en un archivo?`)) return;
    if (id === project.current.id && !(await activate(next.id))) return;
    if (id === project.current.id) return;
    const waiting = parked.current.get(id);
    parked.current.delete(id);
    setTabs((list) => list.filter((t) => t.id !== id));
    if (waiting ? waiting.project.untouched === null : !tab.file) setNotice({ text: `«${tab.name}» sigue en Proyectos recientes` });
  };

  /** Adds tables to the diagram (or replaces its content), arranged and in the current theme. */
  const onImport = (result: { nodes: AppNode[]; edges: AppEdge[] } & Partial<Pick<ImportResult, 'updated'>>, mode: ImportOptions['mode'], writtenFor?: Dialect) => {
    checkpoint();
    if (writtenFor && writtenFor !== dialect) setStyle((s) => ({ ...s, dialect: writtenFor }));
    let imported = layoutTables(result.nodes, result.edges, style.fontSize);
    if (theme.id !== 'classic') imported = imported.map((n) => themeNode(n, theme));
    if (mode === 'add' && nodes.length) {
      // Place the imported block to the right of the existing diagram.
      const right = Math.max(...nodes.map((n) => n.position.x + tableSize(n, style.fontSize).width));
      const top = Math.min(...nodes.map((n) => n.position.y));
      imported = imported.map((n) => ({ ...n, position: { x: n.position.x + right + 160, y: n.position.y + top } }));
    }
    const changed = new Map(result.updated?.map((n) => [n.id, n]));
    const allNodes: AppNode[] = mode === 'add' ? [...nodes.map((n) => ({ ...(changed.get(n.id) ?? n), selected: false })), ...imported] : imported;
    const allEdges: AppEdge[] = mode === 'add' ? [...edges, ...result.edges] : result.edges;
    setNodes(allNodes);
    setEdges(orientEdges(allNodes, allEdges, style.fontSize));
    setShowImport(false);
    setFitPending(true);
  };

  /** Writes the types and default values of every table for another database. */
  const changeDialect = (next: Dialect) => {
    checkpoint();
    const converted = convertTables(tables, relations, dialect, next);
    const byId = new Map<string, AppNode>(converted.nodes.map((n) => [n.id, n]));
    setNodes((nds) => nds.map((n) => byId.get(n.id) ?? n));
    setStyle((s) => ({ ...s, dialect: next }));
    if (converted.warnings.length) alert(`Revisa estos campos:\n\n${converted.warnings.slice(0, 15).join('\n')}${converted.warnings.length > 15 ? `\n… y ${converted.warnings.length - 15} más` : ''}`);
  };

  /** Opens each diagram in a tab of its own; the first one stays in front. */
  const openAll = (files: DiagramFile[]) => {
    const names = [...shownTabs];
    const named = files.map((file) => {
      const free = { ...file, name: freeName(file.name, names) };
      names.push({ ...names[0], name: free.name });
      return free;
    });
    let first = '';
    for (const file of named) {
      loadDiagram(file);
      first ||= project.current.id;
    }
    void activate(first);
  };
  const onMermaidRead = (files: DiagramFile[]) => {
    setShowMermaid(false);
    openAll(files);
  };

  const onImageRead = (file: DiagramFile, mode: 'new' | 'add') => {
    setShowImage(false);
    if (mode === 'add' && file.kind === 'tables') onImport({ nodes: file.nodes, edges: [] }, 'add');
    else if (mode === 'add') onImport({ nodes: file.nodes.filter(isTable), edges: file.edges.filter(isRelation) }, 'add');
    else loadDiagram(file);
  };

  /** Opens the editor ready to paste a table from another program. */
  const importTable = () => setEditingTable({ data: themeNode(newDataTable({ x: 0, y: 0 }), theme).data });
  const onTableSaved = (data: DataTableData) => {
    const id = editingTable?.id;
    setEditingTable(null);
    if (!id) {
      onImport({ nodes: [newDataTable({ x: 0, y: 0 }, data)], edges: [] }, 'add');
      return;
    }
    checkpoint();
    setNodes((nds) => nds.map((n) => (n.id === id && n.type === 'dataTable' ? { ...n, data } : n)));
  };

  const onPlanSaved = (data: GanttData) => {
    const id = editingPlan?.id;
    setEditingPlan(null);
    checkpoint();
    setNodes((nds) => nds.map((n) => (n.id === id && n.type === 'gantt' ? { ...n, data } : n)));
  };

  const onOrganize = () => {
    if (!nodes.length) return;
    checkpoint();
    setHovered(null);
    setOrganizing({ nodes, edges });
  };
  const onOrganizePreview = (previewNodes: AppNode[], previewEdges: AppEdge[]) => {
    const fixed = new Map(nodes.filter(isLocked).map((n) => [n.id, n.position]));
    setNodes(fixed.size ? previewNodes.map((n) => (fixed.has(n.id) ? { ...n, position: fixed.get(n.id)! } : n)) : previewNodes);
    setEdges(previewEdges);
    setFitPending(true);
  };
  const cancelOrganize = useCallback(() => {
    if (!organizing) return;
    setNodes(organizing.nodes);
    setEdges(organizing.edges);
    setOrganizing(null);
    setFitPending(true);
  }, [organizing, setNodes, setEdges]);
  const acceptOrganize = () => {
    setOrganizing(null);
    setFitPending(true);
  };

  /** Shrinks or opens the selected tables, or all of them when none is selected. */
  const setCollapsed = (collapsed: boolean) => {
    checkpoint();
    const some = tables.some((t) => t.selected);
    setNodes((nds) => nds.map((n) => (n.type === 'table' && (n.selected || !some) ? { ...n, data: { ...n.data, collapsed } } : n)));
  };

  const applyTheme = (next: Theme) => {
    checkpoint();
    setStyle((s) => ({ ...s, ...themeStyle(next) }));
    setNodes((nds) => nds.map((n) => themeNode(n, next)));
  };

  // A file may come with a theme that is not in this browser yet: it is listed too, so it can be saved.
  const listedThemes = useMemo(
    () => (style.customTheme && !myThemes.some((t) => t.id === style.customTheme!.id) ? [...myThemes, style.customTheme] : myThemes),
    [myThemes, style.customTheme],
  );
  /** A theme that looks like the diagram now, or like one of its tables. */
  const newTheme = (data?: TableData | DataTableData) => {
    const used = new Set(listedThemes.map((t) => t.label));
    let n = 1;
    while (used.has(`Mi tema ${n}`)) n++;
    // Without a table in particular, the first one tells how tables look here.
    const first = nodes.find((node) => node.type === 'dataTable' || (node.type === 'table' && !node.data.external));
    const table = data ?? (first?.type === 'table' || first?.type === 'dataTable' ? first.data : undefined);
    setEditingTheme({ theme: themeFrom(`Mi tema ${n}`, style, table && { data: table }), isNew: true });
  };
  const saveTheme = (edited: Theme, apply: boolean): string | null => {
    // The same cleaning it gets when it is read back, so the diagram does not look changed after reopening it.
    const next = cleanTheme(edited);
    // Kept as it is, it would be discarded when read back and the theme would be lost.
    if (!next) return 'El color del encabezado no es válido. Elige otro y vuelve a guardar.';
    try {
      setMyThemes(putTheme(next));
    } catch (err) {
      return (err as Error).message;
    }
    setEditingTheme(null);
    if (apply) applyTheme(next);
    setNotice({ text: `✓ Tema «${next.label}» guardado` });
    return null;
  };
  const deleteTheme = (id: string) => {
    try {
      setMyThemes(removeTheme(id));
    } catch (err) {
      alert((err as Error).message);
    }
    setEditingTheme(null);
  };
  const importThemes = async (file: File) => {
    try {
      const { themes, added } = addThemes(parseThemes(await file.text()));
      setMyThemes(themes);
      setNotice({ text: added ? `✓ Temas agregados: ${added}` : 'Esos temas ya estaban en tu lista' });
    } catch (err) {
      alert((err as Error).message);
    }
  };
  /** Copies how one table looks to all the others. */
  const lookToAll = (data: TableData | DataTableData) => {
    checkpoint();
    const { headerColor, headerTextColor, look } = data;
    setNodes((nds) => nds.map((n) => (n.type === 'table' || n.type === 'dataTable' ? ({ ...n, data: { ...n.data, headerColor, headerTextColor, look } } as AppNode) : n)));
  };
  /** Word gets the table on white paper unless its look was chosen by the user. */
  const wordPaint = (data: DataTableData) => {
    const own = themeOf(style);
    return own.custom || data.look ? tablePaint(own.custom ? own : THEMES[0], data) : undefined;
  };

  // Sequence participants share one top line: while dragging, they only move sideways.
  const handleNodesChange = useCallback(
    (changes: NodeChangeset<AppNode>) => {
      for (const change of changes.getByType('replace')) change.item = plainNode(change.item);
      const lifelines = getNodes().filter((n) => n.type === 'lifeline');
      const moves = changes.getByType('position').filter((c) => c.position && lifelines.some((l) => l.id === c.id));
      const anchor = lifelines.find((n) => !moves.some((c) => c.id === n.id));
      if (anchor) {
        for (const change of moves) {
          change.position = { ...change.position!, y: anchor.position.y };
          if (change.positionAbsolute) change.positionAbsolute = { ...change.positionAbsolute, y: anchor.position.y };
        }
      }
      onNodesChange(changes);
    },
    [getNodes, onNodesChange],
  );

  // What is inside an environment, lane or composite state moves with it, and so does the branch of a topic.
  const carried = useRef<{ frame: string; from: XYPosition; inside: Map<string, XYPosition> }[]>([]);
  const lanesTop = useRef(0);
  const onNodeDragStart = useCallback(
    (_: unknown, __: unknown, moved: AppNode[]) => {
      carried.current = [];
      lanesTop.current = Math.min(...getNodes().filter(isLane).map((n) => n.position.y));
      const mind = kind === 'mindmap';
      if (!mind && !NESTED_KINDS.has(kind)) return;
      const all = getNodes();
      const taken = new Set(moved.map((n) => n.id));
      for (const frame of moved) {
        if (mind ? !isTopic(frame) : frame.type !== 'shape' || !CONTAINER_SHAPES.has(frame.data.shape)) continue;
        const ids = mind ? branchOf(frame.id, all, getEdges()) : contentsOf(new Set([frame.id]), all, style.fontSize);
        const inside = new Map(all.filter((n) => ids.has(n.id) && !taken.has(n.id) && !isLocked(n)).map((n) => [n.id, n.position]));
        for (const key of inside.keys()) taken.add(key);
        carried.current.push({ frame: frame.id, from: all.find((n) => n.id === frame.id)!.position, inside });
      }
    },
    [getNodes, getEdges, kind, style.fontSize],
  );
  const onNodeDrag = useCallback(
    (_: unknown, __: unknown, moved: AppNode[]) => {
      if (!carried.current.length) return;
      const places = new Map<string, XYPosition>();
      for (const { frame, from, inside } of carried.current) {
        const now = moved.find((n) => n.id === frame)?.position;
        if (now) for (const [key, at] of inside) places.set(key, { x: at.x + now.x - from.x, y: at.y + now.y - from.y });
      }
      setNodes((nds) => nds.map((n) => (places.has(n.id) ? { ...n, position: places.get(n.id)! } : n)));
    },
    [setNodes],
  );

  // After moving elements, connect their lines on the sides that face each other.
  const onNodeDragStop = useCallback(
    (_: unknown, __: unknown, moved: AppNode[]) => {
      // The drag is over, though it has not been noted in them yet: with that mark nothing goes into the history.
      let all = getNodes().map((n) => (n.dragging ? { ...n, dragging: false } : n));
      const lanes = moved.filter(isLane);
      if (lanes.length) {
        // The lanes stay together: the one that was dropped takes its place among the others.
        const held = new Map(carried.current.flatMap((c) => [...c.inside.keys()].map((key) => [key, c.frame] as const)));
        const others = all.filter((n) => !lanes.some((l) => l.id === n.id));
        const owners = new Map([...laneOwners(others, style.fontSize), ...held]);
        all = stackLanes(all, owners, style.fontSize, others.find(isLane)?.id, others.some(isLane) ? lanesTop.current : undefined);
        setNodes(all);
      }
      const ids = new Set([...moved.map((n) => n.id), ...(lanes.length ? all.map((n) => n.id) : []), ...carried.current.flatMap((c) => [...c.inside.keys()])]);
      setEdges((eds) => routeLinks(all, orientEdges(all, eds, style.fontSize), style.fontSize, ids));
    },
    [getNodes, setEdges, setNodes, style.fontSize],
  );

  const onCreate = (newKind: DiagramKind, withExample: boolean) => {
    setShowNew(false);
    if (newKind === 'er') {
      const sample = sampleDiagram();
      loadDiagram(withExample ? { ...sample, name: freeName(sample.name, shownTabs) } : { ...sample, name: freeName('diagrama', shownTabs), nodes: [], edges: [] }, undefined, { untouched: true });
      return;
    }
    const example = withExample ? sampleElements(newKind) : { nodes: startingNodes(newKind), edges: [] };
    const file: DiagramFile = {
      app: 'er-designer',
      version: 1,
      kind: newKind,
      name: freeName(withExample ? 'ejemplo' : 'diagrama', shownTabs),
      style: DEFAULT_STYLE,
      ...example,
    };
    loadDiagram(file, undefined, { untouched: true });
  };

  const onOpenFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) await openText(() => file.text(), file.name);
  };

  /** Opens a diagram; with `fileLink`, saving will write to that same file. */
  const openText = async (read: () => Promise<string>, fileName: string, fileLink?: FileLink) => {
    try {
      const { files, warnings, own } = await openAny(await read(), fileName);
      if (!own) {
        openAll(files);
        if (warnings.length) alert(`Se abrió, con estas diferencias:\n\n${warnings.slice(0, 12).join('\n')}`);
        return;
      }
      const [opened] = files;
      persist();
      // Opening the same file again continues its project instead of adding another copy to the list.
      const key = diagramHash(opened);
      const known = (await listProjects().catch(() => [])).find((p) => diagramHash(p.file) === key);
      if (known && tabs.some((t) => t.id === known.id) && (await activate(known.id))) {
        setSavedKey(key); // it is the same as the file
      } else loadDiagram(opened, known && { id: known.id, savedHash: key });
      if (fileLink) {
        attachFile(Promise.resolve(fileLink));
        void rememberLink(project.current.id, fileLink);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'No se pudo abrir el archivo.');
    }
  };

  async function openFile() {
    if (!canLinkFiles()) {
      fileInput.current?.click();
      return;
    }
    try {
      const picked = await pickFileToOpen();
      if (picked) await openText(async () => picked.text, picked.name, picked.link);
    } catch {
      alert('No se pudo leer el archivo.');
    }
  }

  const onExport = () => {
    if (!nodes.length) {
      alert('El diagrama está vacío.');
      return;
    }
    const selectedIds = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
    // The picture is taken from the canvas: without selection there are no outlines, resize handles or faded lines.
    setHovered(null);
    setNodes((nds) => nds.map((n) => (n.selected ? { ...n, selected: false } : n)));
    setEdges((eds) => eds.map((e) => (e.selected ? { ...e, selected: false } : e)));
    // The nodes go as they are, with their measured sizes: the picture's area depends on them.
    setExporting({ file: { ...toDiagramFile(name, kind, [], edges, style), nodes }, selectedIds });
  };
  const closeExport = useCallback(() => {
    const ids = exporting?.selectedIds;
    if (ids?.size) setNodes((nds) => nds.map((n) => (ids.has(n.id) ? { ...n, selected: true } : n)));
    setExporting(null);
  }, [exporting, setNodes]);

  const theme = themeOf(style);
  const canvasStyle = canvasVars(style, theme) as CSSProperties;
  const look = useMemo(() => ({ rounded: !!style.rounded, sketch: !!style.sketch, theme, fontSize: style.fontSize }), [style.rounded, style.sketch, style.fontSize, theme]);
  const lookTools = { theme, themes: listedThemes, radius: style.rounded ? 12 : 4, onApplyAll: lookToAll, onNewTheme: newTheme };
  const canvasClass = `canvas${style.rounded ? ' look-rounded' : ''}${style.sketch ? ' look-sketch' : ''}${style.shadow ? ' look-shadow' : ''}`;

  // ER tables and relations use their own panel; so does an empty selection in an ER diagram.
  const showErPanel =
    selectedNode?.type === 'table' ||
    (selectedEdge !== undefined && isRelation(selectedEdge)) ||
    (kind === 'er' && !selectedNode && !selectedEdge);

  // The arrow and the SQL follow the FK column; warn when the chosen cardinality says otherwise.
  const relationWarning = (() => {
    if (!selectedEdge || !isRelation(selectedEdge)) return undefined;
    const source = tables.find((t) => t.id === selectedEdge.source);
    const target = tables.find((t) => t.id === selectedEdge.target);
    const sourceCol = source?.data.columns.find((c) => c.id === columnIdFromHandle(selectedEdge.sourceHandle));
    const targetCol = target?.data.columns.find((c) => c.id === columnIdFromHandle(selectedEdge.targetHandle));
    if (!source || !target || !sourceCol || !targetCol) return undefined;
    const sourceCard = selectedEdge.data?.sourceCard ?? 'one';
    const targetCard = selectedEdge.data?.targetCard ?? 'many';
    const many = (c: string) => c === 'many' || c === 'zero-many';
    if (many(sourceCard) && many(targetCard)) {
      return 'Los dos lados son «muchos»: una FK no puede expresar eso. Cambia uno de los lados a «Uno» o «Cero o uno».';
    }
    const parent = cardinalityConflict(sourceCol, targetCol, sourceCard, targetCard);
    if (!parent) return undefined;
    const [parentTable, childTable, childCol] =
      parent === 'source' ? [source, target, targetCol] : [target, source, sourceCol];
    return `La FK está en ${childTable.data.name}.${childCol.name}, así que ${parentTable.data.name} es la tabla referenciada (lado «uno»), pero la cardinalidad dice lo contrario. Pulsa ⇄ Invertir para corregirla.`;
  })();

  const selectedCount = nodes.filter((n) => n.selected).length;
  const hasSelection = selectedCount > 0 || edges.some((e) => e.selected);
  const isEr = kind === 'er';
  const organizes = kind !== 'sequence' && kind !== 'gantt';
  const anyTableSelected = tables.some((t) => t.selected);
  const targetTables = anyTableSelected ? tables.filter((t) => t.selected) : tables;
  const allCollapsed = targetTables.length > 0 && targetTables.every((t) => t.data.collapsed);
  const openRecent = () => {
    persist();
    setShowRecent(true);
  };
  const toggleStyle = (key: 'showGrid' | 'snapToGrid' | 'showLegend') =>
    setStyle((s) => ({ ...s, [key]: !(s[key] ?? true) }));

  const menus: Menu[] = [
    {
      label: 'Archivo',
      items: [
        { label: 'Nuevo…', onClick: () => setShowNew(true) },
        { label: 'Abrir…', shortcut: 'Ctrl+O', onClick: openFile },
        { label: 'Proyectos recientes…', onClick: openRecent },
        { label: fileName ? `Guardar en ${fileName}` : 'Guardar (.json)', shortcut: 'Ctrl+S', onClick: () => saveFile() },
        canLinkFiles() && { label: 'Guardar como…', shortcut: 'Ctrl+Shift+S', onClick: () => saveFile(true) },
        { label: 'Cerrar pestaña', onClick: () => closeTab(activeId), disabled: tabs.length < 2 },
        'sep',
        { label: 'Convertir imagen en diagrama…', onClick: () => setShowImage(true) },
        { label: 'Importar tabla de datos…', onClick: importTable },
        { label: 'Importar Mermaid…', onClick: () => setShowMermaid(true) },
        isEr && { label: 'Importar SQL…', onClick: () => setShowImport(true) },
        isEr && { label: 'Generar SQL…', onClick: () => setShowDdl(true) },
        isEr && { label: 'Comparar versiones…', onClick: () => setComparing(toDiagramFile(name, kind, nodes, edges, style)), disabled: !tables.length },
        'sep',
        { label: 'Exportar…', onClick: onExport, disabled: !nodes.length },
      ],
    },
    {
      label: 'Editar',
      items: [
        { label: 'Deshacer', shortcut: 'Ctrl+Z', onClick: history.undo, disabled: !history.canUndo },
        { label: 'Rehacer', shortcut: 'Ctrl+Y', onClick: history.redo, disabled: !history.canRedo },
        'sep',
        { label: 'Cortar', shortcut: 'Ctrl+X', onClick: () => copySelection() && deleteSelected(), disabled: !selectedCount },
        { label: 'Copiar', shortcut: 'Ctrl+C', onClick: copySelection, disabled: !selectedCount },
        { label: 'Pegar', shortcut: 'Ctrl+V', onClick: paste, disabled: !clipboard.current },
        { label: 'Duplicar', shortcut: 'Ctrl+D', onClick: duplicate, disabled: !selectedCount },
        { label: 'Eliminar', shortcut: 'Supr', onClick: deleteSelected, disabled: !hasSelection },
        'sep',
        { label: 'Seleccionar todo', shortcut: 'Ctrl+A', onClick: selectAll },
        { label: 'Buscar…', shortcut: 'Ctrl+F', onClick: openSearch, disabled: !nodes.length },
      ],
    },
    {
      label: 'Vista',
      items: [
        { label: 'Acercar', onClick: () => zoomIn({ duration: 200 }) },
        { label: 'Alejar', onClick: () => zoomOut({ duration: 200 }) },
        { label: 'Tamaño real (100 %)', onClick: () => zoomTo(1, { duration: 200 }) },
        { label: 'Ajustar vista', shortcut: 'Ctrl+Shift+H', onClick: fit },
        'sep',
        isEr && { label: anyTableSelected ? 'Encoger las tablas seleccionadas' : 'Encoger todas las tablas', onClick: () => setCollapsed(true), disabled: !tables.length },
        isEr && { label: anyTableSelected ? 'Expandir las tablas seleccionadas' : 'Expandir todas las tablas', onClick: () => setCollapsed(false), disabled: !tables.length },
        isEr && 'sep',
        { label: 'Panel de elementos', checked: showLeft, onClick: () => setShowLeft((v) => !v) },
        { label: 'Panel de propiedades', checked: showRight, onClick: () => setShowRight((v) => !v) },
        { label: 'Minimapa', checked: showMinimap, onClick: () => setShowMinimap((v) => !v) },
        'sep',
        { label: 'Cuadrícula', checked: style.showGrid, onClick: () => toggleStyle('showGrid') },
        { label: 'Ajustar a la cuadrícula', checked: style.snapToGrid, onClick: () => toggleStyle('snapToGrid') },
        isEr && { label: 'Leyenda de colores', checked: style.showLegend !== false, onClick: () => toggleStyle('showLegend') },
      ],
    },
    {
      label: 'Organizar',
      items: [
        organizes && { label: 'Organizar mi diagrama…', onClick: onOrganize, disabled: !nodes.length },
        organizes && 'sep',
        { label: 'Traer al frente', onClick: () => restack('front'), disabled: !selectedCount },
        { label: 'Enviar al fondo', onClick: () => restack('back'), disabled: !selectedCount },
        'sep',
        { label: 'Alinear a la izquierda', onClick: () => align('left'), disabled: selectedCount < 2 },
        { label: 'Centrar horizontalmente', onClick: () => align('center'), disabled: selectedCount < 2 },
        { label: 'Alinear a la derecha', onClick: () => align('right'), disabled: selectedCount < 2 },
        { label: 'Alinear arriba', onClick: () => align('top'), disabled: selectedCount < 2 },
        { label: 'Centrar verticalmente', onClick: () => align('middle'), disabled: selectedCount < 2 },
        { label: 'Alinear abajo', onClick: () => align('bottom'), disabled: selectedCount < 2 },
        'sep',
        { label: 'Distribuir horizontalmente', onClick: () => distribute('x'), disabled: selectedCount < 3 },
        { label: 'Distribuir verticalmente', onClick: () => distribute('y'), disabled: selectedCount < 3 },
      ],
    },
    {
      label: 'Ayuda',
      items: [
        { label: 'Atajos de teclado', onClick: () => setShowShortcuts(true) },
        { label: 'Manual de uso (en línea)', onClick: () => window.open(MANUAL_URL, '_blank', 'noopener') },
      ],
    },
  ];

  const tools: (Tool | false)[] = [
    'sep',
    { icon: 'zoomIn', title: 'Acercar', onClick: () => zoomIn({ duration: 200 }) },
    { icon: 'zoomOut', title: 'Alejar', onClick: () => zoomOut({ duration: 200 }) },
    { icon: 'fit', title: 'Ajustar vista (Ctrl+Shift+H)', onClick: fit },
    { icon: 'search', title: 'Buscar (Ctrl+F)', onClick: openSearch, disabled: !nodes.length },
    'sep',
    { icon: 'undo', title: 'Deshacer (Ctrl+Z)', onClick: history.undo, disabled: !history.canUndo },
    { icon: 'redo', title: 'Rehacer (Ctrl+Y)', onClick: history.redo, disabled: !history.canRedo },
    'sep',
    { icon: 'trash', title: 'Eliminar (Supr)', onClick: deleteSelected, disabled: !hasSelection },
    { icon: 'duplicate', title: 'Duplicar (Ctrl+D)', onClick: duplicate, disabled: !selectedCount },
    { icon: 'front', title: 'Traer al frente', onClick: () => restack('front'), disabled: !selectedCount },
    { icon: 'back', title: 'Enviar al fondo', onClick: () => restack('back'), disabled: !selectedCount },
    'sep',
    { icon: 'alignLeft', title: 'Alinear a la izquierda', onClick: () => align('left'), disabled: selectedCount < 2 },
    { icon: 'alignCenter', title: 'Centrar horizontalmente', onClick: () => align('center'), disabled: selectedCount < 2 },
    { icon: 'alignTop', title: 'Alinear arriba', onClick: () => align('top'), disabled: selectedCount < 2 },
    { icon: 'alignMiddle', title: 'Centrar verticalmente', onClick: () => align('middle'), disabled: selectedCount < 2 },
    organizes && { icon: 'layout', title: 'Organizar mi diagrama', label: 'Organizar', onClick: onOrganize, disabled: !nodes.length },
    isEr && {
      icon: allCollapsed ? 'expand' : 'collapse',
      title: allCollapsed ? 'Expandir todas las tablas' : 'Encoger todas las tablas',
      onClick: () => setCollapsed(!allCollapsed),
      disabled: !tables.length,
    },
    'sep',
    kind === 'tables' && { icon: 'import', title: 'Importar una tabla de Excel, Word o CSV', label: 'Importar tabla', onClick: importTable },
    isEr && { icon: 'import', title: 'Importar SQL', label: 'Importar SQL', onClick: () => setShowImport(true) },
    isEr && { icon: 'database', title: 'Generar SQL', label: 'Generar SQL', onClick: () => setShowDdl(true) },
    { icon: 'image', title: 'Convertir la imagen de una tabla o de un diagrama ER o de flujo', label: 'Desde imagen', onClick: () => setShowImage(true) },
    { icon: 'export', title: 'Exportar a PNG, PDF, JPEG, SVG, WebP, HTML, XML, Mermaid o JSON', label: 'Exportar', onClick: onExport, disabled: !nodes.length },
    'spacer',
    { icon: 'panelLeft', title: 'Mostrar u ocultar el panel de elementos', onClick: () => setShowLeft((v) => !v), active: showLeft },
    { icon: 'panelRight', title: 'Mostrar u ocultar el panel de propiedades', onClick: () => setShowRight((v) => !v), active: showRight },
  ];

  return (
    <div className="app">
      <TopBar
        brand={
          <div className="brand-block">
            <span className="brand-logo" aria-hidden="true">
              <Icon name="database" />
            </span>
            <input className="diagram-name" value={name} onChange={(e) => setName(e.target.value)} title="Nombre del diagrama" />
            <span className="kind-badge" title="Tipo de diagrama. Para cambiarlo, crea uno nuevo.">
              {KIND_INFO[kind].label}
            </span>
          </div>
        }
        menus={menus}
        unsaved={
          storageFailed
            ? { text: 'Este navegador no está guardando tus cambios. Haz clic aquí para guardar el archivo.', onClick: () => saveFile() }
            : unsaved
              ? { text: `Cambios sin guardar en ${fileName || 'archivo'}. Haz clic aquí para guardar.`, onClick: () => saveFile() }
              : undefined
        }
        notice={notice?.text}
        tools={tools}
      />
      <TabBar tabs={shownTabs} activeId={activeId} onSelect={activate} onClose={closeTab} onNew={() => setShowNew(true)} />
      <input ref={fileInput} type="file" accept={OPEN_EXTENSIONS.join(',')} hidden onChange={onOpenFile} />

      <div className="workspace">
        {showLeft && <Sidebar kind={kind} style={style} onStyleChange={(p) => setStyle((s) => ({ ...s, ...p }))} onTheme={applyTheme} onAdd={addInCenter}
          myThemes={listedThemes}
          fileTheme={listedThemes.length > myThemes.length ? style.customTheme?.id : undefined}
          onNewTheme={() => newTheme()}
          onEditTheme={(t) => setEditingTheme({ theme: t, isNew: !myThemes.some((own) => own.id === t.id) })}
          onExportThemes={() => downloadText(themesFile(listedThemes), 'temas-er-designer.json', 'application/json')}
          onImportThemes={importThemes}
          onHeaderColorAll={(color) =>
            setNodes((nds) => nds.map((n) => (n.type === 'table' || n.type === 'dataTable' ? ({ ...n, data: { ...n.data, headerColor: color, headerTextColor: '#ffffff' } } as AppNode) : n)))
          }
        />}

        <main className={canvasClass} style={canvasStyle} onDragOver={onDragOver} onDrop={onDrop} onPointerDownCapture={selectGroup}>
          <LookContext.Provider value={look}>
          <RelationNotationContext.Provider value={relationLook}>
          <RelationLanesContext.Provider value={lanes}>
          <ReactFlow
            nodes={shownNodes}
            edges={displayEdges}
            onSelectionEnd={completeGroups}
            onNodeMouseEnter={(_, node) => setHovered({ node: node.id })}
            onNodeMouseLeave={() => setHovered(null)}
            onEdgeMouseEnter={(_, edge) => setHovered({ edge: edge.id })}
            onEdgeMouseLeave={() => setHovered(null)}
            onNodesChange={handleNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            onNodeDragStart={onNodeDragStart}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onNodeDoubleClick={(_, node) => {
              if (node.type === 'dataTable') setEditingTable({ id: node.id, data: node.data });
              else if (node.type === 'gantt') setEditingPlan({ id: node.id, data: node.data });
            }}
            onEdgeDoubleClick={onEdgeDoubleClick}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            connectionMode={ConnectionMode.Loose}
            snapToGrid={style.snapToGrid}
            snapGrid={[GRID, GRID]}
            // An open dialog must not delete what is selected behind it.
            deleteKeyCode={dialogOpen ? null : DELETE_KEYS}
            zoomOnDoubleClick={false}
            forceColorMode="light"
            minZoom={0.02}
            maxZoom={3}
          >
            {style.showGrid && <Background variant={BackgroundVariant.Dots} gap={GRID} />}
            {showMinimap && <MiniMap pannable zoomable />}
            {kind === 'er' && style.showLegend !== false && (
              <Panel position="bottom-center">
                <Legend items={legend} />
              </Panel>
            )}
          </ReactFlow>
          </RelationLanesContext.Provider>
          </RelationNotationContext.Provider>
          </LookContext.Provider>
          {searching && !dialogOpen && <SearchBox nodes={nodes} isEr={isEr} onGo={goToHit} onClose={closeSearch} />}
          {labelEditor && (
            <input
              className="edge-label-editor"
              style={{ left: labelEditor.x, top: labelEditor.y }}
              autoFocus
              value={labelEditor.value}
              placeholder="etiqueta"
              onChange={(e) => setLabelEditor({ ...labelEditor, value: e.target.value })}
              onBlur={commitLabel}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitLabel();
                else if (e.key === 'Escape') setLabelEditor(null);
              }}
            />
          )}
        </main>

        {!showRight ? null : showErPanel ? (
          <PropertiesPanel
            table={selectedNode?.type === 'table' ? selectedNode : undefined}
            relation={selectedEdge && isRelation(selectedEdge) ? selectedEdge : undefined}
            tableNames={names}
            onTableChange={updateTable}
            onColumnChange={updateColumn}
            onColumnRemoved={removeColumnEdges}
            onRelationChange={updateRelation}
            onDelete={deleteSelected}
            relationWarning={relationWarning}
            lookTools={lookTools}
            tools={formatTools}
            edgeColor={style.edgeColor}
            dialect={dialect}
            onDialectChange={changeDialect}
          />
        ) : (
          <ElementPanel
            kind={kind}
            node={selectedNode}
            edge={selectedEdge && !isRelation(selectedEdge) ? selectedEdge : undefined}
            names={names}
            onNodeChange={updateElement}
            onLinkChange={updateLink}
            onMessageChange={updateMessage}
            onMessageMove={moveMessage}
            onMessageReverse={reverseMessage}
            onSelfMessage={addSelfMessage}
            onEditTable={(node) => setEditingTable({ id: node.id, data: node.data })}
            onEditPlan={(node) => setEditingPlan({ id: node.id, data: node.data })}
            onAddTopic={addTopicTo}
            onCopyTable={(data) => copyTable(data, style.fontFamily, wordPaint(data))}
            onDelete={deleteSelected}
            lookTools={lookTools}
            tools={formatTools}
            edgeColor={style.edgeColor}
          />
        )}
      </div>

      {showDdl && <DdlDialog diagramName={name} nodes={tables} edges={relations} dialect={dialect} onClose={closeDdl} />}
      {comparing && <CompareDialog file={comparing} currentId={activeId} onClose={closeCompare} />}
      {showMermaid && <MermaidDialog onOpen={onMermaidRead} onClose={closeMermaid} />}
      {showImport && <ImportDialog existing={tables} relations={relations} dialect={dialect} onImport={onImport} onClose={closeImport} />}
      {showShortcuts && <ShortcutsDialog onClose={closeShortcuts} />}
      {showNew && <NewDiagramDialog current={kind} onCreate={onCreate} onClose={closeNew} />}
      {showRecent && (
        <RecentDialog
          currentId={activeId}
          openIds={tabs.map((t) => t.id)}
          onOpen={(p) => {
            setShowRecent(false);
            if (tabs.some((t) => t.id === p.id)) void activate(p.id);
            else loadDiagram(p.file, p);
          }}
          onClose={closeRecent}
        />
      )}
      {showImage && <ImageDialog openKind={nodes.length > 0 ? kind : null} onOpen={onImageRead} onClose={closeImage} />}
      {editingTable && <DataTableDialog data={editingTable.data} isNew={!editingTable.id} diagramFont={style.fontFamily} wordPaint={wordPaint} onSave={onTableSaved} onClose={closeTable} />}
      {editingPlan && <GanttDialog data={editingPlan.data} onSave={onPlanSaved} onClose={closePlan} />}
      {editingTheme && (
        <ThemeDialog
          key={editingTheme.theme.id}
          theme={editingTheme.theme}
          isNew={editingTheme.isNew}
          onSave={saveTheme}
          onDelete={() => deleteTheme(editingTheme.theme.id)}
          onClose={closeTheme}
        />
      )}
      {exporting && <ExportDialog file={exporting.file} selectedIds={exporting.selectedIds} onClose={closeExport} />}
      {organizing && (
        <OrganizeDialog
          nodes={organizing.nodes}
          edges={organizing.edges}
          kind={kind}
          fontSize={style.fontSize}
          onPreview={onOrganizePreview}
          onAccept={acceptOrganize}
          onCancel={cancelOrganize}
        />
      )}
    </div>
  );
}

/** What was open the last time; null when it has to be read from the project database. */
function quickStart(): Start | null {
  const draft = loadFromBrowser();
  const own = loadTabs().find((t) => t.id === draft.projectId);
  // Nobody has edited it yet: it is still not a recent project.
  if (draft.file && own?.file && diagramHash(own.file) === diagramHash(draft.file)) return { file: draft.file, projectId: own.id, savedHash: null };
  if (draft.file) return { file: draft.file, projectId: draft.projectId ?? newId('p'), savedHash: draft.savedHash ?? diagramHash(draft.file) };
  return draft.projectId ? null : sampleStart();
}

export default function App() {
  const [start, setStart] = useState(quickStart);
  useEffect(() => {
    if (start) return;
    const { projectId } = loadFromBrowser();
    getProject(projectId ?? '')
      .then((p) => setStart(p ? { file: p.file, projectId: p.id, savedHash: p.savedHash ?? diagramHash(p.file) } : sampleStart()))
      .catch(() => setStart(sampleStart()));
  }, [start]);
  if (!start) return null;
  return (
    <ReactFlowProvider>
      <Editor start={start} />
    </ReactFlowProvider>
  );
}
