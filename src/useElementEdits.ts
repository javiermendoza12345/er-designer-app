import { useReactFlow } from '@xyflow/react';
import { growLifelines, nextMessageY, type EditorCore } from './editorCore';
import {
  isMessage,
  isRelation,
  newId,
  type AppEdge,
  type AppNode,
  type ClassData,
  type Column,
  type DataTableData,
  type GanttData,
  type LifelineData,
  type LinkData,
  type MessageData,
  type MessageEdge,
  type RelationData,
  type ShapeData,
  type TableData,
} from './types';

/** Changes to the content of one element or line, from the right panel. */
export function useElementEdits({ setNodes, setEdges }: EditorCore) {
  const { getNodes, getEdges } = useReactFlow<AppNode, AppEdge>();
  const updateTable = (id: string, patch: Partial<TableData>) =>
    setNodes((nds) => nds.map((n) => (n.id === id && n.type === 'table' ? { ...n, data: { ...n.data, ...patch } } : n)));

  const updateElement = (id: string, patch: Partial<ShapeData & ClassData & LifelineData & DataTableData & GanttData>) =>
    setNodes((nds) => nds.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...patch } } as AppNode) : n)));

  // Functional update so quick successive edits to different columns never overwrite each other.
  const updateColumn = (tableId: string, columnId: string, patch: Partial<Column>) =>
    setNodes((nds) =>
      nds.map((n) =>
        n.id === tableId && n.type === 'table'
          ? {
              ...n,
              data: { ...n.data, columns: n.data.columns.map((c) => (c.id === columnId ? { ...c, ...patch } : c)) },
            }
          : n,
      ),
    );

  const removeColumnEdges = (tableId: string, columnId: string) =>
    setEdges((eds) =>
      eds.filter(
        (e) =>
          !(e.source === tableId && e.sourceHandle?.startsWith(`${columnId}-`)) &&
          !(e.target === tableId && e.targetHandle?.startsWith(`${columnId}-`)),
      ),
    );

  const updateRelation = (id: string, patch: Partial<RelationData>) =>
    setEdges((eds) => {
      const group = eds.find((e) => e.id === id && isRelation(e))?.data;
      const fkGroup = group && 'fkGroup' in group ? group.fkGroup : undefined;
      // Name and ON DELETE belong to the whole (possibly composite) foreign key.
      const shared: Partial<RelationData> = {};
      if ('constraintName' in patch) shared.constraintName = patch.constraintName;
      if ('onDelete' in patch) shared.onDelete = patch.onDelete;
      return eds.map((e) => {
        if (!isRelation(e)) return e;
        const base = { sourceCard: 'one' as const, targetCard: 'many' as const, label: '', ...e.data };
        if (e.id === id) return { ...e, data: { ...base, ...patch } };
        if (fkGroup && e.data?.fkGroup === fkGroup && Object.keys(shared).length) return { ...e, data: { ...base, ...shared } };
        return e;
      });
    });

  const updateLink = (id: string, patch: Partial<LinkData>) =>
    setEdges((eds) => eds.map((e) => (e.id === id && e.type === 'link' && e.data ? { ...e, data: { ...e.data, ...patch } } : e)));

  const updateMessage = (id: string, patch: Partial<MessageData>) => {
    const next = getEdges().map((e) => (e.id === id && isMessage(e) && e.data ? { ...e, data: { ...e.data, ...patch } } : e));
    setEdges(next);
    if ('y' in patch) setNodes((nds) => growLifelines(nds, next));
  };

  /** Swaps a message's height with the one just above or below it. */
  const moveMessage = (id: string, delta: -1 | 1) => {
    const messages = getEdges()
      .filter(isMessage)
      .sort((a, b) => (a.data?.y ?? 0) - (b.data?.y ?? 0));
    const index = messages.findIndex((m) => m.id === id);
    const other = messages[index + delta];
    if (index < 0 || !other) return;
    const y1 = messages[index].data?.y ?? 0;
    const y2 = other.data?.y ?? 0;
    setEdges((eds) =>
      eds.map((e) => {
        if (!isMessage(e) || !e.data) return e;
        if (e.id === id) return { ...e, data: { ...e.data, y: y2 } };
        if (e.id === other.id) return { ...e, data: { ...e.data, y: y1 } };
        return e;
      }),
    );
  };

  const reverseMessage = (id: string) =>
    setEdges((eds) =>
      eds.map((e) =>
        e.id === id ? { ...e, source: e.target, target: e.source, sourceHandle: e.targetHandle, targetHandle: e.sourceHandle } : e,
      ),
    );

  const addSelfMessage = (lifelineId: string) => {
    const message: MessageEdge = {
      id: newId('m'),
      type: 'message',
      source: lifelineId,
      sourceHandle: 'h',
      target: lifelineId,
      targetHandle: 'h',
      data: { label: 'mensaje()', kind: 'sync', y: nextMessageY(getNodes(), getEdges()) },
    };
    const next = [...getEdges(), message];
    setEdges(next);
    setNodes((nds) => growLifelines(nds, next));
  };
  return { updateTable, updateElement, updateColumn, removeColumnEdges, updateRelation, updateLink, updateMessage, moveMessage, reverseMessage, addSelfMessage };
}
