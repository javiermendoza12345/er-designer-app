import {
  DIALECT_LABELS,
  MAX_IDENTIFIER,
  RESERVED,
  convertDefault,
  convertType,
  quoteName,
  sameType,
  writeName,
  type Dialect,
} from './dialects';
import type { Cardinality, Column, ColumnStatus, RelationEdge, TableNode } from './types';

const STATUS_COMMENT: Record<ColumnStatus, string | undefined> = {
  normal: undefined,
  new: 'NUEVO',
  remove: 'POR ELIMINAR',
};

export type DdlOptions = {
  /** Optional schema prefix, e.g. MI_ESQUEMA. */
  schema: string;
  /** Drops the tables that already exist before each CREATE TABLE. */
  includeDrop: boolean;
  /** Database the script is for; Oracle when missing. */
  dialect?: Dialect;
  /** Database the diagram's types are written for; Oracle when missing. */
  from?: Dialect;
};

export type DdlResult = {
  sql: string;
  warnings: string[];
};

/** Renders a name as an identifier of the database: as it is when possible, quoted otherwise. */
function identifier(name: string, warnings: string[], what: string, dialect: Dialect, from: Dialect): string {
  const trimmed = name.trim();
  if (trimmed.length > MAX_IDENTIFIER[dialect]) warnings.push(`${what} "${trimmed}" supera ${MAX_IDENTIFIER[dialect]} caracteres.`);
  const { text, quoted } = writeName(trimmed, dialect, from);
  if (quoted) warnings.push(`${what} "${trimmed}" se generó entre ${dialect === 'sqlserver' ? 'corchetes' : 'comillas'} (palabra reservada o caracteres especiales).`);
  return text;
}

