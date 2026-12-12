/**
 * What changes from one database to another: names, data types and default values. A diagram is written
 * for one database (Oracle unless it says otherwise) and can be generated for any of them.
 */
export type Dialect = 'oracle' | 'postgres' | 'mysql' | 'sqlserver';

export const DIALECT_LABELS: Record<Dialect, string> = {
  oracle: 'Oracle',
  postgres: 'PostgreSQL',
  mysql: 'MySQL / MariaDB',
  sqlserver: 'SQL Server',
};
export const DIALECTS = Object.keys(DIALECT_LABELS) as Dialect[];

export const isDialect = (v: unknown): v is Dialect => typeof v === 'string' && Object.hasOwn(DIALECT_LABELS, v);

/** Types of a new table's key and of a new column. */
export const NEW_TYPES: Record<Dialect, { key: string; text: string }> = {
  oracle: { key: 'NUMBER', text: 'VARCHAR2(50)' },
  postgres: { key: 'BIGINT', text: 'VARCHAR(50)' },
  mysql: { key: 'BIGINT', text: 'VARCHAR(50)' },
  sqlserver: { key: 'BIGINT', text: 'NVARCHAR(50)' },
};

export const TYPE_SUGGESTIONS: Record<Dialect, string[]> = {
  oracle: ['NUMBER', 'NUMBER(10)', 'NUMBER(12,2)', 'INTEGER', 'VARCHAR2(50)', 'VARCHAR2(255)', 'CHAR(1)', 'DATE', 'TIMESTAMP', 'CLOB', 'BLOB'],
  postgres: ['SMALLINT', 'INTEGER', 'BIGINT', 'NUMERIC(12,2)', 'VARCHAR(50)', 'VARCHAR(255)', 'TEXT', 'BOOLEAN', 'DATE', 'TIMESTAMP', 'TIMESTAMP WITH TIME ZONE', 'UUID', 'JSONB', 'BYTEA'],
  mysql: ['TINYINT(1)', 'INT', 'BIGINT', 'DECIMAL(12,2)', 'VARCHAR(50)', 'VARCHAR(255)', 'TEXT', 'DATE', 'DATETIME', 'TIMESTAMP', 'JSON', 'BLOB'],
  sqlserver: ['BIT', 'INT', 'BIGINT', 'DECIMAL(12,2)', 'VARCHAR(50)', 'NVARCHAR(50)', 'NVARCHAR(255)', 'NVARCHAR(MAX)', 'DATE', 'DATETIME2', 'UNIQUEIDENTIFIER', 'VARBINARY(MAX)'],
};

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

const words = (text: string) => new Set(text.split(' '));

