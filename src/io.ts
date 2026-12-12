import { cleanBlocks } from './noteText';
import { cleanFormat, cleanLine, validFontSize } from './format';
import { squared } from './dataTable';
import { isDialect } from './dialects';
import { cleanTasks } from './gantt';
import { cleanLook } from './tableLook';
import { cleanTheme } from './themes';
import { KIND_INFO, SHAPE_DEFAULTS } from './diagramKinds';
import {
  DEFAULT_STYLE,
  TABLE_HEADER_COLOR,
  type AppEdge,
  type AppNode,
  type DiagramFile,
  type DiagramKind,
  type DiagramStyle,
  type ShapeKind,
} from './types';

const STORAGE_KEY = 'er-designer:autosave';
/** Id (in projects.ts) of the project the draft belongs to. */
const PROJECT_KEY = 'er-designer:project';
/** Hash of the content last saved to a .json file. */
const SAVED_KEY = 'er-designer:saved-hash';

export function toDiagramFile(
  name: string,
  kind: DiagramKind,
  nodes: AppNode[],
  edges: AppEdge[],
  style: DiagramStyle,
): DiagramFile {
  // Keep only what is needed to restore the diagram (drop measured sizes, selection, etc.).
  // width/height are kept: shapes and lifelines are resized by the user.
  return {
    app: 'er-designer',
    version: 1,
    kind,
    name,
    nodes: nodes.map(({ id, type, position, data, width, height }) => ({ id, type, position, data, width, height }) as AppNode),
    edges: edges.map(({ id, type, source, target, sourceHandle, targetHandle, data }) => ({
      id,
      type,
      source,
      target,
      sourceHandle,
      targetHandle,
      data,
    }) as AppEdge),
    style,
  };
}

export function parseDiagramFile(text: string): DiagramFile {
  let parsed: Partial<DiagramFile>;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }
  if (!isObject(parsed) || parsed.app !== 'er-designer' || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
    throw new Error('El archivo no es un diagrama de este editor.');
  }
  const kind: DiagramKind = parsed.kind && Object.hasOwn(KIND_INFO, parsed.kind) ? parsed.kind : 'er';
  const nodes = cleanNodes(parsed.nodes);
  return {
    app: 'er-designer',
    version: 1,
    kind,
    name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'diagrama',
    nodes,
    edges: cleanEdges(parsed.edges, nodes),
    style: upgradeStyle(parsed.style),
  };
}

/** Fills style fields missing in older files with the defaults. */
function upgradeStyle(style: Partial<DiagramStyle> | undefined): DiagramStyle {
  const result: DiagramStyle = { ...DEFAULT_STYLE, ...style };
  // A wrong type here would break drawing, so those fields fall back to the default.
  for (const key of Object.keys(DEFAULT_STYLE) as (keyof DiagramStyle)[]) {
    if (typeof result[key] !== typeof DEFAULT_STYLE[key]) Object.assign(result, { [key]: DEFAULT_STYLE[key] });
  }
  if (result.dialect !== undefined && !isDialect(result.dialect)) delete result.dialect;
  if (result.customTheme !== undefined) {
    const theme = cleanTheme(result.customTheme);
    if (theme) result.customTheme = theme;
    else delete result.customTheme;
  }
  return result;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
/** Removes optional text fields that hold something else. */
const dropNonText = (o: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([k, v]) => !keys.includes(k) || typeof v === 'string'));

