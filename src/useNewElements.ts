import { useCallback, type DragEvent } from 'react';
import { useReactFlow } from '@xyflow/react';
import { CONTAINER_SHAPES, PALETTE, createElement } from './diagramKinds';
import type { EditorCore } from './editorCore';
import { tableSize } from './layout';
import { addTopic, isTopic } from './mindmap';
import { openForWriting } from './ShapeNode';
import { DND_MIME } from './Sidebar';
import { isLane } from './swimlanes';
import { themeNode, themeOf } from './themes';
import type { AppEdge, AppNode } from './types';

/** Adding elements from the palette, by dragging them or with a click. */
export function useNewElements({ kind, nodes, edges, style, setNodes, setEdges, checkpoint }: EditorCore) {
  const { screenToFlowPosition, flowToScreenPosition, getZoom, setCenter } = useReactFlow<AppNode, AppEdge>();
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
  return { onDragOver, onDrop, addTopicTo, addInCenter };
}
