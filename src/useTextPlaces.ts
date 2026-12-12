import { createContext, useMemo, useRef } from 'react';
import type { InternalNode } from '@xyflow/react';
import { relationLanes, relationTexts } from './lanes';
import { keepSame, titlePlaces, type TitlePlace } from './textPlaces';
import type { AppEdge, AppNode, DiagramStyle } from './types';

/** The frames whose title leaves room for a line. */
export const FrameTitlesContext = createContext<Map<string, TitlePlace>>(new Map());

/** Where the relations and the texts on the canvas go, recomputed when elements move or are measured. */
export function useTextPlaces(nodes: AppNode[], edges: AppEdge[], getInternalNode: (id: string) => InternalNode<AppNode> | undefined, style: DiagramStyle) {
  const { relationNotation: notation = 'crow', rounded = false, fontSize } = style;
  // Parallel lines never sit on top of each other.
  const lanes = useMemo(() => relationLanes(nodes, edges, getInternalNode), [nodes, edges, getInternalNode]);
  const texts = useMemo(() => relationTexts(nodes, edges, lanes, getInternalNode, { notation, rounded, fontSize }), [nodes, edges, lanes, getInternalNode, notation, rounded, fontSize]);
  const titles = useMemo(() => titlePlaces(nodes, edges, fontSize), [nodes, edges, fontSize]);
  const shown = useRef({ texts, titles });
  shown.current = { texts: keepSame(shown.current.texts, texts), titles: keepSame(shown.current.titles, titles) };
  return { lanes, texts: shown.current.texts, titles: shown.current.titles };
}
