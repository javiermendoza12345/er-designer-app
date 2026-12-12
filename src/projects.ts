import { forgetLink } from './fileLinks';
import { parseDiagramFile } from './io';
import type { DiagramFile } from './types';

/**
 * Recent projects, kept in the browser's database (IndexedDB), which has far more room than
 * localStorage. Every change is written here a moment after it happens.
 */
export type Project = {
  id: string;
  updatedAt: number;
  file: DiagramFile;
  /** Hash of the content last saved to a .json file, if any. */
  savedHash: string | null;
};

const STORE = 'projects';
let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('er-designer', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((err) => {
    opening = null; // try again next time
    throw err;
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    // Resolved when the data is really written, not just requested.
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function saveProject(project: Project): Promise<void> {
  await run('readwrite', (store) => store.put(project));
}

export async function deleteProject(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id));
  await forgetLink(id);
}

/** A stored record as a usable project, or null if it cannot be read. */
function revive(record: Project | undefined): Project | null {
  if (!record) return null;
  try {
    return { ...record, file: parseDiagramFile(JSON.stringify(record.file)) };
  } catch {
    return null;
  }
}

export async function getProject(id: string): Promise<Project | null> {
  return revive(await run<Project | undefined>('readonly', (store) => store.get(id)));
}

/** All projects, most recent first. */
export async function listProjects(): Promise<Project[]> {
  const all = await run<Project[]>('readonly', (store) => store.getAll());
  return all
    .map(revive)
    .filter((p): p is Project => p !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
