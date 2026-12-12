import { useState, type PointerEvent } from 'react';
import { useReactFlow } from '@xyflow/react';
import { GRID, type EditorCore } from './editorCore';
import { applyStyle, isLocked, patchStyle, resetStyle, styleOf, withFormat, withGroups, type CopiedStyle } from './format';
import type { Align, FormatTools, InspectorTab, Stack } from './Inspector';
import { orientEdges, tableSize } from './layout';
import { routeLinks } from './routes';
import { themeOf } from './themes';
import { newId, type AppEdge, type AppNode } from './types';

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

/** Changes to everything that is selected: order, alignment, size, look and groups. */
export function useSelection({ nodes, style, setNodes, setEdges, checkpoint, setNotice }: EditorCore) {
  const { getNodes } = useReactFlow<AppNode, AppEdge>();

  const deleteSelected = () => {
    checkpoint();
    const removed = new Set(getNodes().filter((n) => n.selected && !isLocked(n)).map((n) => n.id));
    setNodes((nds) => nds.filter((n) => !removed.has(n.id)));
    setEdges((eds) => eds.filter((e) => !e.selected && !removed.has(e.source) && !removed.has(e.target)));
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
  const selectGroup = (event: PointerEvent) => {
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
  return { deleteSelected, selectAll, restack, align, distribute, formatTools, selectGroup, completeGroups };
}
