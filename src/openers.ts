/** Opens a file whatever its format: this editor's .json, draw.io or Mermaid. */
import { isDrawio, parseDrawio } from './drawioImport';
import { parseDiagramFile } from './io';
import { isMermaid, parseMermaid } from './mermaidImport';
import type { DiagramFile } from './types';

/** Extensions the file pickers offer. */
export const OPEN_EXTENSIONS = ['.json', '.drawio', '.xml', '.svg', '.mmd', '.mermaid', '.md'];

/** `own` is false for the formats of other programs: those files are read, but never written over. */
export type Opened = { files: DiagramFile[]; warnings: string[]; own: boolean };

export async function openAny(text: string, fileName = ''): Promise<Opened> {
  const name = fileName.replace(/(?:\.(?:drawio|xml|svg|mmd|mermaid|md|json|txt))+$/i, '') || 'diagrama';
  if (isDrawio(text)) return { ...(await parseDrawio(text, name)), own: false };
  // A .json may hold any text, also Mermaid's, so it is looked at first.
  if (!/^\s*[{[]/.test(text.replace(/^\uFEFF/, '')) && isMermaid(text)) {
    const result = parseMermaid(text, name);
    if (!result.files.length) throw new Error(result.warnings.join('\n'));
    return { ...result, own: false };
  }
  if (/\.(?:md|mmd|mermaid)$/i.test(fileName)) throw new Error('Ese archivo no tiene diagramas de Mermaid.');
  return { files: [parseDiagramFile(text)], warnings: [], own: true };
}