/** Words that have to be quoted to be used as names. */
export const RESERVED: Record<Dialect, Set<string>> = {
  // V$RESERVED_WORDS with RESERVED = 'Y'.
  oracle: words(
    'ACCESS ADD ALL ALTER AND ANY AS ASC AUDIT BETWEEN BY CHAR CHECK CLUSTER COLUMN COMMENT COMPRESS CONNECT ' +
      'CREATE CURRENT DATE DECIMAL DEFAULT DELETE DESC DISTINCT DROP ELSE EXCLUSIVE EXISTS FILE FLOAT FOR FROM ' +
      'GRANT GROUP HAVING IDENTIFIED IMMEDIATE IN INCREMENT INDEX INITIAL INSERT INTEGER INTERSECT INTO IS LEVEL ' +
      'LIKE LOCK LONG MAXEXTENTS MINUS MLSLABEL MODE MODIFY NOAUDIT NOCOMPRESS NOT NOWAIT NULL NUMBER OF OFFLINE ON ' +
      'ONLINE OPTION OR ORDER PCTFREE PRIOR PUBLIC RAW RENAME RESOURCE REVOKE ROW ROWID ROWNUM ROWS SELECT SESSION ' +
      'SET SHARE SIZE SMALLINT START SUCCESSFUL SYNONYM SYSDATE TABLE THEN TO TRIGGER UID UNION UNIQUE UPDATE USER ' +
      'VALIDATE VALUES VARCHAR VARCHAR2 VIEW WHENEVER WHERE WITH',
  ),
  postgres: words(
    'ALL ANALYSE ANALYZE AND ANY ARRAY AS ASC ASYMMETRIC AUTHORIZATION BINARY BOTH CASE CAST CHECK COLLATE COLLATION ' +
      'COLUMN CONCURRENTLY CONSTRAINT CREATE CROSS CURRENT_CATALOG CURRENT_DATE CURRENT_ROLE CURRENT_SCHEMA CURRENT_TIME ' +
      'CURRENT_TIMESTAMP CURRENT_USER DEFAULT DEFERRABLE DESC DISTINCT DO ELSE END EXCEPT FALSE FETCH FOR FOREIGN FREEZE ' +
      'FROM FULL GRANT GROUP HAVING ILIKE IN INITIALLY INNER INTERSECT INTO IS ISNULL JOIN LATERAL LEADING LEFT LIKE LIMIT ' +
      'LOCALTIME LOCALTIMESTAMP NATURAL NOT NOTNULL NULL OFFSET ON ONLY OR ORDER OUTER OVERLAPS PLACING PRIMARY REFERENCES ' +
      'RETURNING RIGHT SELECT SESSION_USER SIMILAR SOME SYMMETRIC SYSTEM_USER TABLE TABLESAMPLE THEN TO TRAILING TRUE UNION ' +
      'UNIQUE USER USING VARIADIC VERBOSE WHEN WHERE WINDOW WITH',
  ),
  mysql: words(
    'ACCESSIBLE ADD ALL ALTER ANALYZE AND AS ASC ASENSITIVE BEFORE BETWEEN BIGINT BINARY BLOB BOTH BY CALL CASCADE CASE CHANGE ' +
      'CHAR CHARACTER CHECK COLLATE COLUMN CONDITION CONSTRAINT CONTINUE CONVERT CREATE CROSS CUBE CUME_DIST CURRENT_DATE ' +
      'CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DATABASES DEC DECIMAL DECLARE DEFAULT DELAYED DELETE DENSE_RANK ' +
      'DESC DESCRIBE DETERMINISTIC DISTINCT DISTINCTROW DIV DOUBLE DROP DUAL EACH ELSE ELSEIF EMPTY ENCLOSED ESCAPED EXCEPT EXISTS ' +
      'EXIT EXPLAIN FALSE FETCH FIRST_VALUE FLOAT FOR FORCE FOREIGN FROM FULLTEXT FUNCTION GENERATED GET GRANT GROUP GROUPING ' +
      'GROUPS HAVING HIGH_PRIORITY IF IGNORE IN INDEX INFILE INNER INOUT INSENSITIVE INSERT INT INTEGER INTERSECT INTERVAL INTO IS ' +
      'ITERATE JOIN JSON_TABLE KEY KEYS KILL LAG LAST_VALUE LATERAL LEAD LEADING LEAVE LEFT LIKE LIMIT LINEAR LINES LOAD LOCALTIME ' +
      'LOCALTIMESTAMP LOCK LONG LONGBLOB LONGTEXT LOOP LOW_PRIORITY MATCH MAXVALUE MEDIUMBLOB MEDIUMINT MEDIUMTEXT MOD MODIFIES ' +
      'NATURAL NOT NTH_VALUE NTILE NULL NUMERIC OF ON OPTIMIZE OPTION OR ORDER OUT OUTER OVER PARTITION PERCENT_RANK PRECISION ' +
      'PRIMARY PROCEDURE PURGE RANGE RANK READ READS REAL RECURSIVE REFERENCES REGEXP RELEASE RENAME REPEAT REPLACE REQUIRE RESTRICT ' +
      'RETURN REVOKE RIGHT RLIKE ROW ROWS ROW_NUMBER SCHEMA SCHEMAS SELECT SENSITIVE SEPARATOR SET SHOW SIGNAL SMALLINT SPATIAL ' +
      'SPECIFIC SQL SSL STARTING STORED STRAIGHT_JOIN SYSTEM TABLE TERMINATED THEN TINYBLOB TINYINT TINYTEXT TO TRAILING TRIGGER TRUE ' +
      'UNDO UNION UNIQUE UNLOCK UNSIGNED UPDATE USAGE USE USING VALUES VARBINARY VARCHAR VARYING VIRTUAL WHEN WHERE WHILE WINDOW ' +
      'WITH WRITE XOR ZEROFILL',
  ),
  sqlserver: words(
    'ADD ALL ALTER AND ANY AS ASC AUTHORIZATION BACKUP BEGIN BETWEEN BREAK BROWSE BULK BY CASCADE CASE CHECK CHECKPOINT CLOSE ' +
      'CLUSTERED COALESCE COLLATE COLUMN COMMIT COMPUTE CONSTRAINT CONTAINS CONTAINSTABLE CONTINUE CONVERT CREATE CROSS CURRENT ' +
      'CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP CURRENT_USER CURSOR DATABASE DBCC DEALLOCATE DECLARE DEFAULT DELETE DENY DESC DISK ' +
      'DISTINCT DISTRIBUTED DOUBLE DROP DUMP ELSE END ERRLVL ESCAPE EXCEPT EXEC EXECUTE EXISTS EXIT EXTERNAL FETCH FILE FILLFACTOR FOR ' +
      'FOREIGN FREETEXT FREETEXTTABLE FROM FULL FUNCTION GOTO GRANT GROUP HAVING HOLDLOCK IDENTITY IDENTITYCOL IDENTITY_INSERT IF IN ' +
      'INDEX INNER INSERT INTERSECT INTO IS JOIN KEY KILL LEFT LIKE LINENO LOAD MERGE NATIONAL NOCHECK NONCLUSTERED NOT NULL NULLIF OF ' +
      'OFF OFFSETS ON OPEN OPTION OR ORDER OUTER OVER PERCENT PIVOT PLAN PRECISION PRIMARY PRINT PROC PROCEDURE PUBLIC RAISERROR READ ' +
      'READTEXT RECONFIGURE REFERENCES REPLICATION RESTORE RESTRICT RETURN REVERT REVOKE RIGHT ROLLBACK ROWCOUNT ROWGUIDCOL RULE SAVE ' +
      'SCHEMA SELECT SESSION_USER SET SETUSER SHUTDOWN SOME STATISTICS SYSTEM_USER TABLE TABLESAMPLE TEXTSIZE THEN TO TOP TRAN ' +
      'TRANSACTION TRIGGER TRUNCATE TRY_CONVERT UNION UNIQUE UNPIVOT UPDATE UPDATETEXT USE USER VALUES VARYING VIEW WAITFOR WHEN WHERE ' +
      'WHILE WITH WRITETEXT',
  ),
};

