import { plainNote } from './noteText';
import type { AppNode } from './types';

export type Hit = {
  nodeId: string;
  /** Set when the match is a column of the table. */
  columnId?: string;
  title: string;
  detail: string;
};

/** Lower case and without accents, so "pais" finds "País". */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** How well a name matches: 0 is the same, higher is worse, null is no match. */
function rank(name: string, query: string): number | null {
  const at = plain(name).indexOf(query);
  if (at < 0) return null;
  if (at === 0) return plain(name).length === query.length ? 0 : 1;
  return /[^a-z0-9]/.test(plain(name)[at - 1]) ? 2 : 3; // start of a word, or the middle of one
}

/** Finds elements, and table columns, by name. "TABLE.COL" looks for a column of that table. */
export function searchDiagram(nodes: AppNode[], text: string): Hit[] {
  const query = plain(text.trim());
  if (!query) return [];
  const found: (Hit & { score: number })[] = [];
  const add = (score: number | null, hit: Hit) => score !== null && found.push({ ...hit, score });
  for (const n of nodes) {
    if (n.type === 'table') {
      add(rank(n.data.name, query), { nodeId: n.id, title: n.data.name, detail: `Tabla · ${n.data.columns.length} columnas` });
      for (const c of n.data.columns) {
        const score = query.includes('.') ? rank(`${n.data.name}.${c.name}`, query) : rank(c.name, query);
        // With the same match, tables go before columns.
        add(score === null ? null : score + 0.5, { nodeId: n.id, columnId: c.id, title: c.name, detail: [n.data.name, c.type].filter(Boolean).join(' · ') });
      }
    } else if (n.type === 'umlClass') {
      add(rank(n.data.name, query), { nodeId: n.id, title: n.data.name, detail: 'Clase' });
      for (const member of `${n.data.attributes}\n${n.data.methods}`.split('\n')) {
        const score = rank(member, query);
        add(score === null ? null : score + 0.5, { nodeId: n.id, title: member.trim(), detail: n.data.name });
      }
    } else if (n.type === 'dataTable') {
      const name = n.data.title || 'Tabla de datos';
      add(rank(name, query), { nodeId: n.id, title: name, detail: `Tabla de datos · ${n.data.rows.length} filas` });
      for (const text of new Set([...n.data.columns, ...n.data.rows.flat()])) {
        const score = rank(text, query);
        add(score === null ? null : score + 0.5, { nodeId: n.id, title: text.replace(/\s+/g, ' ').trim(), detail: name });
      }
    } else if (n.type === 'gantt') {
      const name = n.data.title || 'Plan de trabajo';
      add(rank(name, query), { nodeId: n.id, title: name, detail: `Plan · ${n.data.tasks.length} filas` });
      for (const t of n.data.tasks) {
        const score = rank(t.name, query);
        add(score === null ? null : score + 0.5, { nodeId: n.id, title: t.name, detail: `${name} · ${t.start}` });
      }
    } else {
      const label = (n.type === 'lifeline' ? n.data.name : n.data.shape === 'note' ? plainNote(n.data) : n.data.label).replace(/\s+/g, ' ').trim();
      add(rank(label, query), { nodeId: n.id, title: label, detail: n.type === 'lifeline' ? 'Participante' : 'Figura' });
    }
  }
  return found.sort((a, b) => a.score - b.score || a.title.localeCompare(b.title)).map(({ score: _, ...hit }) => hit);
}