/** Keeps the elements that can be drawn and fills in missing fields, so an edited or damaged file never breaks the editor. */
function cleanNodes(list: unknown[]): AppNode[] {
  const seen = new Set<string>();
  const nodes: AppNode[] = [];
  for (const n of list) {
    if (!isObject(n) || typeof n.id !== 'string' || seen.has(n.id) || !isObject(n.data) || !isObject(n.position)) continue;
    const { x, y } = n.position;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const d = n.data;
    let data: Record<string, unknown>;
    if (n.type === 'table') {
      const columnIds = new Set<string>();
      const columns = (Array.isArray(d.columns) ? d.columns : [])
        .filter((c): c is Record<string, unknown> => isObject(c) && typeof c.id === 'string' && !columnIds.has(c.id) && !!columnIds.add(c.id))
        .map((c) => ({
          ...dropNonText(c, ['comment', 'defaultValue', 'status']),
          name: str(c.name),
          type: str(c.type),
          pk: !!c.pk,
          fk: !!c.fk,
          nullable: c.nullable !== false,
          ...(c.identity === undefined ? {} : { identity: c.identity === true }),
        }));
      data = {
        ...dropNonText(d, ['comment', 'footer', 'pkName']),
        name: str(d.name),
        headerColor: str(d.headerColor, TABLE_HEADER_COLOR),
        headerTextColor: str(d.headerTextColor, '#ffffff'),
        fontFamily: str(d.fontFamily),
        columns,
      };
      if (d.uniques !== undefined) {
        data.uniques = (Array.isArray(d.uniques) ? d.uniques : []).filter((u) => isObject(u) && Array.isArray(u.columnIds));
      }
      if (d.checks !== undefined) {
        data.checks = (Array.isArray(d.checks) ? d.checks : []).filter((c) => isObject(c) && typeof c.expression === 'string');
      }
    } else if (n.type === 'shape') {
      const shape = Object.hasOwn(SHAPE_DEFAULTS, str(d.shape)) ? str(d.shape) : 'process';
      const base = SHAPE_DEFAULTS[shape as ShapeKind];
      data = {
        ...d,
        shape,
        label: str(d.label),
        fill: str(d.fill, base.fill),
        stroke: str(d.stroke, base.stroke),
        textColor: str(d.textColor, base.textColor),
        fontFamily: str(d.fontFamily),
        ...(d.rich === undefined ? {} : { rich: cleanBlocks(d.rich) }),
      };
    } else if (n.type === 'umlClass') {
      data = {
        ...d,
        name: str(d.name),
        stereotype: ['interface', 'abstract', 'enumeration'].includes(str(d.stereotype)) ? d.stereotype : '',
        attributes: str(d.attributes),
        methods: str(d.methods),
        headerColor: str(d.headerColor, '#1e40af'),
        headerTextColor: str(d.headerTextColor, '#ffffff'),
        fontFamily: str(d.fontFamily),
      };
    } else if (n.type === 'lifeline') {
      data = {
        ...d,
        name: str(d.name),
        actor: !!d.actor,
        fill: str(d.fill, '#e0f2fe'),
        stroke: str(d.stroke, '#0369a1'),
        textColor: str(d.textColor, '#1f2937'),
        fontFamily: str(d.fontFamily),
      };
    } else if (n.type === 'dataTable') {
      const cells = (v: unknown) => (Array.isArray(v) ? v.map((c) => (typeof c === 'number' ? String(c) : str(c))) : []);
      const grid = squared(cells(d.columns), (Array.isArray(d.rows) ? d.rows : []).map(cells));
      // The order of the fields is kept: opening a file must not count as a change.
      data = {
        ...d,
        title: str(d.title),
        ...grid,
        headerColor: str(d.headerColor, TABLE_HEADER_COLOR),
        headerTextColor: str(d.headerTextColor, '#ffffff'),
        fontFamily: str(d.fontFamily),
        zebra: d.zebra !== false,
      };
      if (!Number.isInteger(d.flagColumn) || grid.columns[d.flagColumn as number] === undefined) delete data.flagColumn;
      if (typeof d.cellWidth !== 'number' || !(d.cellWidth >= 60)) delete data.cellWidth;
    } else if (n.type === 'gantt') {
      data = {
        ...d,
        title: str(d.title),
        tasks: cleanTasks(d.tasks),
        scale: d.scale === 'day' || d.scale === 'month' ? d.scale : 'week',
        headerColor: str(d.headerColor, '#1e3a5f'),
        headerTextColor: str(d.headerTextColor, '#ffffff'),
        barColor: str(d.barColor, '#2563eb'),
        fontFamily: str(d.fontFamily),
      };
      for (const key of ['showToday', 'weekends']) if (typeof d[key] !== 'boolean') delete data[key];
    } else continue;
    if ((n.type === 'table' || n.type === 'dataTable') && 'look' in d) {
      const look = cleanLook(d.look);
      if (look) data.look = look;
      else delete data.look;
    }
    const format = cleanFormat(d.format);
    if (format) data.format = format;
    else delete data.format;
    const fontSize = validFontSize(d.fontSize);
    if (fontSize) data.fontSize = fontSize;
    else delete data.fontSize;
    seen.add(n.id);
    const size = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined);
    nodes.push({ id: n.id, type: n.type, position: { x, y }, data, width: size(n.width), height: size(n.height) } as unknown as AppNode);
  }
  return nodes;
}

/** Drops lines whose elements or columns do not exist. */
function cleanEdges(list: unknown[], nodes: AppNode[]): AppEdge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  return list.filter((e): e is Record<string, unknown> & AppEdge => {
    if (!isObject(e) || typeof e.id !== 'string' || seen.has(e.id)) return false;
    const source = byId.get(str(e.source));
    const target = byId.get(str(e.target));
    if (!source || !target) return false;
    const hasColumn = (n: AppNode, handle: unknown) =>
      n.type !== 'table' || n.data.columns.some((c) => handle === `${c.id}-l` || handle === `${c.id}-r`);
    if (!hasColumn(source, e.sourceHandle) || !hasColumn(target, e.targetHandle)) return false;
    seen.add(e.id);
    return true;
  }).map((e) => (isObject(e.data) && ('color' in e.data || 'width' in e.data) ? ({ ...e, data: cleanLine(e.data) } as AppEdge) : e));
}

/**
 * Writes the open diagram to localStorage. Unlike the project database this is immediate, so it
 * also works while the page is closing. Returns whether it could be stored.
 */