/** Longest name each database accepts (Oracle 12.2 or later). */
export const MAX_IDENTIFIER: Record<Dialect, number> = { oracle: 128, postgres: 63, mysql: 64, sqlserver: 128 };

const SIMPLE: Record<Dialect, RegExp> = {
  oracle: /^[A-Za-z][A-Za-z0-9_$#]*$/,
  postgres: /^[A-Za-z_][A-Za-z0-9_]*$/,
  mysql: /^[A-Za-z_][A-Za-z0-9_]*$/,
  sqlserver: /^[A-Za-z_][A-Za-z0-9_]*$/,
};

export function quoteName(name: string, dialect: Dialect): string {
  if (dialect === 'mysql') return `\`${name.replace(/`/g, '``')}\``;
  if (dialect === 'sqlserver') return `[${name.replace(/]/g, ']]')}]`;
  // Oracle does not allow double quotes inside a quoted name.
  return `"${name.replace(/"/g, dialect === 'oracle' ? '' : '""')}"`;
}

/**
 * A name as it is written in the script. Without quotes Oracle keeps names in uppercase and PostgreSQL in
 * lowercase; MySQL and SQL Server leave them as they are.
 */
export function writeName(name: string, dialect: Dialect, from: Dialect): { text: string; quoted: boolean } {
  const trimmed = name.trim();
  // In a PostgreSQL diagram, MixedCase is only possible with quotes.
  const mixed = dialect === 'postgres' && from === 'postgres' && /[a-z]/.test(trimmed) && /[A-Z]/.test(trimmed);
  if (!SIMPLE[dialect].test(trimmed) || RESERVED[dialect].has(trimmed.toUpperCase()) || mixed) return { text: quoteName(trimmed, dialect), quoted: true };
  return { text: dialect === 'oracle' ? trimmed.toUpperCase() : dialect === 'postgres' ? trimmed.toLowerCase() : trimmed, quoted: false };
}

// ---------------------------------------------------------------------------
// Data types
// ---------------------------------------------------------------------------

