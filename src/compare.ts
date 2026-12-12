/**
 * Differences between two versions of an ER diagram, and the script that takes a database from the first one
 * to the second. Tables and columns are matched by name and, if the name is not there, by their identifier:
 * the same element with another name was renamed.
 */
import {
  addColumn,
  addForeignKey,
  bareName,
  buildModel,
  columnDefinition,
  columnIdFromHandle,
  createTable,
  quoteText,
  scriptHeader,
  sqlServerComment,
  type SqlColumn,
  type SqlConstraint,
  type SqlForeignKey,
  type SqlModel,
  type SqlTable,
} from './ddl';
import { DIALECT_LABELS, sameType, type Dialect } from './dialects';
import type { RelationEdge, TableNode } from './types';

export type Version = { name: string; nodes: TableNode[]; edges: RelationEdge[]; dialect: Dialect };

type Pair<T> = { before: T; after: T };
export type ColumnChange = Pair<SqlColumn> & {
  renamed: boolean;
  type: boolean;
  /** NULL to NOT NULL or the other way round. */
  nulls: boolean;
  defaultValue: boolean;
  identity: boolean;
  comment: boolean;
};
/** `kept`: the ones that are the same in both. */
type ConstraintChange<T> = { added: T[]; removed: T[]; kept: Pair<T>[] };
export type TableChange = Pair<SqlTable> & {
  renamed: boolean;
  comment: boolean;
  columnsAdded: SqlColumn[];
  columnsRemoved: SqlColumn[];
  columnsChanged: ColumnChange[];
  /** The primary key has other columns (or another name written by the user). */
  pk: boolean;
  uniques: ConstraintChange<SqlConstraint>;
  checks: ConstraintChange<SqlTable['checks'][number]>;
};
export type Comparison = {
  before: SqlModel;
  after: SqlModel;
  added: SqlTable[];
  removed: SqlTable[];
  changed: TableChange[];
  fks: ConstraintChange<SqlForeignKey>;
  warnings: string[];
};

const upper = (name: string) => bareName(name).toUpperCase();

/** The pairs that are the same element in both lists, by name first and then by id. */
function match<T extends { id: string; name: string }>(before: T[], after: T[]): { pairs: Pair<T>[]; added: T[]; removed: T[] } {
  const left = new Set(before);
  const pairs: Pair<T>[] = [];
  const added: T[] = [];
  const take = (item: T, found: T | undefined) => {
    if (!found) return false;
    left.delete(found);
    pairs.push({ before: found, after: item });
    return true;
  };
  const waiting = after.filter((item) => !take(item, [...left].find((b) => upper(b.name) === upper(item.name))));
  for (const item of waiting) if (!take(item, [...left].find((b) => b.id === item.id))) added.push(item);
  // In the order of the new version.
  pairs.sort((a, b) => after.indexOf(a.after) - after.indexOf(b.after));
  return { pairs, added, removed: [...left] };
}

/** A version without the columns marked as about to be removed: in the new one they are already gone. */
function withoutMarked(version: Version): Version {
  const gone = new Set(version.nodes.flatMap((n) => n.data.columns.filter((c) => c.status === 'remove').map((c) => c.id)));
  if (!gone.size) return version;
  return {
    ...version,
    nodes: version.nodes.map((n) => ({
      ...n,
      data: {
        ...n.data,
        columns: n.data.columns.filter((c) => !gone.has(c.id)),
        uniques: n.data.uniques?.filter((u) => !u.columnIds.some((id) => gone.has(id))),
      },
    })),
    edges: version.edges.filter((e) => !gone.has(columnIdFromHandle(e.sourceHandle) ?? '') && !gone.has(columnIdFromHandle(e.targetHandle) ?? '')),
  };
}

const listed = (names: string[]) => names.map(upper).join(',');
const expressionKey = (text: string) => text.replace(/\s+/g, '').toUpperCase();

/** What is only in one of the two lists. */
function difference<T>(before: T[], after: T[], keyBefore: (item: T) => string, keyAfter: (item: T) => string, sameName: (a: T, b: T) => boolean): ConstraintChange<T> {
  const left = [...before];
  const kept: Pair<T>[] = [];
  const added = after.filter((item) => {
    const at = left.findIndex((b) => keyBefore(b) === keyAfter(item) && sameName(b, item));
    if (at < 0) return true;
    kept.push({ before: left.splice(at, 1)[0], after: item });
    return false;
  });
  return { added, removed: left, kept };
}

