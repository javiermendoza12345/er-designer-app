/**
 * Saving to the same .json file instead of downloading a copy each time (File System Access API: Chrome and
 * Edge). Which file belongs to each project is remembered in a database of its own, so it survives a reload.
 */
export type FileLink = {
  handle: FileSystemFileHandle;
  /** The file's date when it was last read or written here, to notice changes made by something else. */
  modified: number;
};

type PermissionMode = { mode: 'readwrite' };
type Permissions = {
  queryPermission?: (options: PermissionMode) => Promise<PermissionState>;
  requestPermission?: (options: PermissionMode) => Promise<PermissionState>;
};
type PickerWindow = {
  showOpenFilePicker?: (options: unknown) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: unknown) => Promise<FileSystemFileHandle>;
};

/** What the picker offers to open: besides this editor's files, those of draw.io and Mermaid. */
const readable = [{ description: 'Diagramas (ER Designer, draw.io y Mermaid)', accept: { 'application/json': ['.json'], 'application/xml': ['.drawio', '.xml'], 'image/svg+xml': ['.svg'], 'text/markdown': ['.md', '.mmd', '.mermaid'] } }];
const types = [{ description: 'Diagrama de ER Designer', accept: { 'application/json': ['.json'] } }];
const pickers = () => window as unknown as PickerWindow;

export const canLinkFiles = () => !!pickers().showSaveFilePicker && !!pickers().showOpenFilePicker;

const errorName = (err: unknown) => (err instanceof Error || err instanceof DOMException ? err.name : '');

/** Asks for a file; null when the user cancels. */
async function pick<T>(ask: () => Promise<T>): Promise<T | null> {
  try {
    return await ask();
  } catch (err) {
    if (errorName(err) === 'AbortError') return null;
    throw err;
  }
}

export async function pickFileToOpen(): Promise<{ text: string; name: string; link: FileLink } | null> {
  const picked = await pick(() => pickers().showOpenFilePicker!({ types: readable, id: 'er-designer' }));
  if (!picked?.[0]) return null;
  const file = await picked[0].getFile();
  return { text: await file.text(), name: file.name, link: { handle: picked[0], modified: file.lastModified } };
}

export async function pickFileToSave(suggestedName: string): Promise<FileLink | null> {
  const handle = await pick(() => pickers().showSaveFilePicker!({ types, suggestedName, id: 'er-designer' }));
  // The picker already asked before replacing an existing file.
  return handle && { handle, modified: (await handle.getFile()).lastModified };
}

export type WriteResult =
  | { status: 'saved'; link: FileLink }
  /** The file is not the one last read or written here: writing would lose someone's changes. */
  | { status: 'changed' }
  /** Moved, renamed or deleted. */
  | { status: 'missing' }
  | { status: 'denied' };

export async function writeFile(link: FileLink, text: string, overwrite = false): Promise<WriteResult> {
  const { handle } = link;
  const permissions = handle as unknown as Permissions;
  const mode: PermissionMode = { mode: 'readwrite' };
  if ((await permissions.queryPermission?.(mode)) === 'prompt' && (await permissions.requestPermission?.(mode)) !== 'granted') return { status: 'denied' };
  try {
    if (!overwrite && (await handle.getFile()).lastModified !== link.modified) return { status: 'changed' };
    // The original is replaced only when the copy is completely written and closed.
    const out = await handle.createWritable();
    try {
      await out.write(text);
      await out.close();
    } catch (err) {
      await out.abort().catch(() => {});
      throw err;
    }
    return { status: 'saved', link: { handle, modified: (await handle.getFile()).lastModified } };
  } catch (err) {
    if (errorName(err) === 'NotFoundError') return { status: 'missing' };
    if (errorName(err) === 'NotAllowedError') return { status: 'denied' };
    throw err;
  }
}

const STORE = 'links';

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('er-designer-files', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Remembering the file is a convenience: if the browser refuses, the next save simply asks where again.
export const rememberLink = (projectId: string, link: FileLink) => run('readwrite', (s) => s.put(link, projectId)).then(() => {}, () => {});
export const forgetLink = (projectId: string) => run('readwrite', (s) => s.delete(projectId)).then(() => {}, () => {});
export const recallLink = (projectId: string): Promise<FileLink | null> =>
  run<FileLink | undefined>('readonly', (s) => s.get(projectId)).then((link) => link ?? null, () => null);
