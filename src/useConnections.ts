import { useCallback } from 'react';
import { addEdge, useReactFlow, type Connection, type FinalConnectionState } from '@xyflow/react';
import { columnIdFromHandle, pairKey, parentSide } from './ddl';
import { CONTAINER_SHAPES, LINK_PRESETS, YES_NO } from './diagramKinds';
import { growLifelines, nextMessageY, type EditorCore } from './editorCore';
import { tableSize } from './layout';
import { isRelation, newId, type AppEdge, type AppNode, type LinkData, type MessageEdge, type RelationData } from './types';

/** Drawing a line between two elements. */
export function useConnections({ kind, style, setNodes, setEdges, checkpoint }: EditorCore, addSelfMessage: (lifelineId: string) => void) {
  const { getNodes, getEdges } = useReactFlow<AppNode, AppEdge>();
  const onConnect = useCallback(
    (params: Connection) => {
      const sourceColumn = columnIdFromHandle(params.sourceHandle);
      const targetColumn = columnIdFromHandle(params.targetHandle);
      if (params.source === params.target && (params.sourceHandle === params.targetHandle || (sourceColumn && sourceColumn === targetColumn))) return;
      checkpoint();
      const all = getNodes();
      const source = all.find((n) => n.id === params.source);
      const target = all.find((n) => n.id === params.target);
      if (!source || !target) return;

      if (source.type === 'table' && target.type === 'table') {
        const from = source.data.columns.find((c) => c.id === sourceColumn);
        const to = target.data.columns.find((c) => c.id === targetColumn);
        if (!from || !to) return;
        // One relation per pair of columns, whichever side or direction it was drawn from.
        const pair = pairKey(from.id, to.id);
        const exists = getEdges().some(
          (e) => isRelation(e) && pairKey(columnIdFromHandle(e.sourceHandle), columnIdFromHandle(e.targetHandle)) === pair,
        );
        if (exists) return;
        // The "many" side is the table that holds the foreign key, even when the line was drawn from it.
        const reversed = parentSide(from, to, 'one', 'many') === 'target';
        const data: RelationData = { sourceCard: reversed ? 'many' : 'one', targetCard: reversed ? 'one' : 'many', label: '' };
        setEdges((eds) => addEdge<AppEdge>({ ...params, id: newId('e'), type: 'relation', data }, eds));
        return;
      }
      if (source.type === 'lifeline' && target.type === 'lifeline') {
        const message: MessageEdge = {
          ...params,
          id: newId('m'),
          type: 'message',
          data: { label: 'mensaje()', kind: 'sync', y: nextMessageY(all, getEdges()) },
        };
        const nextEdges = [...getEdges(), message];
        setEdges(nextEdges);
        setNodes((nds) => growLifelines(nds, nextEdges));
        return;
      }
      // Lines to a note are dashed; otherwise the kind's usual line.
      const isNote = (n: AppNode) => n.type === 'shape' && n.data.shape === 'note';
      const presets = LINK_PRESETS[kind];
      const data: LinkData = (isNote(source) || isNote(target)
        ? presets.find((p) => p.name === 'Línea de nota')
        : presets[0])?.data ?? presets[0].data;
      // The first two lines leaving a decision are labeled Yes and No (editable afterwards).
      let label = data.label;
      if (source.type === 'shape' && (source.data.shape === 'decision' || source.data.shape === 'gateway') && YES_NO[kind]) {
        const used = getEdges().filter((e) => e.type === 'link' && e.source === source.id).map((e) => e.data?.label);
        const [yes, no] = YES_NO[kind];
        label = !used.includes(yes) ? yes : !used.includes(no) ? no : '';
      }
      setEdges((eds) => addEdge<AppEdge>({ ...params, id: newId('e'), type: 'link', data: { ...data, label } }, eds));
    },
    [checkpoint, getNodes, getEdges, kind, setEdges, setNodes],
  );

  /**
   * Dropping a new line anywhere on a figure (not only on one of its points) also connects it.
   * The target side is the one facing where the line comes from. Tables still need a column.
   */
  const onConnectEnd = useCallback(
    (_: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid || !('fromNode' in state) || !state.fromNode || !state.fromHandle || !state.to) return;
      const { x, y } = state.to;
      const all = getNodes();
      const target = [...all].reverse().find((n) => {
        if (n.type === 'table' || (n.type === 'shape' && CONTAINER_SHAPES.has(n.data.shape))) return false;
        const size = tableSize(n, style.fontSize);
        return x >= n.position.x && x <= n.position.x + size.width && y >= n.position.y && y <= n.position.y + size.height;
      });
      if (!target) return;
      const sourceId = state.fromNode.id;
      if (target.type === 'lifeline') {
        if (target.id === sourceId) addSelfMessage(sourceId);
        else onConnect({ source: sourceId, sourceHandle: state.fromHandle.id ?? 'h', target: target.id, targetHandle: 'h' });
        return;
      }
      if (target.id === sourceId) return;
      const source = all.find((n) => n.id === sourceId);
      const a = source ? tableSize(source, style.fontSize) : { width: 0, height: 0 };
      const b = tableSize(target, style.fontSize);
      const dx = target.position.x + b.width / 2 - ((source?.position.x ?? 0) + a.width / 2);
      const dy = target.position.y + b.height / 2 - ((source?.position.y ?? 0) + a.height / 2);
      const targetHandle =
        Math.abs(dx) / (a.width + b.width) >= Math.abs(dy) / (a.height + b.height) ? (dx >= 0 ? 'l' : 'r') : dy >= 0 ? 't' : 'b';
      onConnect({ source: sourceId, sourceHandle: state.fromHandle.id ?? null, target: target.id, targetHandle });
    },
    [getNodes, onConnect, style.fontSize],
  );
  return { onConnect, onConnectEnd };
}
