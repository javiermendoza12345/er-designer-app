import { useCallback, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import type { EditorCore } from './editorCore';
import { tableSize } from './layout';
import type { Hit } from './search';
import type { AppEdge, AppNode } from './types';

/** The search box, and going to what it finds. */
export function useSearch({ style, setNodes, setEdges }: EditorCore) {
  const { getNodes, getZoom, setCenter } = useReactFlow<AppNode, AppEdge>();
  const [searching, setSearching] = useState(false);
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
  return { searching, openSearch, closeSearch, goToHit };
}