export function saveToBrowser(file: DiagramFile, projectId: string, savedHash: string | null): boolean {
  try {
    localStorage.setItem(PROJECT_KEY, projectId);
    if (savedHash === null) localStorage.removeItem(SAVED_KEY);
    else localStorage.setItem(SAVED_KEY, savedHash);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(file));
    return true;
  } catch {
    // Too big or not available. Remove the old copy: the next start then reads the project database.
    clearBrowserDraft();
    return false;
  }
}

export type Draft = { file: DiagramFile | null; projectId: string | null; savedHash: string | null };

/** What was open the last time. `file` is null when only the project's id is known. */
export function loadFromBrowser(): Draft {
  const draft: Draft = { file: null, projectId: null, savedHash: null };
  try {
    draft.projectId = localStorage.getItem(PROJECT_KEY);
    draft.savedHash = localStorage.getItem(SAVED_KEY);
    const text = localStorage.getItem(STORAGE_KEY);
    if (text) draft.file = parseDiagramFile(text);
  } catch {
    // Storage not available or damaged content: start without a draft.
  }
  return draft;
}

export function clearBrowserDraft(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Forgets which project was open, so the next start does not load it again. */
export function forgetOpenProject(): void {
  clearBrowserDraft();
  try {
    localStorage.removeItem(PROJECT_KEY);
    localStorage.removeItem(SAVED_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Calls `onChange` with the project that another browser window (or browser tab) just saved. */
export function watchOtherTabs(onChange: (projectId: string) => void): () => void {
  const onStorage = (event: StorageEvent) => {
    const id = event.key === STORAGE_KEY && event.newValue ? localStorage.getItem(PROJECT_KEY) : null;
    if (id) onChange(id);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

export function downloadUrl(url: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  downloadUrl(url, fileName);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function downloadText(text: string, fileName: string, mimeType: string): void {
  downloadBlob(new Blob([text], { type: `${mimeType};charset=utf-8` }), fileName);
}

export const jsonText = (file: DiagramFile) => JSON.stringify(file, null, 2);
export const jsonFileName = (file: DiagramFile) => `${safeFileName(file.name)}.json`;

export function downloadJson(file: DiagramFile): void {
  downloadText(jsonText(file), jsonFileName(file), 'application/json');
}

export function safeFileName(name: string): string {
  return name.trim().replace(/[\\/:*?"<>|]+/g, '_') || 'diagrama';
}

export function sampleDiagram(): DiagramFile {
  const col = (id: string, name: string, type: string, pk = false, fk = false, nullable = !pk) => ({
    id,
    name,
    type,
    pk,
    fk,
    nullable,
  });
  return {
    app: 'er-designer',
    version: 1,
    kind: 'er',
    name: 'ejemplo',
    style: DEFAULT_STYLE,
    nodes: [
      {
        id: 't_cliente',
        type: 'table',
        position: { x: 0, y: 0 },
        data: {
          name: 'CLIENTE',
          headerColor: TABLE_HEADER_COLOR,
          headerTextColor: '#ffffff',
          fontFamily: '',
          columns: [
            col('c_cli_id', 'ID_CLIENTE', 'NUMBER', true),
            col('c_cli_nom', 'NOMBRE', 'VARCHAR2(100)', false, false, false),
            col('c_cli_mail', 'EMAIL', 'VARCHAR2(150)'),
          ],
        },
      },
      {
        id: 't_pedido',
        type: 'table',
        position: { x: 400, y: 40 },
        data: {
          name: 'PEDIDO',
          headerColor: TABLE_HEADER_COLOR,
          headerTextColor: '#ffffff',
          fontFamily: '',
          columns: [
            col('c_ped_id', 'ID_PEDIDO', 'NUMBER', true),
            col('c_ped_cli', 'ID_CLIENTE', 'NUMBER', false, true, false),
            col('c_ped_fec', 'FECHA', 'DATE', false, false, false),
            col('c_ped_tot', 'TOTAL', 'NUMBER(12,2)'),
          ],
        },
      },
    ],
    edges: [
      {
        id: 'e_cli_ped',
        type: 'relation',
        source: 't_cliente',
        sourceHandle: 'c_cli_id-r',
        target: 't_pedido',
        targetHandle: 'c_ped_cli-l',
        data: { sourceCard: 'one', targetCard: 'zero-many', label: 'realiza' },
      },
    ],
  };
}

/** Short fingerprint of a diagram's content, to tell whether it changed since it was last saved. */
export function diagramHash(file: DiagramFile): string {
  // Keys are sorted: opening a file may list the same fields in another order.
  const sorted = (_: string, value: unknown) =>
    isObject(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value;
  const text = JSON.stringify(toDiagramFile(file.name, file.kind ?? 'er', file.nodes, file.edges, file.style), sorted);
  // cyrb53: fast, non-cryptographic; only used to compare two versions of the same diagram.
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