type Neutral =
  | { kind: 'int'; bytes: 1 | 2 | 4 | 8 }
  | { kind: 'decimal'; precision?: number; scale?: number }
  | { kind: 'real' | 'double' | 'text' | 'date' | 'bool' | 'blob' | 'uuid' | 'json' | 'xml' }
  | { kind: 'varchar' | 'char'; length: number; national: boolean }
  | { kind: 'datetime' | 'zoned' | 'time'; precision?: number; fromDate?: boolean }
  | { kind: 'binary'; length: number };

const TYPE = /^([A-Za-z_][\w$]*(?:\s+[A-Za-z_][\w$]*)*)\s*(?:\(([^)]*)\))?\s*(.*)$/s;
/** Types that only exist in Oracle, wherever they are written. */
const ONLY_ORACLE = /^\s*(VARCHAR2|NVARCHAR2|NUMBER|N?CLOB|RAW|XMLTYPE|BINARY_(FLOAT|DOUBLE))\b/i;

/** The type behind a SERIAL column, or null if it is not one. */
export function serialType(type: string): string | null {
  const name = type.trim().toUpperCase();
  return { SERIAL: 'INTEGER', SERIAL4: 'INTEGER', BIGSERIAL: 'BIGINT', SERIAL8: 'BIGINT', SMALLSERIAL: 'SMALLINT', SERIAL2: 'SMALLINT' }[name] ?? null;
}

const INTEGERS: Record<string, 1 | 2 | 4 | 8> = {
  TINYINT: 1, SMALLINT: 2, INT2: 2, YEAR: 2, MEDIUMINT: 4, INT: 4, INTEGER: 4, INT4: 4, BIGINT: 8, INT8: 8,
};

