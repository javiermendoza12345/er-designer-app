import { useRef, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import { flushSync } from 'react-dom';
import { useReactFlow } from '@xyflow/react';
import { startingNodes, type EditorCore } from './editorCore';
import { canLinkFiles, pickFileToOpen, pickFileToSave, recallLink, rememberLink, writeFile, type FileLink } from './fileLinks';
import type { useHistory } from './history';
import { diagramHash, downloadJson, jsonFileName, jsonText, sampleDiagram, toDiagramFile } from './io';
import { openAny } from './openers';
import { getProject, listProjects, type Project } from './projects';
import { sampleElements } from './samples';
import { freeName, neighbor, type Tab } from './tabs';
import { DEFAULT_STYLE, newId, type AppEdge, type AppNode, type DiagramFile, type DiagramKind } from './types';
import type { OpenDiagram, useOpenProject } from './useOpenProject';

type Canvas = EditorCore & {
  name: string;
  setName: (name: string) => void;
  setKind: (kind: DiagramKind) => void;
  setFitPending: Dispatch<SetStateAction<boolean>>;
  history: ReturnType<typeof useHistory>;
  /** Closes what belongs to the diagram that was shown before. */
  onShow: () => void;
};

/** Saving to files, and opening, creating, showing and closing diagrams. Each one has a tab of its own. */
export function useDocuments(canvas: Canvas, open: ReturnType<typeof useOpenProject>) {
  const { name, kind, style, setName, setKind, setNodes, setEdges, setStyle, setNotice, setFitPending, history, onShow } = canvas;
  const { setSavedKey, setFileKey, storageFailed, project, setActiveId, tabs, setTabs, parked, latest, persist, shownTabs, link, attachFile } = open;
  const { getNodes, getEdges, getViewport, setViewport } = useReactFlow<AppNode, AppEdge>();
  const fileInput = useRef<HTMLInputElement>(null);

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
      attachFile(next.link);
      setKind(next.kind);
      setNodes(next.nodes);
      setEdges(next.edges);
      setStyle(next.style);
      setName(next.name);
      onShow();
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
  const onCreate = (newKind: DiagramKind, withExample: boolean) => {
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

  const onOpenFile = async (event: ChangeEvent<HTMLInputElement>) => {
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

  return { fileInput, saveFile, loadDiagram, activate, closeTab, openAll, onCreate, onOpenFile, openFile };
}