/** Names made up here do not count: they only change because the table's name did. */
const sameName = (a: { name: string; explicit: boolean }, b: { name: string; explicit: boolean }) => !a.explicit || !b.explicit || upper(a.name) === upper(b.name);

export function compareVersions(before: Version, after: Version, options: { dialect: Dialect; schema: string }): Comparison {
  const next = withoutMarked(after);
  const model = (v: Version) => buildModel(v.nodes, v.edges, { schema: options.schema, dialect: options.dialect, from: v.dialect });
  const [a, b] = [model(before), model(next)];
  // What is wrong with the old version is already in the database.
  const warnings = b.warnings.filter((w) => !w.includes('se generó entre'));
  const { pairs, added, removed } = match(a.tables, b.tables);

  const changed: TableChange[] = [];
  /** New name of every old table and column, to compare the constraints that mention them. */
  const tableNow = new Map<SqlTable, SqlTable>();
  const columnNow = new Map<SqlTable, Map<string, string>>();
  for (const pair of pairs) {
    tableNow.set(pair.before, pair.after);
    // Written with other capital letters it is the same table, with the name the database already has.
    if (upper(pair.before.name) === upper(pair.after.name)) Object.assign(pair.after, { name: pair.before.name, full: pair.before.full });
    const columns = match(pair.before.columns, pair.after.columns);
    const now = new Map(columns.pairs.map((c) => [upper(c.before.name), c.after.name]));
    columnNow.set(pair.before, now);
    // Tables of another script: this one does not change them.
    if (pair.before.external || pair.after.external) continue;
    const renamedList = (names: string[]) => listed(names.map((n) => now.get(upper(n)) ?? n));
    const [pkBefore, pkAfter] = [pair.before.pk, pair.after.pk];
    const change: TableChange = {
      ...pair,
      renamed: upper(pair.before.name) !== upper(pair.after.name),
      comment: pair.before.comment !== pair.after.comment,
      columnsAdded: columns.added,
      columnsRemoved: columns.removed,
      columnsChanged: columns.pairs
        .map((c) => ({
          ...c,
          renamed: upper(c.before.name) !== upper(c.after.name),
          type: !sameType(c.before.type, c.after.type, options.dialect),
          nulls: c.before.notNull !== c.after.notNull,
          defaultValue: c.before.defaultValue !== c.after.defaultValue,
          identity: c.before.identity !== c.after.identity,
          comment: c.before.comment !== c.after.comment,
        }))
        .filter((c) => c.renamed || c.type || c.nulls || c.defaultValue || c.identity || c.comment),
      pk: renamedList(pkBefore?.columns ?? []) !== listed(pkAfter?.columns ?? []) || (!!pkBefore && !!pkAfter && options.dialect !== 'mysql' && !sameName(pkBefore, pkAfter)),
      uniques: difference(pair.before.uniques, pair.after.uniques, (u) => renamedList(u.columns), (u) => listed(u.columns), sameName),
      checks: difference(pair.before.checks, pair.after.checks, (c) => expressionKey(c.expression), (c) => expressionKey(c.expression), sameName),
    };
    const { renamed, comment, columnsAdded, columnsRemoved, columnsChanged, pk, uniques, checks } = change;
    if (renamed || comment || pk || [columnsAdded, columnsRemoved, columnsChanged, uniques.added, uniques.removed, checks.added, checks.removed].some((l) => l.length)) changed.push(change);
  }

  const fkKey = (fk: SqlForeignKey, old: boolean) => {
    const names = (table: SqlTable, columns: string[]) => {
      const now = old ? columnNow.get(table) : undefined;
      // The pairs may be listed in another order.
      return columns.map((c) => upper(now?.get(upper(c)) ?? c));
    };
    const [child, parent] = [names(fk.child, fk.columns), names(fk.parent, fk.parentColumns)];
    const tables = [fk.child, fk.parent].map((t) => upper((old ? (tableNow.get(t) ?? t) : t).name));
    return [...tables, ...child.map((c, i) => `${c}=${parent[i]}`).sort((x, y) => x.localeCompare(y)), fk.onDelete].join('|');
  };
  const fks = difference(a.fks, b.fks, (fk) => fkKey(fk, true), (fk) => fkKey(fk, false), sameName);
  return {
    before: a,
    after: b,
    added: added.filter((t) => !t.external),
    removed: removed.filter((t) => !t.external),
    changed,
    fks,
    warnings,
  };
}

