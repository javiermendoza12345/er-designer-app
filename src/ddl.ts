import type { Cardinality, Column, ColumnStatus, RelationEdge, TableNode } from './types';

const STATUS_COMMENT: Record<ColumnStatus, string | undefined> = {
  normal: undefined,
  new: 'NUEVO',
  remove: 'POR ELIMINAR',
};

export type DdlOptions = {
  /** Optional schema prefix, e.g. MI_ESQUEMA. */
  schema: string;
  /** Emit a DROP TABLE block (ignoring ORA-00942) before each CREATE TABLE. */
  includeDrop: boolean;
};

export type DdlResult = {
  sql: string;
  warnings: string[];
};

const MAX_IDENTIFIER = 128; // Oracle 12.2+
const SIMPLE_IDENTIFIER = /^[A-Za-z][A-Za-z0-9_$#]*$/;

// Oracle reserved words (V$RESERVED_WORDS with RESERVED = 'Y'): they must be quoted to be used as names.
const RESERVED = new Set(
  (
    'ACCESS ADD ALL ALTER AND ANY AS ASC AUDIT BETWEEN BY CHAR CHECK CLUSTER COLUMN COMMENT COMPRESS CONNECT ' +
    'CREATE CURRENT DATE DECIMAL DEFAULT DELETE DESC DISTINCT DROP ELSE EXCLUSIVE EXISTS FILE FLOAT FOR FROM ' +
    'GRANT GROUP HAVING IDENTIFIED IMMEDIATE IN INCREMENT INDEX INITIAL INSERT INTEGER INTERSECT INTO IS LEVEL ' +
    'LIKE LOCK LONG MAXEXTENTS MINUS MLSLABEL MODE MODIFY NOAUDIT NOCOMPRESS NOT NOWAIT NULL NUMBER OF OFFLINE ON ' +
    'ONLINE OPTION OR ORDER PCTFREE PRIOR PUBLIC RAW RENAME RESOURCE REVOKE ROW ROWID ROWNUM ROWS SELECT SESSION ' +
    'SET SHARE SIZE SMALLINT START SUCCESSFUL SYNONYM SYSDATE TABLE THEN TO TRIGGER UID UNION UNIQUE UPDATE USER ' +
    'VALIDATE VALUES VARCHAR VARCHAR2 VIEW WHENEVER WHERE WITH'
  ).split(' '),
);

/** Renders a name as an Oracle identifier: plain uppercase when possible, quoted otherwise. */
function identifier(name: string, warnings: string[], what: string): string {
  const trimmed = name.trim();
  if (trimmed.length > MAX_IDENTIFIER) {
    warnings.push(`${what} "${trimmed}" supera ${MAX_IDENTIFIER} caracteres.`);
  }
  if (SIMPLE_IDENTIFIER.test(trimmed) && !RESERVED.has(trimmed.toUpperCase())) {
    return trimmed.toUpperCase();
  }
  // Double quotes are not allowed inside quoted identifiers.
  const cleaned = trimmed.replace(/"/g, '');
  warnings.push(`${what} "${trimmed}" se generó entre comillas (palabra reservada o caracteres especiales).`);
  return `"${cleaned}"`;
}

/** Builds a constraint name like PK_CLIENTE, kept within Oracle limits and unique in the script. */
function constraintName(parts: string[], used: Set<string>): string {
  const base = parts
    .join('_')
    .toUpperCase()
    .replace(/[^A-Z0-9_$#]+/g, '_')
    .replace(/^[^A-Z]+/, 'C_')
    .slice(0, MAX_IDENTIFIER - 4);
  let name = base;
  for (let i = 2; used.has(name) || RESERVED.has(name); i++) name = `${base}_${i}`;
  used.add(name);
  return name;
}

export function columnIdFromHandle(handle: string | null | undefined): string | null {
  return handle ? handle.replace(/-(l|r)$/, '') : null;
}

/** The same key for two columns whichever comes first, to know whether they are already joined. */
export const pairKey = (a: string | null | undefined, b: string | null | undefined) => [a ?? '', b ?? ''].sort((x, y) => x.localeCompare(y)).join();

const isOne = (card: Cardinality) => card === 'one' || card === 'zero-one';
const normalizeType = (type: string) => type.toUpperCase().replace(/\s+/g, '');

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

export function generateOracleDdl(diagramName: string, nodes: TableNode[], edges: RelationEdge[], options: DdlOptions): DdlResult {
  const warnings: string[] = [];
  const usedConstraints = new Set<string>();
  const prefix = options.schema.trim() ? `${identifier(options.schema, warnings, 'El esquema')}.` : '';
  const pendingAdds: string[] = [];
  const pendingDrops: string[] = [];
  const tables = [...nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x);

  // Resolve names once so CREATE TABLE and FOREIGN KEY use the same spelling.
  const tableNames = new Map<string, string>();
  const columnNames = new Map<string, string>();
  const seenTables = new Map<string, string>();
  for (const table of tables) {
    const label = table.data.name.trim();
    if (!label) warnings.push('Hay una tabla sin nombre; se generó como SIN_NOMBRE.');
    const name = identifier(label || 'SIN_NOMBRE', warnings, 'La tabla');
    if (seenTables.has(name)) warnings.push(`El nombre de tabla ${name} está repetido.`);
    seenTables.set(name, table.id);
    tableNames.set(table.id, name);

    const seenColumns = new Set<string>();
    for (const col of table.data.columns) {
      const colLabel = col.name.trim();
      if (!colLabel) warnings.push(`La tabla ${name} tiene una columna sin nombre; se generó como SIN_NOMBRE.`);
      const colName = identifier(colLabel || 'SIN_NOMBRE', warnings, `La columna de ${name}`);
      if (seenColumns.has(colName)) warnings.push(`La columna ${name}.${colName} está repetida.`);
      seenColumns.add(colName);
      columnNames.set(col.id, colName);
    }
  }

  // Names written by the user (or read from an imported script) are kept as they are;
  // reserve them first so generated names never collide with them.
  const explicit = (raw: string | undefined, what: string): string | null => {
    const trimmed = raw?.trim();
    if (!trimmed) return null;
    const name = identifier(trimmed, warnings, what);
    usedConstraints.add(name.replace(/"/g, ''));
    return name;
  };
  const pkNames = new Map<string, string | null>();
  for (const table of tables) pkNames.set(table.id, explicit(table.data.pkName, 'La constraint PK'));
  const fkNames = new Map<string, string | null>();
  for (const edge of edges) {
    const groupKey = edge.data?.fkGroup ?? edge.id;
    if (!fkNames.has(groupKey) || !fkNames.get(groupKey)) {
      fkNames.set(groupKey, explicit(edge.data?.constraintName, 'La constraint FK'));
    }
  }
  const tableConstraintNames = new Map<string, string | null>();
  for (const table of tables) {
    for (const u of table.data.uniques ?? []) tableConstraintNames.set(u.id, explicit(u.name, 'La constraint UNIQUE'));
    for (const c of table.data.checks ?? []) tableConstraintNames.set(c.id, explicit(c.name, 'La constraint CHECK'));
  }
  {
    const all = [...pkNames.values(), ...fkNames.values(), ...tableConstraintNames.values()].filter(Boolean);
    const dupes = all.filter((n, i) => all.indexOf(n) !== i);
    for (const d of new Set(dupes)) warnings.push(`El nombre de constraint ${d} está repetido.`);
  }

  const out: string[] = [
    '-- ===========================================================',
    `-- Script Oracle generado por ER Designer`,
    `-- Diagrama: ${diagramName.replace(/[\r\n]+/g, ' ')}`,
    `-- Fecha:    ${new Date().toLocaleString()}`,
    '-- ===========================================================',
    '',
  ];

  // External tables exist elsewhere: they are only referenced by foreign keys.
  const ownTables = tables.filter((t) => !t.data.external);

  if (options.includeDrop && ownTables.length) {
    out.push('-- Borra las tablas si ya existen (ignora ORA-00942: la tabla no existe)');
    for (const table of ownTables) {
      const qualified = `${prefix}${tableNames.get(table.id)}`.replace(/'/g, "''");
      out.push(
        'BEGIN',
        `    EXECUTE IMMEDIATE 'DROP TABLE ${qualified} CASCADE CONSTRAINTS';`,
        'EXCEPTION',
        '    WHEN OTHERS THEN',
        '        IF SQLCODE != -942 THEN RAISE; END IF;',
        'END;',
        '/',
      );
    }
    out.push('');
  }

  for (const table of ownTables) {
    const name = tableNames.get(table.id)!;
    const columns = table.data.columns;
    if (columns.length === 0) {
      warnings.push(`La tabla ${name} no tiene columnas; se omitió.`);
      continue;
    }

    const width = Math.max(...columns.map((c) => columnNames.get(c.id)!.length));
    const typeWidth = Math.max(...columns.map((c) => (c.type.trim() || 'VARCHAR2(50)').length));
    const lines: { text: string; comment?: string }[] = columns.map((col) => {
      let type = col.type.trim();
      if (!type) {
        warnings.push(`La columna ${name}.${columnNames.get(col.id)} no tiene tipo; se usó VARCHAR2(50).`);
        type = 'VARCHAR2(50)';
      }
      // Oracle order: name type [DEFAULT expr] [NOT NULL]
      const tail = [
        col.defaultValue?.trim() ? `DEFAULT ${col.defaultValue.trim()}` : '',
        col.pk || !col.nullable ? 'NOT NULL' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const definition = `${pad(columnNames.get(col.id)!, width)}${tail ? pad(type, typeWidth) + tail : type}`.trimEnd();

      // Collect marked columns for the change summary at the end of the script.
      if (col.status === 'new') pendingAdds.push(`ALTER TABLE ${prefix}${name} ADD (${definition.replace(/\s+/g, ' ')});`);
      if (col.status === 'remove') pendingDrops.push(`ALTER TABLE ${prefix}${name} DROP COLUMN ${columnNames.get(col.id)};`);

      return { text: `    ${definition}`, comment: STATUS_COMMENT[col.status ?? 'normal'] };
    });

    const pkColumns = columns.filter((c) => c.pk).map((c) => columnNames.get(c.id)!);
    if (pkColumns.length) {
      const pkName = pkNames.get(table.id) ?? constraintName(['PK', table.data.name || 'SIN_NOMBRE'], usedConstraints);
      lines.push({ text: `    CONSTRAINT ${pkName} PRIMARY KEY (${pkColumns.join(', ')})` });
    } else {
      warnings.push(`La tabla ${name} no tiene llave primaria.`);
    }

    for (const unique of table.data.uniques ?? []) {
      const uniqueColumns = unique.columnIds.map((id) => columnNames.get(id)).filter((n): n is string => !!n);
      if (!uniqueColumns.length) {
        warnings.push(`Un UNIQUE de ${name} no tiene columnas; se omitió.`);
        continue;
      }
      const ukName = tableConstraintNames.get(unique.id) ?? constraintName(['UK', table.data.name || 'SIN_NOMBRE'], usedConstraints);
      lines.push({ text: `    CONSTRAINT ${ukName} UNIQUE (${uniqueColumns.join(', ')})` });
    }

    for (const check of table.data.checks ?? []) {
      // Always wrapped in parentheses; extra ones typed by the user are harmless.
      const expression = check.expression.trim();
      if (!expression) {
        warnings.push(`Un CHECK de ${name} está vacío; se omitió.`);
        continue;
      }
      const ckName = tableConstraintNames.get(check.id) ?? constraintName(['CK', table.data.name || 'SIN_NOMBRE'], usedConstraints);
      lines.push({ text: `    CONSTRAINT ${ckName} CHECK (${expression})` });
    }

    // The comment goes after the comma so the statement stays valid.
    const body = lines.map((line, i) => `${line.text}${i < lines.length - 1 ? ',' : ''}${line.comment ? `  -- ${line.comment}` : ''}`);
    out.push(`CREATE TABLE ${prefix}${name} (`, ...body, ');', '');

    const quote = (text: string) => `'${text.replace(/'/g, "''").replace(/[\r\n]+/g, ' ')}'`;
    const comments: string[] = [];
    if (table.data.comment?.trim()) {
      comments.push(`COMMENT ON TABLE ${prefix}${name} IS ${quote(table.data.comment.trim())};`);
    }
    for (const col of columns) {
      if (col.comment?.trim()) {
        comments.push(`COMMENT ON COLUMN ${prefix}${name}.${columnNames.get(col.id)} IS ${quote(col.comment.trim())};`);
      }
    }
    if (comments.length) out.push(...comments, '');
  }

  // Foreign keys go after every CREATE TABLE, so table order does not matter.
  const tableById = new Map(nodes.map((n) => [n.id, n]));
  const fkColumnIds = new Set<string>();
  const fkLines: string[] = [];

  // Column pairs of each foreign key; edges sharing fkGroup become one composite FK.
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
    const relationText = `${tableNames.get(sourceTable.id)}.${columnNames.get(sourceCol.id)} — ${tableNames.get(targetTable.id)}.${columnNames.get(targetCol.id)}`;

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

    if (normalizeType(parentCol.type) !== normalizeType(childCol.type)) {
      warnings.push(
        `Tipos distintos en ${relationText}: ${parentCol.type || '(vacío)'} vs ${childCol.type || '(vacío)'}.`,
      );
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

  for (const [groupKey, { child, parent, pairs, onDelete }] of groups) {
    // Oracle requires the referenced columns to be exactly the PK or a UNIQUE constraint.
    const referenced = new Set(pairs.map(([, p]) => p.id));
    const sameSet = (ids: string[]) => ids.length === referenced.size && ids.every((id) => referenced.has(id));
    const pkIds = parent.data.columns.filter((c) => c.pk).map((c) => c.id);
    if (!parent.data.external && !sameSet(pkIds) && !(parent.data.uniques ?? []).some((u) => sameSet(u.columnIds))) {
      warnings.push(
        `${tableNames.get(parent.id)} (${pairs.map(([, p]) => columnNames.get(p.id)).join(', ')}) no es PK ni UNIQUE: Oracle lo exige en las columnas referenciadas.`,
      );
    }

    const fkName =
      fkNames.get(groupKey) ??
      constraintName(['FK', child.data.name || 'SIN_NOMBRE', parent.data.name || 'SIN_NOMBRE'], usedConstraints);
    const childColumns = pairs.map(([c]) => columnNames.get(c.id)).join(', ');
    const parentColumns = pairs.map(([, p]) => columnNames.get(p.id)).join(', ');
    fkLines.push(
      `ALTER TABLE ${prefix}${tableNames.get(child.id)} ADD CONSTRAINT ${fkName}`,
      `    FOREIGN KEY (${childColumns}) REFERENCES ${prefix}${tableNames.get(parent.id)} (${parentColumns})${onDelete ? ` ON DELETE ${onDelete}` : ''};`,
      '',
    );
  }

  if (fkLines.length) out.push('-- Llaves foráneas', ...fkLines);

  // Marked changes as a commented-out migration: the CREATE TABLE above already shows the target design,
  // so running these against it would fail; they are meant for an existing database.
  if (pendingAdds.length || pendingDrops.length) {
    out.push(
      '-- ===========================================================',
      '-- Cambios marcados en el diagrama (para aplicar sobre una base ya existente).',
      '-- Están comentados: descoméntalos si los necesitas.',
      '-- ===========================================================',
    );
    if (pendingAdds.length) out.push('-- Campos nuevos', ...pendingAdds.map((l) => `-- ${l}`), '');
    if (pendingDrops.length) out.push('-- Campos por eliminar', ...pendingDrops.map((l) => `-- ${l}`), '');
  }

  for (const table of nodes) {
    for (const col of table.data.columns) {
      if (col.fk && !fkColumnIds.has(col.id)) {
        warnings.push(
          `${tableNames.get(table.id)}.${columnNames.get(col.id)} está marcada como FK pero no tiene relación en el diagrama.`,
        );
      }
    }
  }

  return { sql: out.join('\n').trimEnd() + '\n', warnings };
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