/** What a type means, whatever the database it was written for; null when there is nothing like it elsewhere. */
function readType(type: string, from: Dialect): Neutral | null {
  const match = TYPE.exec(type.trim());
  if (!match) return null;
  const name = match[1].toUpperCase().replace(/\s+/g, ' ');
  const args = match[2];
  const rest = `${name} ${match[3].toUpperCase()}`;
  if (match[3].includes('[')) return null; // PostgreSQL arrays
  const numbers = (args ?? '').split(',').map((a) => Number.parseInt(a, 10));
  const first = Number.isFinite(numbers[0]) ? numbers[0] : undefined;
  const max = /^\s*MAX\s*$/i.test(args ?? '');
  const unsigned = /\bUNSIGNED\b/.test(rest);
  const base = name.replace(/ (UNSIGNED|SIGNED|ZEROFILL).*$/, '');

  if (base === 'TINYINT' && from === 'mysql' && first === 1) return { kind: 'bool' };
  if (Object.hasOwn(INTEGERS, base)) {
    const bytes = INTEGERS[base];
    if (!unsigned) return { kind: 'int', bytes };
    return bytes === 8 ? { kind: 'decimal', precision: 20, scale: 0 } : { kind: 'int', bytes: (bytes * 2) as 2 | 4 | 8 };
  }
  const serial = serialType(base);
  if (serial) return { kind: 'int', bytes: INTEGERS[serial] };

  if (/^WITH (LOCAL )?TIME ZONE/.test(match[3].toUpperCase()) || / WITH (LOCAL )?TIME ZONE$/.test(base)) {
    return base.startsWith('TIMESTAMP') ? { kind: 'zoned', precision: first } : base.startsWith('TIME') ? { kind: 'time', precision: first } : null;
  }

  switch (base.replace(/ WITHOUT TIME ZONE$/, '')) {
    case 'NUMBER': {
      if (args === undefined) return { kind: 'decimal' };
      const precision = first ?? 38;
      const scale = Number.isFinite(numbers[1]) ? numbers[1] : 0;
      if (scale === 0) {
        if (precision <= 4) return { kind: 'int', bytes: 2 };
        if (precision <= 9) return { kind: 'int', bytes: 4 };
        if (precision <= 18) return { kind: 'int', bytes: 8 };
      }
      // A negative scale rounds to the left of the point; a scale over the precision needs more digits.
      return scale < 0 ? { kind: 'decimal', precision: precision - scale, scale: 0 } : { kind: 'decimal', precision: Math.max(precision, scale), scale };
    }
    case 'NUMERIC':
    case 'DECIMAL':
    case 'DEC':
    case 'FIXED':
      if (args !== undefined) return { kind: 'decimal', precision: first, scale: Number.isFinite(numbers[1]) ? numbers[1] : 0 };
      if (from === 'postgres') return { kind: 'decimal' };
      return { kind: 'decimal', precision: from === 'mysql' ? 10 : from === 'sqlserver' ? 18 : 38, scale: 0 };
    case 'MONEY':
      return { kind: 'decimal', precision: 19, scale: 4 };
    case 'SMALLMONEY':
      return { kind: 'decimal', precision: 10, scale: 4 };
    case 'BINARY_FLOAT':
    case 'FLOAT4':
      return { kind: 'real' };
    case 'REAL':
      return { kind: from === 'mysql' || from === 'oracle' ? 'double' : 'real' };
    case 'FLOAT':
      return { kind: from === 'mysql' && (first ?? 0) <= 24 ? 'real' : 'double' };
    case 'BINARY_DOUBLE':
    case 'DOUBLE':
    case 'DOUBLE PRECISION':
    case 'FLOAT8':
      return { kind: 'double' };
    case 'VARCHAR2':
    case 'VARCHAR':
    case 'CHARACTER VARYING':
    case 'CHAR VARYING':
    case 'NVARCHAR2':
    case 'NVARCHAR':
      return max || first === undefined ? { kind: 'text' } : { kind: 'varchar', length: first, national: base.startsWith('N') };
    case 'CHAR':
    case 'CHARACTER':
    case 'BPCHAR':
    case 'NCHAR':
      return { kind: 'char', length: first ?? 1, national: base.startsWith('N') };
    case 'ENUM': {
      const values = [...(args ?? '').matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].length);
      return { kind: 'varchar', length: Math.max(1, ...values), national: false };
    }
    case 'SET':
      return { kind: 'varchar', length: 255, national: false };
    case 'CLOB':
    case 'NCLOB':
    case 'LONG':
    case 'TEXT':
    case 'NTEXT':
    case 'CITEXT':
    case 'TINYTEXT':
    case 'MEDIUMTEXT':
    case 'LONGTEXT':
      return { kind: 'text' };
    case 'DATE':
      // In Oracle a DATE also has the time.
      return from === 'oracle' ? { kind: 'datetime', precision: 0, fromDate: true } : { kind: 'date' };
    case 'TIMESTAMP':
      if (from === 'sqlserver') return { kind: 'binary', length: 8 };
      return { kind: 'datetime', precision: first ?? (from === 'mysql' ? 0 : undefined) };
    case 'ROWVERSION':
      return { kind: 'binary', length: 8 };
    case 'DATETIME':
      return { kind: 'datetime', precision: first ?? (from === 'mysql' ? 0 : 3) };
    case 'DATETIME2':
      return { kind: 'datetime', precision: first };
    case 'SMALLDATETIME':
      return { kind: 'datetime', precision: 0 };
    case 'TIMESTAMPTZ':
    case 'DATETIMEOFFSET':
      return { kind: 'zoned', precision: first };
    case 'TIME':
    case 'TIMETZ':
      return { kind: 'time', precision: first };
    case 'BOOLEAN':
    case 'BOOL':
      return { kind: 'bool' };
    case 'BIT':
      return from === 'postgres' || (first ?? 1) > 1 ? null : { kind: 'bool' };
    case 'BLOB':
    case 'BFILE':
    case 'LONG RAW':
    case 'BYTEA':
    case 'IMAGE':
    case 'TINYBLOB':
    case 'MEDIUMBLOB':
    case 'LONGBLOB':
      return { kind: 'blob' };
    case 'RAW':
    case 'BINARY':
    case 'VARBINARY':
      return max ? { kind: 'blob' } : { kind: 'binary', length: first ?? 1 };
    case 'UUID':
    case 'UNIQUEIDENTIFIER':
      return { kind: 'uuid' };
    case 'JSON':
    case 'JSONB':
      return { kind: 'json' };
    case 'XMLTYPE':
    case 'XML':
      return { kind: 'xml' };
    default:
      return null;
  }
}

/** A type with its number of decimals for the seconds, if any. */
const timed = (name: string, precision: number | undefined, limit: number) => (precision === undefined ? name : `${name}(${Math.min(precision, limit)})`);