export const hasChanges = (c: Comparison) => c.added.length + c.removed.length + c.changed.length + c.fks.added.length + c.fks.removed.length > 0;

/** What changed in a column, in words. */
export function describeColumn(c: ColumnChange): string {
  const value = (text: string) => text || '(ninguno)';
  return [
    c.renamed && `se llamaba ${bareName(c.before.name)}`,
    c.type && `tipo: ${value(c.before.type)} → ${value(c.after.type)}`,
    c.nulls && (c.after.notNull ? 'ahora es obligatoria' : 'ahora acepta nulos'),
    c.defaultValue && `valor por defecto: ${value(c.before.defaultValue)} → ${value(c.after.defaultValue)}`,
    c.identity && (c.after.identity ? 'ahora es autonumérica' : 'ya no es autonumérica'),
    c.comment && 'cambió su comentario',
  ]
    .filter(Boolean)
    .join('; ');
}

// ---------------------------------------------------------------------------
// The script
// ---------------------------------------------------------------------------

export type AlterOptions = {
  /** Writes what deletes data ready to run; otherwise it goes as a comment. */
  includeDrops: boolean;
};

export function generateAlter(comparison: Comparison, names: { before: string; after: string }, { includeDrops }: AlterOptions): { sql: string; warnings: string[] } {
  const { before, after, changed } = comparison;
  const { dialect } = after;
  const warnings = [...comparison.warnings];
  const schema = after.schema && `${after.schema}.`;
  const out: string[] = scriptHeader(`Cambios para ${DIALECT_LABELS[dialect]} generados por ER Designer`, names.after, [`-- Antes:    ${names.before.replace(/[\r\n]+/g, ' ')}`]);
  // In SQL Server a statement cannot use a column added in its same batch.
  const ends = (statements: string[]) => (dialect === 'sqlserver' ? statements.flatMap((s) => [s, 'GO']) : statements);
  const section = (title: string, statements: string[]) => {
    if (statements.length) out.push(`-- ${title}`, ...ends(statements), '');
  };
  const madeUp = new Set<string>();
  /** Name of something to drop: when the diagram does not have it, it is the one this editor gives. */
  const nameOf = (c: { name: string; explicit: boolean }) => {
    if (!c.explicit) madeUp.add(c.name);
    return c.name;
  };

  const gone = new Set(comparison.removed);
  // 1. Constraints that get in the way. Some did not change, but use a key or a column that does.
  const rebuilt = rebuiltConstraints(comparison);
  const dropFks = [...comparison.fks.removed.filter((fk) => !gone.has(fk.child)), ...rebuilt.fks.map((fk) => fk.before)]
    .map((fk) => `ALTER TABLE ${fk.child.full} DROP ${dialect === 'mysql' ? 'FOREIGN KEY' : 'CONSTRAINT'} ${nameOf(fk)};`);
  section('Llaves foráneas que ya no están o cambiaron', dropFks);
  section(
    'Restricciones que ya no están o cambiaron',
    changed.flatMap((t) => {
      const table = `ALTER TABLE ${t.before.full}`;
      const drop = (what: string, c: { name: string; explicit: boolean }) => `${table} DROP ${dialect === 'mysql' ? what : 'CONSTRAINT'} ${nameOf(c)};`;
      const again = rebuilt.of(t);
      const lines = [...t.uniques.removed, ...again.uniques.map((u) => u.before)].map((u) => drop('INDEX', u));
      lines.push(...[...t.checks.removed, ...again.checks.map((c) => c.before)].map((c) => drop('CHECK', c)));
      // In MySQL the old key and the new one go in the same statement, for the sake of AUTO_INCREMENT.
      if ((t.pk || again.pk) && t.before.pk && dialect !== 'mysql') lines.push(drop('', t.before.pk));
      if (dialect === 'mysql' && t.pk && t.before.pk && !t.after.pk) lines.push(`${table} DROP PRIMARY KEY;`);
      return lines;
    }),
  );

  // 2. New names.
  const text = (name: string) => quoteText(name, dialect);
  section(
    'Nombres nuevos',
    changed.flatMap((t) => {
      const lines: string[] = [];
      if (t.renamed) {
        if (dialect === 'sqlserver') lines.push(`EXEC sp_rename ${text(t.before.full)}, ${text(bareName(t.after.name))};`);
        else lines.push(`ALTER TABLE ${t.before.full} RENAME TO ${dialect === 'mysql' ? schema : ''}${t.after.name};`);
      }
      for (const c of t.columnsChanged.filter((x) => x.renamed)) {
        if (dialect === 'sqlserver') lines.push(`EXEC sp_rename ${text(`${t.after.full}.${c.before.name}`)}, ${text(bareName(c.after.name))}, N'COLUMN';`);
        else lines.push(`ALTER TABLE ${t.after.full} RENAME COLUMN ${c.before.name} TO ${c.after.name};`);
      }
      return lines;
    }),
  );

  // 3. New tables and columns.
  const created = comparison.added.filter((t) => t.columns.length);
  if (created.length) {
    out.push('-- Tablas nuevas');
    for (const table of created) {
      out.push(...createTable(after, table).filter((line, i, all) => line || i < all.length - 1));
      if (dialect === 'sqlserver') out.push('GO');
      out.push('');
    }
  }
  section(
    'Columnas nuevas',
    changed.flatMap((t) =>
      t.columnsAdded.flatMap((c) => {
        if (c.notNull && !c.defaultValue && !c.identity) {
          warnings.push(`${t.after.name}.${c.name} es obligatoria y no tiene valor por defecto: si la tabla ya tiene filas, agrégala primero aceptando nulos, llénala y después hazla obligatoria.`);
        }
        const lines = [addColumn(t.after.full, c, dialect)];
        if (c.comment && dialect !== 'mysql') lines.push(columnComment(after, t.after, c, ''));
        return lines;
      }),
    ),
  );

  // 4. Columns that change.
  section(
    'Columnas que cambian',
    changed.flatMap((t) => t.columnsChanged.flatMap((c) => changeColumn(after, t, c, warnings))),
  );
  section(
    'Comentarios de las tablas',
    changed
      .filter((t) => t.comment)
      .map(({ before: old, after: table }) => {
        if (dialect === 'sqlserver') return sqlServerComment(after, table.name, null, table.comment, !table.comment ? 'drop' : old.comment ? 'update' : 'add');
        return dialect === 'mysql' ? `ALTER TABLE ${table.full} COMMENT = ${text(table.comment)};` : `COMMENT ON TABLE ${table.full} IS ${text(table.comment)};`;
      }),
  );

  // 5. Constraints as they are now.
  section(
    'Restricciones nuevas',
    changed.flatMap((t) => {
      const add = `ALTER TABLE ${t.after.full} ${dialect === 'mysql' && t.pk && t.before.pk ? 'DROP PRIMARY KEY, ' : ''}ADD CONSTRAINT`;
      const again = rebuilt.of(t);
      const { pk } = t.after;
      const plain = `ALTER TABLE ${t.after.full} ADD CONSTRAINT`;
      return [
        ...((t.pk || again.pk) && pk ? [`${add} ${pk.name} PRIMARY KEY (${pk.columns.join(', ')});`] : []),
        ...[...t.uniques.added, ...again.uniques.map((u) => u.after)].map((u) => `${plain} ${u.name} UNIQUE (${u.columns.join(', ')});`),
        ...[...t.checks.added, ...again.checks.map((c) => c.after)].map((c) => `${plain} ${c.name} CHECK (${c.expression});`),
      ];
    }),
  );
  section(
    rebuilt.fks.length ? 'Llaves foráneas nuevas o que se vuelven a crear' : 'Llaves foráneas nuevas',
    [...comparison.fks.added, ...rebuilt.fks.map((fk) => fk.after)].map((fk) => addForeignKey(fk).join('\n')),
  );

  // 6. What deletes data, at the end and by default as a comment.
  const drops = [
    ...changed.flatMap((t) => t.columnsRemoved.flatMap((c) => [...(dialect === 'sqlserver' ? [dropDefault(t.after.full, c.name)] : []), `ALTER TABLE ${t.after.full} DROP COLUMN ${c.name};`])),
    ...dropTables(before, comparison.removed, nameOf),
  ];
  if (drops.length) {
    out.push('-- ===========================================================', '-- ¡CUIDADO! Esto borra datos y no se puede deshacer.');
    if (!includeDrops) out.push('-- Está comentado: descoméntalo cuando estés seguro.');
    out.push('-- ===========================================================');
    out.push(...ends(drops).flatMap((s) => (includeDrops ? [s] : s.split('\n').map((l) => `-- ${l}`))), '');
  }

  if (madeUp.size) {
    warnings.unshift(`La versión anterior no dice cómo se llaman algunas restricciones; se usó el nombre que les pone este editor (${[...madeUp].join(', ')}). Comprueba que en tu base se llamen así.`);
  }
  return { sql: `${out.join('\n').trimEnd()}\n`, warnings: [...new Set(warnings)] };
}

