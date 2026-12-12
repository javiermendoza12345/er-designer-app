import { KIND_INFO } from './diagramKinds';
import { parseDiagramFile } from './io';
import type { DiagramFile, DiagramKind } from './types';

/** A diagram open in the editor. Its id is the one of its project; the content lives in the project database. */
export type Tab = {
  id: string;
  name: string;
  kind: DiagramKind;
  /** Has changes that are not in its .json file. */
  unsaved: boolean;
  /** The content of a diagram nobody has edited yet: those are not in the project database. */
  file?: DiagramFile;
};

const KEY = 'er-designer:tabs';

export function loadTabs(): Tab[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    return list.flatMap((t): Tab[] => {
      if (!t || typeof t.id !== 'string' || !t.id || seen.has(t.id) || !Object.hasOwn(KIND_INFO, t.kind)) return [];
      seen.add(t.id);
      const tab: Tab = { id: t.id, name: String(t.name ?? ''), kind: t.kind, unsaved: t.unsaved === true };
      if (t.file) {
        try {
          tab.file = parseDiagramFile(JSON.stringify(t.file));
        } catch {
          // Damaged content: the project database may still have it.
        }
      }
      return [tab];
    });
  } catch {
    return [];
  }
}

export function saveTabs(tabs: Tab[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(tabs));
  } catch {
    // Storage full or not available: the diagrams stay in the recent projects.
  }
}

/** The tab to show when `id` is closed: the one to its right, or to its left when it is the last one. */
export function neighbor(tabs: Tab[], id: string): Tab | undefined {
  const at = tabs.findIndex((t) => t.id === id);
  return tabs[at + 1] ?? tabs[at - 1];
}

/** `name`, or `name 2`, `name 3`… when a tab already has it. */
export function freeName(name: string, tabs: Tab[]): string {
  const used = new Set(tabs.map((t) => t.name));
  let free = name;
  for (let n = 2; used.has(free); n++) free = `${name} ${n}`;
  return free;
}
