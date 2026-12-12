import { cardinalityConflict, columnIdFromHandle } from './ddl';
import { isRelation, type AppEdge, type TableNode } from './types';

/** The arrow and the SQL follow the FK column; warns when the chosen cardinality says otherwise. */
export function relationWarning(edge: AppEdge | undefined, tables: TableNode[]): string | undefined {
  if (!edge || !isRelation(edge)) return undefined;
  const source = tables.find((t) => t.id === edge.source);
  const target = tables.find((t) => t.id === edge.target);
  const sourceCol = source?.data.columns.find((c) => c.id === columnIdFromHandle(edge.sourceHandle));
  const targetCol = target?.data.columns.find((c) => c.id === columnIdFromHandle(edge.targetHandle));
  if (!source || !target || !sourceCol || !targetCol) return undefined;
  const sourceCard = edge.data?.sourceCard ?? 'one';
  const targetCard = edge.data?.targetCard ?? 'many';
  const many = (c: string) => c === 'many' || c === 'zero-many';
  if (many(sourceCard) && many(targetCard)) {
    return 'Los dos lados son «muchos»: una FK no puede expresar eso. Cambia uno de los lados a «Uno» o «Cero o uno».';
  }
  const parent = cardinalityConflict(sourceCol, targetCol, sourceCard, targetCard);
  if (!parent) return undefined;
  const [parentTable, childTable, childCol] =
    parent === 'source' ? [source, target, targetCol] : [target, source, sourceCol];
  return `La FK está en ${childTable.data.name}.${childCol.name}, así que ${parentTable.data.name} es la tabla referenciada (lado «uno»), pero la cardinalidad dice lo contrario. Pulsa ⇄ Invertir para corregirla.`;
}
