import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppEdge, AppNode, DiagramStyle } from './types';

/** What undo/redo and copy/paste store: the diagram content, without selection or measured sizes. */
export type Snapshot = { nodes: AppNode[]; edges: AppEdge[]; style?: DiagramStyle };

const MAX_STEPS = 100;
/** The history of one diagram, kept while another one is on the canvas. */
export type HistoryState = { past: string[]; future: string[]; current: string | null };
/** Edits closer together than this (typing, nudging) become one undo step. */
const GROUP_MS = 300;

export function snapshotOf(nodes: AppNode[], edges: AppEdge[], style?: DiagramStyle): Snapshot {
  return {
    ...(style ? { style } : {}),
    nodes: nodes.map(({ id, type, position, data, width, height }) => ({ id, type, position, data, width, height }) as AppNode),
    edges: edges.map(
      ({ id, type, source, target, sourceHandle, targetHandle, data }) =>
        ({ id, type, source, target, sourceHandle, targetHandle, data }) as AppEdge,
    ),
  };
}

/**
 * Undo/redo history of the diagram. Changes are recorded automatically a moment after they stop
 * (never in the middle of a drag, nor while `paused`, used for live previews); `apply` puts a recorded state back on the canvas.
 */
export function useHistory(nodes: AppNode[], edges: AppEdge[], apply: (snapshot: Snapshot) => void, style?: DiagramStyle, paused = false) {
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const current = useRef<string | null>(null);
  const latest = useRef({ nodes, edges, style, paused });
  latest.current = { nodes, edges, style, paused };
  // Re-render the toolbar buttons when the stacks change.
  const [, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);

  /** Records the latest state if it differs from the last recorded one. */
  const record = useCallback(() => {
    const { nodes: n, edges: e, style: s, paused: isPaused } = latest.current;
    if (isPaused) return false;
    if (n.some((node) => node.dragging || node.resizing)) return false;
    const state = JSON.stringify(snapshotOf(n, e, s));
    if (state === current.current) return false;
    if (current.current !== null) {
      past.current.push(current.current);
      if (past.current.length > MAX_STEPS) past.current.shift();
      future.current = [];
    }
    current.current = state;
    bump();
    return true;
  }, []);

  useEffect(() => {
    const timer = setTimeout(record, GROUP_MS);
    return () => clearTimeout(timer);
  }, [nodes, edges, style, paused, record]);

  const undo = useCallback(() => {
    record(); // keep an edit made just now, so undo removes exactly that edit
    const previous = past.current.pop();
    if (previous === undefined || current.current === null) return;
    future.current.push(current.current);
    current.current = previous;
    apply(JSON.parse(previous));
    bump();
  }, [apply, record]);

  const redo = useCallback(() => {
    record();
    const next = future.current.pop();
    if (next === undefined || current.current === null) return;
    past.current.push(current.current);
    current.current = next;
    apply(JSON.parse(next));
    bump();
  }, [apply, record]);

  const take = useCallback((): HistoryState => {
    record();
    return { past: past.current, future: future.current, current: current.current };
  }, [record]);

  /** Another diagram goes on the canvas: continues its own history, or starts a new one. */
  const switchTo = useCallback((state?: HistoryState) => {
    past.current = state?.past ?? [];
    future.current = state?.future ?? [];
    current.current = state?.current ?? null;
    bump();
  }, []);

  /** `checkpoint` closes the current step: call it right before a discrete action (paste, connect…). */
  return { undo, redo, take, switchTo, checkpoint: record, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}