/** Constraints that are the same in both versions but have to be dropped and created again for the change to be possible. */
function rebuiltConstraints({ changed, fks, after }: Comparison) {
  /** Columns whose type changes, with their new name. */
  const retyped = (t: TableChange | undefined) => new Set(t?.columnsChanged.filter((c) => c.type || (after.dialect === 'sqlserver' && c.nulls)).map((c) => upper(c.after.name)));
  const changeOf = new Map(changed.map((t) => [t.after, t]));
  const uses = (columns: string[], set: Set<string>) => columns.some((c) => set.has(upper(c)));
  const of = (t: TableChange) => {
    // Only SQL Server refuses to change a column that is in a constraint.
    const columns = after.dialect === 'sqlserver' ? retyped(t) : new Set<string>();
    const mentions = (expression: string) => [...columns].some((c) => expression.toUpperCase().includes(c));
    return {
      pk: !t.pk && !!t.after.pk && uses(t.after.pk.columns, columns),
      uniques: t.uniques.kept.filter((u) => uses(u.after.columns, columns)),
      checks: t.checks.kept.filter((c) => mentions(c.after.expression)),
    };
  };
  return {
    of,
    fks: fks.kept.filter((fk) => {
      const parent = changeOf.get(fk.after.parent);
      const referenced = listed(fk.before.parentColumns);
      const keyChanges = !!parent && ((parent.pk && listed(parent.before.pk?.columns ?? []) === referenced) || parent.uniques.removed.some((u) => listed(u.columns) === referenced) || of(parent).pk);
      return keyChanges || uses(fk.after.columns, retyped(changeOf.get(fk.after.child))) || uses(fk.after.parentColumns, retyped(parent));
    }),
  };
}