/** Builds a constraint name like PK_CLIENTE, kept within the database's limits and unique in the script. */
function constraintName(parts: string[], used: Set<string>, dialect: Dialect): string {
  const base = parts
    .join('_')
    .toUpperCase()
    .replace(/[^A-Z0-9_$#]+/g, '_')
    .replace(/^[^A-Z]+/, 'C_')
    .slice(0, MAX_IDENTIFIER[dialect] - 4);
  let name = base;
  for (let i = 2; used.has(name) || RESERVED[dialect].has(name); i++) name = `${base}_${i}`;
  used.add(name);
  if (dialect === 'postgres') name = name.toLowerCase();
  // $ and # come from names that only Oracle takes without quotes.
  return dialect === 'oracle' || !/[$#]/.test(name) ? name : quoteName(name, dialect);
}

export function columnIdFromHandle(handle: string | null | undefined): string | null {
  return handle ? handle.replace(/-(l|r)$/, '') : null;
}

/** The same key for two columns whichever comes first, to know whether they are already joined. */
export const pairKey = (a: string | null | undefined, b: string | null | undefined) => [a ?? '', b ?? ''].sort((x, y) => x.localeCompare(y)).join();

const isOne = (card: Cardinality) => card === 'one' || card === 'zero-one';

/**
 * Decides which end of a relation is the referenced (parent) table.
 * Priority: explicit FK flag, then PK flag, then cardinality ("one" side is the parent).
 */
export function parentSide(source: Column, target: Column, sourceCard: Cardinality, targetCard: Cardinality) {
  if (source.fk !== target.fk) return source.fk ? 'target' : 'source';
  if (source.pk !== target.pk) return source.pk ? 'source' : 'target';
  if (isOne(sourceCard) !== isOne(targetCard)) return isOne(sourceCard) ? 'source' : 'target';
  return null;
}

function pad(text: string, width: number): string {
  return text.length >= width ? `${text} ` : text.padEnd(width + 1);
}

// ---------------------------------------------------------------------------
// The model: the diagram with every name, type and constraint as the database will have it
// ---------------------------------------------------------------------------

export type SqlColumn = {
  id: string;
  name: string;
  type: string;
  /** Empty when there is none. */
  defaultValue: string;
  notNull: boolean;
  /** The database numbers the rows by itself. */
  identity: boolean;
  comment: string;
  status: ColumnStatus;
};
/** `explicit`: the name was written by the user (or read from a script), not made up here. */
export type SqlConstraint = { name: string; explicit: boolean; columns: string[] };
export type SqlTable = {
  id: string;
  name: string;
  /** With the schema, ready to use. */
  full: string;
  external: boolean;
  comment: string;
  columns: SqlColumn[];
  pk: SqlConstraint | null;
  uniques: SqlConstraint[];
  checks: { name: string; explicit: boolean; expression: string }[];
};
export type SqlForeignKey = SqlConstraint & { child: SqlTable; parent: SqlTable; parentColumns: string[]; onDelete: string };
export type SqlModel = { dialect: Dialect; schema: string; tables: SqlTable[]; fks: SqlForeignKey[]; warnings: string[] };

export function buildModel(nodes: TableNode[], edges: RelationEdge[], options: Pick<DdlOptions, 'schema' | 'dialect' | 'from'>): SqlModel {
  const dialect = options.dialect ?? 'oracle';
  const from = options.from ?? 'oracle';
  const warnings: string[] = [];
  const used = new Set<string>();
  const nameOf = (name: string, what: string) => identifier(name, warnings, what, dialect, from);
  const schema = options.schema.trim() ? nameOf(options.schema, 'El esquema') : '';
  const prefix = schema && `${schema}.`;
  const ordered = [...nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);

  // Resolve names once so CREATE TABLE and FOREIGN KEY use the same spelling.
  const columnNames = new Map<string, string>();
  const seenTables = new Set<string>();
  const same = (name: string) => (dialect === 'mysql' || dialect === 'sqlserver' ? name.toUpperCase() : name);
  const named = ordered.map((node) => {
    const label = node.data.name.trim();
    if (!label) warnings.push('Hay una tabla sin nombre; se generó como SIN_NOMBRE.');
    const name = nameOf(label || 'SIN_NOMBRE', 'La tabla');
    if (seenTables.has(same(name))) warnings.push(`El nombre de tabla ${name} está repetido.`);
    seenTables.add(same(name));
    const seenColumns = new Set<string>();
    for (const col of node.data.columns) {
      const colLabel = col.name.trim();
      if (!colLabel) warnings.push(`La tabla ${name} tiene una columna sin nombre; se generó como SIN_NOMBRE.`);
      const colName = nameOf(colLabel || 'SIN_NOMBRE', `La columna de ${name}`);
      if (seenColumns.has(same(colName))) warnings.push(`La columna ${name}.${colName} está repetida.`);
      seenColumns.add(same(colName));
      columnNames.set(col.id, colName);
    }
    return { node, name };
  });

  // Names written by the user (or read from an imported script) are kept as they are;
  // reserve them first so generated names never collide with them.
  const explicit = (raw: string | undefined, what: string): string | null => {
    const trimmed = raw?.trim();
    if (!trimmed) return null;
    const name = nameOf(trimmed, what);
    used.add(name.replace(/["`[\]]/g, '').toUpperCase());
    return name;
  };
  const pkNames = new Map<string, string | null>();
  for (const { node } of named) pkNames.set(node.id, explicit(node.data.pkName, 'La constraint PK'));
  const fkNames = new Map<string, string | null>();
  for (const edge of edges) {
    const groupKey = edge.data?.fkGroup ?? edge.id;
    if (!fkNames.get(groupKey)) fkNames.set(groupKey, explicit(edge.data?.constraintName, 'La constraint FK'));
  }
  const constraintNames = new Map<string, string | null>();
  for (const { node } of named) {
    for (const u of node.data.uniques ?? []) constraintNames.set(u.id, explicit(u.name, 'La constraint UNIQUE'));
    for (const c of node.data.checks ?? []) constraintNames.set(c.id, explicit(c.name, 'La constraint CHECK'));
  }
  // In MySQL every primary key is called PRIMARY and each table has its own UNIQUE names.
  const all = [...(dialect === 'mysql' ? [] : pkNames.values()), ...fkNames.values(), ...constraintNames.values()].filter(Boolean);
  for (const d of new Set(all.filter((n, i) => all.indexOf(n) !== i))) warnings.push(`El nombre de constraint ${d} está repetido.`);

  /** Columns that identify rows or join tables. */
  const keys = new Set<string>();
  for (const { node } of named) for (const c of node.data.columns) if (c.pk || c.fk || c.identity) keys.add(c.id);
  for (const e of edges) for (const handle of [e.sourceHandle, e.targetHandle]) keys.add(columnIdFromHandle(handle) ?? '');

  // Columns with their types, defaults and constraints.
  const tables = named.map(({ node, name }): SqlTable => {
    const { data } = node;
    const columns = data.columns.map((col): SqlColumn => {
      const at = `${name}.${columnNames.get(col.id)}`;
      let { text: type, warning } = convertType(col.type, from, dialect, keys.has(col.id));
      if (!type && !data.external) {
        type = convertType('VARCHAR2(50)', 'oracle', dialect).text;
        warnings.push(`La columna ${at} no tiene tipo; se usó ${type}.`);
      }
      if (warning && !data.external) warnings.push(`${at}: ${warning}`);
      const identity = !!col.identity;
      let defaultValue = '';
      if (col.defaultValue?.trim() && !identity) {
        ({ text: defaultValue, warning } = convertDefault(col.defaultValue, from, dialect, type));
        if (warning && !data.external) warnings.push(`${at}: ${warning}`);
      }
      return {
        id: col.id,
        name: columnNames.get(col.id)!,
        type,
        defaultValue,
        notNull: col.pk || !col.nullable,
        identity,
        comment: col.comment?.trim() ?? '',
        status: col.status ?? 'normal',
      };
    });
    const table: SqlTable = { id: node.id, name, full: `${prefix}${name}`, external: !!data.external, comment: data.comment?.trim() ?? '', columns, pk: null, uniques: [], checks: [] };
    if (table.external || !columns.length) return table;

    const label = data.name || 'SIN_NOMBRE';
    const pkColumns = data.columns.filter((c) => c.pk).map((c) => columnNames.get(c.id)!);
    if (pkColumns.length) {
      const own = pkNames.get(node.id);
      table.pk = { name: own ?? constraintName(['PK', label], used, dialect), explicit: !!own, columns: pkColumns };
    } else {
      warnings.push(`La tabla ${name} no tiene llave primaria.`);
    }
    for (const unique of data.uniques ?? []) {
      const own = constraintNames.get(unique.id);
      const uniqueColumns = unique.columnIds.map((id) => columnNames.get(id)).filter((n): n is string => !!n);
      if (uniqueColumns.length) table.uniques.push({ name: own ?? constraintName(['UK', label], used, dialect), explicit: !!own, columns: uniqueColumns });
      else warnings.push(`Un UNIQUE de ${name} no tiene columnas; se omitió.`);
    }
    for (const check of data.checks ?? []) {
      const own = constraintNames.get(check.id);
      const expression = check.expression.trim();
      if (expression) table.checks.push({ name: own ?? constraintName(['CK', label], used, dialect), explicit: !!own, expression });
      else warnings.push(`Un CHECK de ${name} está vacío; se omitió.`);
    }
    if (dialect === 'mysql') {
      for (const c of columns) {
        if (c.identity && table.pk?.columns[0] !== c.name && !table.uniques.some((u) => u.columns[0] === c.name)) {
          warnings.push(`${name}.${c.name} es autonumérica: MySQL exige que sea llave primaria o UNIQUE.`);
        }
      }
    }
    if (columns.filter((c) => c.identity).length > 1) warnings.push(`La tabla ${name} tiene más de una columna autonumérica; solo se permite una.`);
    return table;
  });
  if (dialect !== from && tables.some((t) => t.checks.length)) {
    warnings.push(`Las condiciones CHECK se copian como están: revisa que sus funciones existan en ${DIALECT_LABELS[dialect]}.`);
  }

  return { dialect, schema, tables, fks: foreignKeys(nodes, edges, tables, fkNames, columnNames, used, dialect, warnings), warnings };
}

/** Column pairs of each foreign key; edges sharing fkGroup become one composite FK. */
function foreignKeys(
  nodes: TableNode[],
  edges: RelationEdge[],
  tables: SqlTable[],
  fkNames: Map<string, string | null>,
  columnNames: Map<string, string>,
  used: Set<string>,
  dialect: Dialect,
  warnings: string[],
): SqlForeignKey[] {
  const tableById = new Map(nodes.map((n) => [n.id, n]));
  const sqlById = new Map(tables.map((t) => [t.id, t]));
  const typeById = new Map(tables.flatMap((t) => t.columns.map((c) => [c.id, c.type] as const)));
  const nameOf = (t: TableNode) => sqlById.get(t.id)!.name;
  const fkColumnIds = new Set<string>();
  type FkGroup = { child: TableNode; parent: TableNode; pairs: [Column, Column][]; onDelete: string };
  const groups = new Map<string, FkGroup>();

  for (const edge of edges) {
    const sourceTable = tableById.get(edge.source);
    const targetTable = tableById.get(edge.target);
    const sourceCol = sourceTable?.data.columns.find((c) => c.id === columnIdFromHandle(edge.sourceHandle));
    const targetCol = targetTable?.data.columns.find((c) => c.id === columnIdFromHandle(edge.targetHandle));
    if (!sourceTable || !targetTable || !sourceCol || !targetCol) {
      warnings.push('Una relación no está unida a columnas válidas; se omitió.');
      continue;
    }

    const sourceCard = edge.data?.sourceCard ?? 'one';
    const targetCard = edge.data?.targetCard ?? 'many';
    const relationText = `${nameOf(sourceTable)}.${columnNames.get(sourceCol.id)} — ${nameOf(targetTable)}.${columnNames.get(targetCol.id)}`;

    if (!isOne(sourceCard) && !isOne(targetCard)) {
      warnings.push(`La relación ${relationText} es muchos a muchos: necesita una tabla intermedia; no se generó FK.`);
      continue;
    }

    const side = parentSide(sourceCol, targetCol, sourceCard, targetCard);
    if (!side) {
      warnings.push(
        `No se pudo saber qué tabla es la padre en ${relationText}. Marca la columna hija como FK o la padre como PK.`,
      );
      continue;
    }

    const [parent, parentCol, child, childCol] =
      side === 'source'
        ? [sourceTable, sourceCol, targetTable, targetCol]
        : [targetTable, targetCol, sourceTable, sourceCol];

    const [parentType, childType] = [typeById.get(parentCol.id) ?? '', typeById.get(childCol.id) ?? ''];
    if (!sameType(parentType, childType, dialect)) {
      warnings.push(`Tipos distintos en ${relationText}: ${parentType || '(vacío)'} vs ${childType || '(vacío)'}.`);
    }

    fkColumnIds.add(childCol.id);
    const groupKey = edge.data?.fkGroup ?? edge.id;
    const group = groups.get(groupKey);
    if (!group) {
      groups.set(groupKey, { child, parent, pairs: [[childCol, parentCol]], onDelete: edge.data?.onDelete ?? '' });
    } else if (group.child.id !== child.id || group.parent.id !== parent.id) {
      warnings.push(`La FK compuesta ${fkNames.get(groupKey) ?? ''} une tablas distintas; se omitió la relación ${relationText}.`);
    } else {
      group.pairs.push([childCol, parentCol]);
    }
  }

  const fks: SqlForeignKey[] = [];
  for (const [groupKey, { child, parent, pairs, onDelete }] of groups) {
    // The referenced columns have to be exactly the PK or a UNIQUE constraint.
    const referenced = new Set(pairs.map(([, p]) => p.id));
    const sameSet = (ids: string[]) => ids.length === referenced.size && ids.every((id) => referenced.has(id));
    const pkIds = parent.data.columns.filter((c) => c.pk).map((c) => c.id);
    if (!parent.data.external && !sameSet(pkIds) && !(parent.data.uniques ?? []).some((u) => sameSet(u.columnIds))) {
      warnings.push(
        `${nameOf(parent)} (${pairs.map(([, p]) => columnNames.get(p.id)).join(', ')}) no es PK ni UNIQUE: ${DIALECT_LABELS[dialect]} lo exige en las columnas referenciadas.`,
      );
    }
    const own = fkNames.get(groupKey);
    fks.push({
      name: own ?? constraintName(['FK', child.data.name || 'SIN_NOMBRE', parent.data.name || 'SIN_NOMBRE'], used, dialect),
      explicit: !!own,
      child: sqlById.get(child.id)!,
      parent: sqlById.get(parent.id)!,
      columns: pairs.map(([c]) => columnNames.get(c.id)!),
      parentColumns: pairs.map(([, p]) => columnNames.get(p.id)!),
      onDelete,
    });
  }

  for (const table of nodes) {
    for (const col of table.data.columns) {
      if (col.fk && !fkColumnIds.has(col.id)) {
        warnings.push(`${nameOf(table)}.${columnNames.get(col.id)} está marcada como FK pero no tiene relación en el diagrama.`);
      }
    }
  }
  return fks;
}

// ---------------------------------------------------------------------------
// Statements
// ---------------------------------------------------------------------------

/** A text between quotes, in one line. */
export function quoteText(text: string, dialect: Dialect): string {
  const line = text.replace(/'/g, "''").replace(/[\r\n]+/g, ' ');
  // MySQL reads a backslash as the start of a special character.
  return dialect === 'sqlserver' ? `N'${line}'` : `'${dialect === 'mysql' ? line.replace(/\\/g, '\\\\') : line}'`;
}

/** What goes after the type: default value, numbering and NOT NULL. */
function columnTail(col: SqlColumn, dialect: Dialect): string {
  const identity = { oracle: 'GENERATED BY DEFAULT AS IDENTITY', postgres: 'GENERATED BY DEFAULT AS IDENTITY', mysql: '', sqlserver: 'IDENTITY(1,1)' }[dialect];
  return [
    col.identity && identity,
    col.defaultValue && `DEFAULT ${col.defaultValue}`,
    (col.notNull || col.identity) && 'NOT NULL',
    col.identity && dialect === 'mysql' && 'AUTO_INCREMENT',
    col.comment && dialect === 'mysql' && `COMMENT ${quoteText(col.comment, dialect)}`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function columnDefinition(col: SqlColumn, dialect: Dialect): string {
  return [col.name, col.type, columnTail(col, dialect)].filter(Boolean).join(' ');
}

/** Name of something without its quotes, to use it inside a text. */
export const bareName = (name: string) => (/^["`[]/.test(name) ? name.slice(1, -1).replace(/""|``|]]/g, (pair) => pair[0]) : name);

/** SQL Server keeps the comments as a property of the table or column. `action`: add, update or drop. */
export function sqlServerComment(model: Pick<SqlModel, 'schema'>, table: string, column: string | null, text: string, action: 'add' | 'update' | 'drop' = 'add'): string {
  const value = (v: string) => quoteText(bareName(v), 'sqlserver');
  return (
    `EXEC sys.sp_${action}extendedproperty @name = N'MS_Description', ${action === 'drop' ? '' : `@value = ${quoteText(text, 'sqlserver')}, `}` +
    `@level0type = N'SCHEMA', @level0name = ${value(model.schema || 'dbo')}, @level1type = N'TABLE', @level1name = ${value(table)}` +
    `${column ? `, @level2type = N'COLUMN', @level2name = ${value(column)}` : ''};`
  );
}

/** Comments of a new table; MySQL writes them in the CREATE TABLE. */
function commentLines(model: SqlModel, table: SqlTable): string[] {
  const { dialect } = model;
  if (dialect === 'mysql') return [];
  const lines: string[] = [];
  if (table.comment) lines.push(dialect === 'sqlserver' ? sqlServerComment(model, table.name, null, table.comment) : `COMMENT ON TABLE ${table.full} IS ${quoteText(table.comment, dialect)};`);
  for (const col of table.columns) {
    if (!col.comment) continue;
    lines.push(dialect === 'sqlserver' ? sqlServerComment(model, table.name, col.name, col.comment) : `COMMENT ON COLUMN ${table.full}.${col.name} IS ${quoteText(col.comment, dialect)};`);
  }
  return lines;
}

export function createTable(model: SqlModel, table: SqlTable): string[] {
  const { dialect } = model;
  const width = Math.max(...table.columns.map((c) => c.name.length));
  const typeWidth = Math.max(...table.columns.map((c) => c.type.length));
  const lines: { text: string; comment?: string }[] = table.columns.map((col) => {
    const tail = columnTail(col, dialect);
    return { text: `    ${pad(col.name, width)}${tail ? pad(col.type, typeWidth) + tail : col.type}`.trimEnd(), comment: STATUS_COMMENT[col.status] };
  });
  if (table.pk) lines.push({ text: `    CONSTRAINT ${table.pk.name} PRIMARY KEY (${table.pk.columns.join(', ')})` });
  for (const u of table.uniques) lines.push({ text: `    CONSTRAINT ${u.name} UNIQUE (${u.columns.join(', ')})` });
  // Always wrapped in parentheses; extra ones typed by the user are harmless.
  for (const c of table.checks) lines.push({ text: `    CONSTRAINT ${c.name} CHECK (${c.expression})` });

  // The comment goes after the comma so the statement stays valid.
  const body = lines.map((line, i) => `${line.text}${i < lines.length - 1 ? ',' : ''}${line.comment ? `  -- ${line.comment}` : ''}`);
  const end = dialect === 'mysql' && table.comment ? `) COMMENT = ${quoteText(table.comment, dialect)};` : ');';
  const comments = commentLines(model, table);
  return [`CREATE TABLE ${table.full} (`, ...body, end, '', ...(comments.length ? [...comments, ''] : [])];
}

export const addForeignKey = (fk: SqlForeignKey): string[] => [
  `ALTER TABLE ${fk.child.full} ADD CONSTRAINT ${fk.name}`,
  `    FOREIGN KEY (${fk.columns.join(', ')}) REFERENCES ${fk.parent.full} (${fk.parentColumns.join(', ')})${fk.onDelete ? ` ON DELETE ${fk.onDelete}` : ''};`,
];

export function addColumn(table: string, col: SqlColumn, dialect: Dialect): string {
  const definition = columnDefinition(col, dialect);
  if (dialect === 'oracle') return `ALTER TABLE ${table} ADD (${definition});`;
  return `ALTER TABLE ${table} ADD ${dialect === 'sqlserver' ? '' : 'COLUMN '}${definition};`;
}

/** Drops the tables that already exist, without failing when they do not. */
function dropTables(model: SqlModel, tables: SqlTable[]): string[] {
  const text = (name: string) => name.replace(/'/g, "''");
  switch (model.dialect) {
    case 'oracle':
      return [
        '-- Borra las tablas si ya existen (ignora ORA-00942: la tabla no existe)',
        ...tables.flatMap((t) => [
          'BEGIN',
          `    EXECUTE IMMEDIATE 'DROP TABLE ${text(t.full)} CASCADE CONSTRAINTS';`,
          'EXCEPTION',
          '    WHEN OTHERS THEN',
          '        IF SQLCODE != -942 THEN RAISE; END IF;',
          'END;',
          '/',
        ]),
        '',
      ];
    case 'postgres':
      return ['-- Borra las tablas si ya existen', ...tables.map((t) => `DROP TABLE IF EXISTS ${t.full} CASCADE;`), ''];
    case 'mysql':
      return ['-- Borra las tablas si ya existen', 'SET FOREIGN_KEY_CHECKS = 0;', ...tables.map((t) => `DROP TABLE IF EXISTS ${t.full};`), 'SET FOREIGN_KEY_CHECKS = 1;', ''];
    case 'sqlserver': {
      // A table cannot be dropped while another one references it.
      const own = new Set(tables);
      const fks = model.fks.filter((fk) => own.has(fk.child));
      return [
        '-- Borra las tablas si ya existen (primero sus llaves foráneas)',
        ...fks.map((fk) => `IF OBJECT_ID(N'${text(fk.child.full)}', N'U') IS NOT NULL ALTER TABLE ${fk.child.full} DROP CONSTRAINT IF EXISTS ${fk.name};`),
        ...tables.map((t) => `DROP TABLE IF EXISTS ${t.full};`),
        '',
      ];
    }
  }
}

export const scriptHeader = (title: string, diagramName: string, extra: string[] = []) => [
  '-- ===========================================================',
  `-- ${title}`,
  `-- Diagrama: ${diagramName.replace(/[\r\n]+/g, ' ')}`,
  ...extra,
  `-- Fecha:    ${new Date().toLocaleString()}`,
  '-- ===========================================================',
  '',
];

export const generateOracleDdl = (diagramName: string, nodes: TableNode[], edges: RelationEdge[], options: DdlOptions): DdlResult =>
  generateDdl(diagramName, nodes, edges, { ...options, dialect: 'oracle', from: 'oracle' });

export function generateDdl(diagramName: string, nodes: TableNode[], edges: RelationEdge[], options: DdlOptions): DdlResult {
  const model = buildModel(nodes, edges, options);
  const { dialect, warnings } = model;
  const out = scriptHeader(`Script ${DIALECT_LABELS[dialect]} generado por ER Designer`, diagramName);

  // External tables exist elsewhere: they are only referenced by foreign keys.
  const own = model.tables.filter((t) => !t.external);
  if (options.includeDrop && own.length) out.push(...dropTables(model, own));
  for (const table of own) {
    if (table.columns.length) out.push(...createTable(model, table));
    else warnings.push(`La tabla ${table.name} no tiene columnas; se omitió.`);
  }

  // Foreign keys go after every CREATE TABLE, so table order does not matter.
  if (model.fks.length) out.push('-- Llaves foráneas', ...model.fks.flatMap((fk) => [...addForeignKey(fk), '']));

  // Marked changes as a commented-out migration: the CREATE TABLE above already shows the target design,
  // so running these against it would fail; they are meant for an existing database.
  const marked = (status: ColumnStatus) => own.flatMap((t) => t.columns.filter((c) => c.status === status).map((c) => ({ t, c })));
  const adds = marked('new').map(({ t, c }) => addColumn(t.full, c, dialect));
  const drops = marked('remove').map(({ t, c }) => `ALTER TABLE ${t.full} DROP COLUMN ${c.name};`);
  if (adds.length || drops.length) {
    out.push(
      '-- ===========================================================',
      '-- Cambios marcados en el diagrama (para aplicar sobre una base ya existente).',
      '-- Están comentados: descoméntalos si los necesitas.',
      '-- ===========================================================',
    );
    if (adds.length) out.push('-- Campos nuevos', ...adds.map((l) => `-- ${l}`), '');
    if (drops.length) out.push('-- Campos por eliminar', ...drops.map((l) => `-- ${l}`), '');
  }
  return { sql: `${out.join('\n').trimEnd()}\n`, warnings };
}

/** The tables with their types and default values written for another database, and what could not be converted. */
export function convertTables(nodes: TableNode[], edges: RelationEdge[], from: Dialect, to: Dialect): { nodes: TableNode[]; warnings: string[] } {
  const warnings: string[] = [];
  const joined = new Set(edges.flatMap((e) => [columnIdFromHandle(e.sourceHandle), columnIdFromHandle(e.targetHandle)]));
  const converted = nodes.map((node) => ({
    ...node,
    data: {
      ...node.data,
      columns: node.data.columns.map((col) => {
        const type = convertType(col.type, from, to, col.pk || col.fk || !!col.identity || joined.has(col.id));
        const value = col.defaultValue?.trim() ? convertDefault(col.defaultValue, from, to, type.text) : undefined;
        for (const warning of [type.warning, value?.warning]) if (warning) warnings.push(`${node.data.name}.${col.name}: ${warning}`);
        return { ...col, type: type.text, ...(value ? { defaultValue: value.text } : {}) };
      }),
    },
  }));
  return { nodes: converted, warnings };
}

/**
 * Checks a relation's cardinality against its columns. Returns the side the columns say is the
 * referenced table when the cardinality says the opposite (e.g. "many" on the PK side); null if they agree.
 */
export function cardinalityConflict(
  source: Column,
  target: Column,
  sourceCard: Cardinality,
  targetCard: Cardinality,
): 'source' | 'target' | null {
  const byColumns = source.fk !== target.fk ? (source.fk ? 'target' : 'source') : source.pk !== target.pk ? (source.pk ? 'source' : 'target') : null;
  const byCardinality = isOne(sourceCard) !== isOne(targetCard) ? (isOne(sourceCard) ? 'source' : 'target') : null;
  return byColumns && byCardinality && byColumns !== byCardinality ? byColumns : null;
}
