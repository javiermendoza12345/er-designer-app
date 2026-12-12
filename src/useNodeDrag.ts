import { useCallback, useRef } from 'react';
import { useReactFlow, type NodeChangeset, type XYPosition } from '@xyflow/react';
import { contentsOf } from './arrange';
import { CONTAINER_SHAPES, NESTED_KINDS } from './diagramKinds';
import type { EditorCore } from './editorCore';
import { isLocked, plainNode } from './format';
import { orientEdges } from './layout';
import { branchOf, isTopic } from './mindmap';
import { routeLinks } from './routes';
import { isLane, laneOwners, stackLanes } from './swimlanes';
import type { AppEdge, AppNode } from './types';

/** Moving elements: what goes with them, and their lines when they are dropped. */
export function useNodeDrag({ kind, style, setNodes, setEdges }: EditorCore, onNodesChange: (changes: NodeChangeset<AppNode>) => void) {
  const { getNodes, getEdges } = useReactFlow<AppNode, AppEdge>();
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
  return { handleNodesChange, onNodeDragStart, onNodeDrag, onNodeDragStop };
}