function writeType(t: Neutral, to: Dialect, from: Dialect): string {
  const pick = (oracle: string, postgres: string, mysql: string, sqlserver: string) => ({ oracle, postgres, mysql, sqlserver })[to];
  switch (t.kind) {
    case 'int':
      if (to === 'oracle') return `NUMBER(${{ 1: 3, 2: 5, 4: 10, 8: 19 }[t.bytes]})`;
      // TINYINT has a sign in MySQL but not in SQL Server: the next size holds both.
      return t.bytes <= 2 ? 'SMALLINT' : t.bytes === 4 ? (to === 'postgres' ? 'INTEGER' : 'INT') : 'BIGINT';
    case 'decimal': {
      const name = pick('NUMBER', 'NUMERIC', 'DECIMAL', 'DECIMAL');
      if (t.precision === undefined) return to === 'oracle' || to === 'postgres' ? name : `${name}(38,10)`;
      const precision = Math.min(t.precision, to === 'mysql' ? 65 : to === 'postgres' ? 1000 : 38);
      const scale = Math.min(t.scale ?? 0, precision, to === 'mysql' ? 30 : precision);
      return scale ? `${name}(${precision},${scale})` : `${name}(${precision})`;
    }
    case 'real':
      return pick('BINARY_FLOAT', 'REAL', 'FLOAT', 'REAL');
    case 'double':
      return pick('BINARY_DOUBLE', 'DOUBLE PRECISION', 'DOUBLE', 'FLOAT');
    case 'varchar': {
      // PostgreSQL and MySQL texts hold any alphabet; in SQL Server that takes an N type.
      const national = t.national || from === 'postgres' || from === 'mysql';
      if (to === 'oracle') {
        if (t.length > (t.national ? 2000 : 4000)) return t.national ? 'NCLOB' : 'CLOB';
        return t.national ? `NVARCHAR2(${t.length})` : `VARCHAR2(${t.length}${from === 'oracle' ? '' : ' CHAR'})`;
      }
      if (to === 'sqlserver') return `${national ? 'N' : ''}VARCHAR(${t.length > (national ? 4000 : 8000) ? 'MAX' : t.length})`;
      return to === 'mysql' && t.length > 16383 ? 'LONGTEXT' : `VARCHAR(${t.length})`;
    }
    case 'char':
      if (to === 'sqlserver') return `${t.national ? 'N' : ''}CHAR(${t.length})`;
      if (to === 'mysql' && t.length > 255) return `VARCHAR(${t.length})`;
      return `${to === 'oracle' && t.national ? 'N' : ''}CHAR(${t.length})`;
    case 'text':
      return pick('CLOB', 'TEXT', 'LONGTEXT', 'NVARCHAR(MAX)');
    case 'date':
      return 'DATE';
    case 'datetime':
      if (to === 'mysql') return t.precision === 0 ? 'DATETIME' : timed('DATETIME', t.precision ?? 6, 6);
      return timed(pick('TIMESTAMP', 'TIMESTAMP', '', 'DATETIME2'), t.precision, to === 'oracle' ? 9 : to === 'postgres' ? 6 : 7);
    case 'zoned':
      if (to === 'mysql') return timed('TIMESTAMP', t.precision ?? 6, 6);
      if (to === 'sqlserver') return timed('DATETIMEOFFSET', t.precision, 7);
      return `${timed('TIMESTAMP', t.precision, to === 'oracle' ? 9 : 6)} WITH TIME ZONE`;
    case 'time':
      return to === 'oracle' ? 'INTERVAL DAY TO SECOND' : timed('TIME', t.precision, to === 'sqlserver' ? 7 : 6);
    case 'bool':
      return pick('NUMBER(1)', 'BOOLEAN', 'TINYINT(1)', 'BIT');
    case 'blob':
      return pick('BLOB', 'BYTEA', 'LONGBLOB', 'VARBINARY(MAX)');
    case 'binary':
      if (to === 'oracle') return t.length > 2000 ? 'BLOB' : `RAW(${t.length})`;
      if (to === 'postgres') return 'BYTEA';
      return `VARBINARY(${to === 'sqlserver' && t.length > 8000 ? 'MAX' : t.length})`;
    case 'uuid':
      return pick('RAW(16)', 'UUID', 'CHAR(36)', 'UNIQUEIDENTIFIER');
    case 'json':
      return pick('CLOB', 'JSONB', 'JSON', 'NVARCHAR(MAX)');
    case 'xml':
      return pick('XMLTYPE', 'XML', 'LONGTEXT', 'XML');
  }
}

