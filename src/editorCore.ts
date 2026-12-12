import type { Dispatch, SetStateAction } from 'react';
import { createElement, lifelineHeaderHeight } from './diagramKinds';
import { newGantt } from './gantt';
import { plainNote } from './noteText';
import { isMessage, type AppEdge, type AppNode, type DiagramKind, type DiagramStyle } from './types';

/** The diagram on the canvas and how to change it: what the parts of the editor share. */
export type EditorCore = {
  kind: DiagramKind;
  nodes: AppNode[];
  edges: AppEdge[];
  style: DiagramStyle;
  setNodes: Dispatch<SetStateAction<AppNode[]>>;
  setEdges: Dispatch<SetStateAction<AppEdge[]>>;
  setStyle: Dispatch<SetStateAction<DiagramStyle>>;
  /** Notes the diagram in the history before a change. */
  checkpoint: () => void;
  /** Shows a short message in the top bar. */
  setNotice: (notice: { text: string } | null) => void;
};

/** Size of the squares elements snap to. */
export const GRID = 20;
const MESSAGE_GAP = 40;

/** Text that identifies an element in the properties panel (table, class or participant name, shape text). */
export function elementName(node: AppNode): string {
  if (node.type === 'shape') return (node.data.shape === 'note' ? plainNote(node.data) : node.data.label).split('\n')[0] || node.data.shape;
  if (node.type === 'dataTable') return node.data.title || 'Tabla de datos';
  if (node.type === 'gantt') return node.data.title || 'Plan de trabajo';
  return node.data.name;
}

/** A mind map starts with its central topic and a Gantt with a plan to fill in; the others start empty. */
export function startingNodes(kind: DiagramKind): AppNode[] {
  if (kind === 'gantt') return [newGantt({ x: 0, y: 0 })];
  if (kind === 'mindmap') return [createElement('mindroot', { x: 0, y: 0 }, 0)!];
  return [];
}

/** Height for a new sequence message: below the last one, or under the participants' headers. */
export function nextMessageY(nodes: AppNode[], edges: AppEdge[]): number {
  const ys = edges.filter(isMessage).map((e) => e.data?.y ?? 0);
  if (ys.length) return Math.max(...ys) + MESSAGE_GAP;
  const lifelines = nodes.filter((n) => n.type === 'lifeline');
  if (!lifelines.length) return 100;
  return Math.max(...lifelines.map((n) => n.position.y + lifelineHeaderHeight(n.type === 'lifeline' && n.data.actor))) + 40;
}

/** Makes every lifeline long enough to reach the lowest message. */
export function growLifelines(nodes: AppNode[], edges: AppEdge[]): AppNode[] {
  const ys = edges.filter(isMessage).map((e) => (e.data?.y ?? 0) + (e.source === e.target ? 26 : 0));
  if (!ys.length) return nodes;
  const bottom = Math.max(...ys) + 50;
  let changed = false;
  const next = nodes.map((n) => {
    if (n.type !== 'lifeline') return n;
    const height = n.height ?? 360;
    if (n.position.y + height >= bottom) return n;
    changed = true;
    return { ...n, height: bottom - n.position.y };
  });
  return changed ? next : nodes;
}
