import { useRef, type RefObject } from 'react';
import { useReactFlow } from '@xyflow/react';
import { CONTAINER_SHAPES } from './diagramKinds';
import type { EditorCore } from './editorCore';
import { withFormat } from './format';
import { snapshotOf, type Snapshot } from './history';
import { tableSize } from './layout';
import { newId, type AppEdge, type AppNode } from './types';

/** Copying, pasting and duplicating the selected elements, also from one tab to another. */
export function useClipboard({ style, setNodes, setEdges, checkpoint }: EditorCore, project: RefObject<{ id: string }>) {
  const { getNodes, getEdges, screenToFlowPosition } = useReactFlow<AppNode, AppEdge>();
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
  return { clipboard, copySelection, paste, duplicate };
}