/** Whether two types are the same one, however they are written: INT and INTEGER, DECIMAL(5) and NUMERIC(5,0). */
export function sameType(a: string, b: string, dialect: Dialect): boolean {
  const plain = (type: string) => type.toUpperCase().replace(/\s+/g, '');
  if (plain(a) === plain(b)) return true;
  const [x, y] = [readType(a, dialect), readType(b, dialect)];
  // Reading a NUMBER(p) forgets its exact size.
  if (!x || !y || [a, b].some((type) => /^\s*NUMBER/i.test(type))) return false;
  return JSON.stringify(x) === JSON.stringify(y);
}

export type Converted = { text: string; warning?: string };

/**
 * The same type in another database. `key` is for columns that identify rows or join tables: a number
 * without size is then a whole number.
 */
export function convertType(type: string, from: Dialect, to: Dialect, key = false): Converted {
  const text = type.trim();
  const source = to !== 'oracle' && ONLY_ORACLE.test(text) ? 'oracle' : from;
  if (source === to || !text) return { text };
  const neutral = readType(text, source);
  if (!neutral) return { text, warning: `el tipo ${text} no tiene un equivalente conocido en ${DIALECT_LABELS[to]}; se dejó igual.` };
  if (key && neutral.kind === 'decimal' && neutral.precision === undefined && to !== 'oracle') return { text: 'BIGINT' };
  const result = writeType(neutral, to, source);
  if (neutral.kind === 'datetime' && neutral.fromDate) return { text: result, warning: `DATE de Oracle también guarda la hora; se usó ${result}. Si solo necesitas la fecha, cámbialo a DATE.` };
  if (neutral.kind === 'zoned' && to === 'mysql') return { text: result, warning: `${DIALECT_LABELS.mysql} no guarda la zona horaria; se usó ${result}.` };
  if (neutral.kind === 'time' && to === 'oracle') return { text: result, warning: `Oracle no tiene un tipo solo para la hora; se usó ${result}.` };
  if (/^(ENUM|SET)\b/i.test(text)) return { text: result, warning: `${text.split('(')[0].toUpperCase()} solo existe en MySQL; se usó ${result}. Agrega un CHECK si quieres limitar los valores.` };
  return { text: result };
}

// ---------------------------------------------------------------------------
// Default values
// ---------------------------------------------------------------------------

/** Takes away the parentheses around a whole expression: ((0)) → 0. */
export function unwrap(expression: string): string {
  let text = expression.trim();
  while (text.startsWith('(') && text.endsWith(')')) {
    let depth = 0;
    let quoted = false;
    // The first parenthesis has to be closed by the last one.
    for (let i = 0; i < text.length - 1; i++) {
      if (text[i] === "'") quoted = !quoted;
      else if (!quoted && text[i] === '(') depth++;
      else if (!quoted && text[i] === ')' && --depth === 0) return text;
    }
    text = text.slice(1, -1).trim();
  }
  return text;
}

const NOW = /^(SYSDATE|SYSTIMESTAMP(\s*\(\d*\))?|LOCALTIMESTAMP(\s*\(\d*\))?|CURRENT_TIMESTAMP(\s*\(\d*\))?|(NOW|GETDATE|SYSDATETIME|GETUTCDATE|SYSUTCDATETIME|SYSDATETIMEOFFSET|CLOCK_TIMESTAMP)\s*\(\s*\d*\s*\))$/i;
const TODAY = /^(CURRENT_DATE|CURDATE\s*\(\s*\)|TRUNC\s*\(\s*SYSDATE\s*\))$/i;
const NEW_ID = /^(SYS_GUID|GEN_RANDOM_UUID|UUID_GENERATE_V4|UUID|NEWID|NEWSEQUENTIALID)\s*\(\s*\)$/i;
const isPlain = (text: string) => /^[+-]?\d+(\.\d+)?$/.test(text) || /^(NULL|N?'(?:[^']|'')*')$/i.test(text);

