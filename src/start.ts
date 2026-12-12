import { diagramHash, loadFromBrowser, sampleDiagram } from './io';
import { loadTabs } from './tabs';
import { newId, type DiagramFile } from './types';

/** What the editor opens with. */
export type Start = { file: DiagramFile; projectId: string; savedHash: string | null };

export const sampleStart = (): Start => ({ file: sampleDiagram(), projectId: newId('p'), savedHash: null });

/** What was open the last time; null when it has to be read from the project database. */
export function quickStart(): Start | null {
  const draft = loadFromBrowser();
  const own = loadTabs().find((t) => t.id === draft.projectId);
  // Nobody has edited it yet: it is still not a recent project.
  if (draft.file && own?.file && diagramHash(own.file) === diagramHash(draft.file)) return { file: draft.file, projectId: own.id, savedHash: null };
  if (draft.file) return { file: draft.file, projectId: draft.projectId ?? newId('p'), savedHash: draft.savedHash ?? diagramHash(draft.file) };
  return draft.projectId ? null : sampleStart();
}