function columnComment(model: SqlModel, table: SqlTable, column: SqlColumn, old: string): string {
  if (model.dialect === 'sqlserver') return sqlServerComment(model, table.name, column.name, column.comment, !column.comment ? 'drop' : old ? 'update' : 'add');
  return `COMMENT ON COLUMN ${table.full}.${column.name} IS ${quoteText(column.comment, model.dialect)};`;
}

/** SQL Server: the default value is a constraint whose name the server chose. */
const dropDefault = (table: string, column: string) =>
  [
    'DECLARE @sql NVARCHAR(MAX) = (',
    `    SELECT N'ALTER TABLE ' + ${quoteText(table, 'sqlserver')} + N' DROP CONSTRAINT ' + QUOTENAME(d.name)`,
    '    FROM sys.default_constraints d JOIN sys.columns c ON c.object_id = d.parent_object_id AND c.column_id = d.parent_column_id',
    `    WHERE d.parent_object_id = OBJECT_ID(${quoteText(table, 'sqlserver')}) AND c.name = ${quoteText(bareName(column), 'sqlserver')});`,
    'IF @sql IS NOT NULL EXEC sys.sp_executesql @sql;',
  ].join('\n');

function changeColumn(model: SqlModel, t: TableChange, c: ColumnChange, warnings: string[]): string[] {
  const { dialect } = model;
  const { after: column } = c;
  const table = t.after.full;
  const at = `${t.after.name}.${column.name}`;
  const lines: string[] = [];
  if (c.type) warnings.push(`${at} cambia de ${c.before.type || '(sin tipo)'} a ${column.type}: comprueba que los datos que ya tiene quepan en el tipo nuevo.`);
  if (c.nulls && column.notNull) warnings.push(`${at} pasa a ser obligatoria: fallará si hay filas sin valor.`);
  // A column that enters or leaves the primary key changes its nulls with the key.
  const structure = c.type || c.nulls || c.defaultValue || c.identity;

  if (dialect === 'mysql') return structure || c.comment ? [`ALTER TABLE ${table} MODIFY COLUMN ${columnDefinition(column, dialect)};`] : [];

  if (dialect === 'postgres') {
    const alter = `ALTER TABLE ${table} ALTER COLUMN ${column.name}`;
    // The old default may not be valid for the new type.
    if (c.before.identity && !column.identity) lines.push(`${alter} DROP IDENTITY IF EXISTS;`);
    if (c.before.defaultValue && (c.type || c.defaultValue)) lines.push(`${alter} DROP DEFAULT;`);
    if (c.type) lines.push(`${alter} TYPE ${column.type} USING ${column.name}::${column.type};`);
    if (c.nulls) lines.push(`${alter} ${column.notNull ? 'SET' : 'DROP'} NOT NULL;`);
    if (column.defaultValue && (c.type || c.defaultValue)) lines.push(`${alter} SET DEFAULT ${column.defaultValue};`);
    if (column.identity && !c.before.identity) lines.push(`${alter} ADD GENERATED BY DEFAULT AS IDENTITY;`);
  } else if (c.identity) {
    const [does, what] = column.identity ? ['sea', 'autonumérica'] : ['deje de ser', 'autonumérica'];
    warnings.push(`${DIALECT_LABELS[dialect]} no permite que una columna que ya existe ${does} ${what}: ${at} hay que crearla de nuevo y copiar sus datos.`);
    lines.push(`-- ${at}: no se puede hacer que ${does} ${what} con ALTER TABLE; hay que crearla de nuevo.`);
  }

  if (dialect === 'oracle' && (c.type || c.nulls || c.defaultValue)) {
    // Only what changes: repeating NOT NULL is an error (ORA-01442).
    const parts = [
      c.type && column.type,
      c.defaultValue && `DEFAULT ${column.defaultValue || 'NULL'}`,
      c.nulls && (column.notNull ? 'NOT NULL' : 'NULL'),
    ].filter(Boolean);
    lines.push(`ALTER TABLE ${table} MODIFY (${column.name} ${parts.join(' ')});`);
  }
  if (dialect === 'sqlserver' && (c.type || c.nulls || c.defaultValue)) {
    // A column with a default value cannot change its type.
    const hadDefault = !!c.before.defaultValue && (c.type || c.defaultValue);
    if (hadDefault) lines.push(dropDefault(table, column.name));
    if (c.type || c.nulls) lines.push(`ALTER TABLE ${table} ALTER COLUMN ${column.name} ${column.type} ${column.notNull ? 'NOT NULL' : 'NULL'};`);
    if (column.defaultValue && (hadDefault || c.defaultValue)) lines.push(`ALTER TABLE ${table} ADD DEFAULT ${column.defaultValue} FOR ${column.name};`);
  }
  if (c.comment) lines.push(columnComment(model, t.after, column, c.before.comment));
  return lines;
}

function dropTables(before: SqlModel, removed: SqlTable[], nameOf: (c: SqlConstraint) => string): string[] {
  if (before.dialect === 'oracle') return removed.map((t) => `DROP TABLE ${t.full} CASCADE CONSTRAINTS;`);
  if (before.dialect === 'postgres') return removed.map((t) => `DROP TABLE ${t.full} CASCADE;`);
  // These two refuse to drop a table that another one references.
  const own = new Set(removed);
  const links = before.fks.filter((fk) => own.has(fk.child) && own.has(fk.parent) && fk.child !== fk.parent);
  return [
    ...links.map((fk) => `ALTER TABLE ${fk.child.full} DROP ${before.dialect === 'mysql' ? 'FOREIGN KEY' : 'CONSTRAINT'} ${nameOf(fk)};`),
    ...removed.map((t) => `DROP TABLE ${t.full};`),
  ];
}