/** The same default value in another database. `type` is the column's type once converted. */
export function convertDefault(value: string, from: Dialect, to: Dialect, type: string): Converted {
  if (from === to) return { text: value.trim() };
  // 'x'::character varying is how PostgreSQL writes a plain text.
  const text = unwrap(value).replace(/^('(?:[^']|'')*'|[\w.+-]+(?:\(\))?)::[\w\s."]+(\(\d+(,\d+)?\))?(\[\])?$/, '$1');
  if (to === 'postgres' && /^BOOL/i.test(type)) {
    const flag = /^'?([01]|b'[01]'?)'?$/i.exec(text);
    if (flag) return { text: flag[1].includes('1') ? 'TRUE' : 'FALSE' };
  }
  if (/^(TRUE|FALSE)$/i.test(text)) return { text: to === 'postgres' || to === 'mysql' ? text.toUpperCase() : /^TRUE$/i.test(text) ? '1' : '0' };
  if (isPlain(text)) return { text: to === 'sqlserver' || to === 'oracle' ? text : text.replace(/^N'/i, "'") };
  if (NOW.test(text)) {
    if (to === 'oracle') return { text: /^DATE$/i.test(type) ? 'SYSDATE' : 'SYSTIMESTAMP' };
    // MySQL wants the same number of decimals as the column.
    const decimals = to === 'mysql' ? /\((\d)\)/.exec(type)?.[1] : undefined;
    if (to === 'mysql' && /^DATE$/i.test(type)) return { text: '(CURRENT_DATE)' };
    return { text: `CURRENT_TIMESTAMP${decimals ? `(${decimals})` : ''}` };
  }
  if (TODAY.test(text)) {
    if (to === 'mysql') return { text: '(CURRENT_DATE)' };
    return { text: { oracle: 'TRUNC(SYSDATE)', postgres: 'CURRENT_DATE', sqlserver: 'CAST(GETDATE() AS DATE)' }[to] };
  }
  if (NEW_ID.test(text)) return { text: { oracle: 'SYS_GUID()', postgres: 'gen_random_uuid()', mysql: '(UUID())', sqlserver: 'NEWID()' }[to] };
  return { text: value.trim(), warning: `el valor por defecto ${value.trim()} se copió como está; revisa que sirva en ${DIALECT_LABELS[to]}.` };
}

// ---------------------------------------------------------------------------
// Which database a script is for
// ---------------------------------------------------------------------------

const SIGNS: Record<Dialect, RegExp[]> = {
  oracle: [/\b(N?VARCHAR2|NUMBER|N?CLOB)\b/i, /\bSYSDATE\b/i, /\bENABLE\b\s*[;,)]/i, /\bMODIFY\s*\(/i, /\bTABLESPACE\b|\bPCTFREE\b/i, /^\s*\/\s*$/m, /\bADD\s*\(/i],
  postgres: [/\b(BIG|SMALL)?SERIAL\b/i, /\b(CHARACTER VARYING|BYTEA|JSONB|TIMESTAMPTZ)\b/i, /::\s*\w+/, /\bnextval\s*\(/i, /\bOWNER TO\b/i, /\bALTER TABLE ONLY\b/i, /\$\w*\$/, /\bWITHOUT TIME ZONE\b/i, /\bTEXT\b(?!\s*\()/i],
  mysql: [/`/, /\bAUTO_INCREMENT\b/i, /\bENGINE\s*=/i, /\b(TINY|MEDIUM|LONG)(TEXT|BLOB|INT)\b(?!\s+PRIMARY)/i, /\bUNSIGNED\b/i, /\bDEFAULT CHARSET\b|\bCHARACTER SET\b/i, /\bENUM\s*\(/i, /\bCOMMENT\s*=?\s*'/i],
  sqlserver: [/\[\w+\]\.\[|\[\w+\]\s*[([]/, /^\s*GO\s*;?\s*$/im, /\bIDENTITY\s*\(/i, /\bNVARCHAR\b/i, /\bDATETIME2\b|\bUNIQUEIDENTIFIER\b|\bDATETIMEOFFSET\b/i, /\bsp_addextendedproperty\b/i, /\bNONCLUSTERED\b|\bCLUSTERED\b/i, /\bGETDATE\s*\(/i, /\bBIT\b/i],
};

/** The database a script seems to be written for; `fallback` when nothing gives it away. */
export function detectDialect(sql: string, fallback: Dialect = 'oracle'): Dialect {
  const scores = DIALECTS.map((d) => ({ d, score: SIGNS[d].filter((sign) => sign.test(sql)).length }));
  const best = Math.max(...scores.map((s) => s.score));
  const winners = scores.filter((s) => s.score === best).map((s) => s.d);
  return best === 0 || winners.includes(fallback) ? fallback : winners[0];
}
