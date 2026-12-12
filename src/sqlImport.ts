/**
 * Reads a DDL script (Oracle, PostgreSQL, MySQL or SQL Server) and turns it into diagram tables and relations.
 * Understands CREATE TABLE (columns, DEFAULT, numbered columns, inline and table constraints: PRIMARY KEY,
 * UNIQUE, CHECK, FOREIGN KEY ... ON DELETE), ALTER TABLE ... ADD (columns and constraints) and MODIFY / ALTER COLUMN,
 * and comments on tables and columns. A script may alter tables it does not create: those changes go to the diagram's
 * tables. Everything else (sequences, indexes, SELECT, procedures, ...) is counted and ignored.
 */
import { pairKey } from './ddl';
import { convertDefault, convertType, serialType, unwrap, type Dialect } from './dialects';
import {
  newId,
  TABLE_HEADER_COLOR,
  type Cardinality,
  type Column,
  type OnDeleteAction,
  type RelationEdge,
  type TableNode,
} from './types';

// ---------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------

type Token = {
  kind: 'word' | 'quoted' | 'string' | 'number' | 'punct';
  value: string;
  /** Position in the source, so expressions can be copied exactly as written. */
  start: number;
  end: number;
  source: string;
  /** It is the first one of its line. */
  first: boolean;
};

const WORD = /[A-Za-z_][\w$#]*/y;
const NUMBER = /\d+(?:\.\d+)?/y;

const DOLLAR_QUOTE = /\$(?:[A-Za-z_]\w*)?\$/y;
const GO = /GO[ \t]*(?:\d+[ \t]*)?(?=\r?\n|$)/iy;

function tokenize(sql: string, dialect: Dialect): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let atLineStart = true;
  let first = true;
  const push = (kind: Token['kind'], value: string, start: number, end: number) => {
    tokens.push({ kind, value, start, end, source: sql, first });
    first = false;
  };
  /** A name between quotes; its closing quote, doubled, is part of the name. */
  const quotedName = (close: string) => {
    let end = i + 1;
    let text = '';
    while (end < sql.length) {
      if (sql[end] === close) {
        if (sql[end + 1] !== close) break;
        end++;
      }
      text += sql[end++];
    }
    push('quoted', text, i, Math.min(end + 1, sql.length));
    i = end + 1;
  };

  while (i < sql.length) {
    const c = sql[i];
    if (c === '\n') {
      atLineStart = true;
      first = true;
      i++;
      continue;
    }
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if ((c === '-' && sql[i + 1] === '-') || (c === '#' && dialect === 'mysql')) {
      while (i < sql.length && sql[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      i = end < 0 ? sql.length : end + 2;
      continue;
    }
    // A "/" alone on its line ends a PL/SQL block (SQL*Plus convention).
    if (c === '/' && atLineStart) {
      let j = i + 1;
      while (j < sql.length && sql[j] !== '\n' && /\s/.test(sql[j])) j++;
      if (j >= sql.length || sql[j] === '\n') {
        push('punct', ';', i, i + 1);
        i = j;
        continue;
      }
    }
    // GO, alone on its line, sends what is above it (SQL Server).
    if (dialect === 'sqlserver' && atLineStart && /g/i.test(c)) {
      GO.lastIndex = i;
      const go = GO.exec(sql);
      if (go) {
        push('punct', ';', i, i + 2);
        i += go[0].length;
        continue;
      }
    }
    atLineStart = false;

    // $$ ... $$ or $tag$ ... $tag$: the body of a function (PostgreSQL).
    if (c === '$' && dialect === 'postgres') {
      DOLLAR_QUOTE.lastIndex = i;
      const tag = DOLLAR_QUOTE.exec(sql)?.[0];
      if (tag) {
        const end = sql.indexOf(tag, i + tag.length);
        const stop = end < 0 ? sql.length : end + tag.length;
        push('string', sql.slice(i + tag.length, end < 0 ? sql.length : end), i, stop);
        i = stop;
        continue;
      }
    }

    if (c === "'") {
      let j = i + 1;
      let text = '';
      while (j < sql.length) {
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") {
            text += "'";
            j += 2;
            continue;
          }
          break;
        }
        // In MySQL a backslash makes the next character part of the text, even a quote.
        if (dialect === 'mysql' && sql[j] === '\\' && j + 1 < sql.length) j++;
        text += sql[j++];
      }
      push('string', text, i, Math.min(j + 1, sql.length));
      i = j + 1;
      continue;
    }
    if (c === '"' || (c === '`' && dialect === 'mysql')) {
      quotedName(c);
      continue;
    }
    if (c === '[' && dialect === 'sqlserver') {
      quotedName(']');
      continue;
    }
    WORD.lastIndex = i;
    const word = WORD.exec(sql);
    if (word) {
      push('word', word[0], i, i + word[0].length);
      i += word[0].length;
      continue;
    }
    NUMBER.lastIndex = i;
    const num = NUMBER.exec(sql);
    if (num) {
      push('number', num[0], i, i + num[0].length);
      i += num[0].length;
      continue;
    }
    push('punct', c, i, i + 1);
    i++;
  }
  return tokens;
}

/** In SQL Server the ";" is optional: these words at the start of a line begin another statement. */
const STARTS = new Set(['CREATE', 'ALTER', 'EXEC', 'EXECUTE', 'INSERT', 'USE', 'PRINT', 'IF', 'DECLARE']);

function splitStatements(tokens: Token[], dialect: Dialect): Token[][] {
  const statements: Token[][] = [];
  let current: Token[] = [];
  let depth = 0;
  tokens.forEach((token, i) => {
    const starts =
      dialect === 'sqlserver' && token.first && depth <= 0 && token.kind === 'word' && STARTS.has(token.value.toUpperCase()) && tokens[i + 1]?.value.toUpperCase() !== 'COLUMN';
    if (token.kind === 'punct' && token.value === '(') depth++;
    if (token.kind === 'punct' && token.value === ')') depth--;
    const ends = token.kind === 'punct' && token.value === ';';
    if (ends || starts) {
      if (current.length) statements.push(current);
      current = [];
      depth = 0;
    }
    if (!ends) current.push(token);
  });
  if (current.length) statements.push(current);
  return statements;
}

/** The original SQL text covered by a token range, with line breaks collapsed. */
function sourceText(tokens: Token[]): string {
  if (!tokens.length) return '';
  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  return first.source.slice(first.start, last.end).replace(/\s*\n\s*/g, ' ').trim();
}

// ---------------------------------------------------------------------------
// Cursor helpers
// ---------------------------------------------------------------------------

class Cursor {
  i = 0;
  constructor(
    readonly tokens: Token[],
    readonly dialect: Dialect,
  ) {}

  peek(offset = 0): Token | undefined {
    return this.tokens[this.i + offset];
  }
  done(): boolean {
    return this.i >= this.tokens.length;
  }
  isWord(word: string, offset = 0): boolean {
    const t = this.peek(offset);
    return !!t && t.kind === 'word' && t.value.toUpperCase() === word;
  }
  isPunct(p: string, offset = 0): boolean {
    const t = this.peek(offset);
    return !!t && t.kind === 'punct' && t.value === p;
  }
  acceptWord(word: string): boolean {
    if (!this.isWord(word)) return false;
    this.i++;
    return true;
  }
  /** Accepts several words in a row, or none. */
  acceptWords(...list: string[]): boolean {
    if (!list.every((word, k) => this.isWord(word, k))) return false;
    this.i += list.length;
    return true;
  }
  /** Reads `name`, `schema.name` or `"Quoted"`; returns every dotted part, as the database keeps it. */
  readName(): string[] {
    const parts: string[] = [];
    for (;;) {
      const t = this.peek();
      if (!t || (t.kind !== 'word' && t.kind !== 'quoted')) break;
      const word = this.dialect === 'oracle' ? t.value.toUpperCase() : this.dialect === 'postgres' ? t.value.toLowerCase() : t.value;
      parts.push(t.kind === 'quoted' ? t.value : word);
      this.i++;
      if (!this.isPunct('.')) break;
      this.i++;
    }
    return parts;
  }
  /** Returns the tokens inside the parenthesis group starting at the cursor, and moves past it. */
  readGroup(): Token[] {
    if (!this.isPunct('(')) return [];
    let depth = 0;
    const start = this.i + 1;
    for (; this.i < this.tokens.length; this.i++) {
      const t = this.tokens[this.i];
      if (t.kind !== 'punct') continue;
      if (t.value === '(') depth++;
      if (t.value === ')' && --depth === 0) {
        const inner = this.tokens.slice(start, this.i);
        this.i++;
        return inner;
      }
    }
    return this.tokens.slice(start);
  }
  /** Reads `(A, B, "c")` as a list of names. */
  readNameList(): string[] {
    return splitTopLevel(this.readGroup())
      .map((item) => new Cursor(item, this.dialect).readName().at(-1))
      .filter((n): n is string => !!n);
  }
}

function splitTopLevel(tokens: Token[]): Token[][] {
  const items: Token[][] = [];
  let current: Token[] = [];
  let depth = 0;
  for (const t of tokens) {
    if (t.kind === 'punct' && t.value === '(') depth++;
    if (t.kind === 'punct' && t.value === ')') depth--;
    if (t.kind === 'punct' && t.value === ',' && depth === 0) {
      items.push(current);
      current = [];
    } else {
      current.push(t);
    }
  }
  if (current.length) items.push(current);
  return items;
}

// ---------------------------------------------------------------------------
// Parsed model
// ---------------------------------------------------------------------------

type ParsedColumn = {
  name: string;
  type: string;
  nullable: boolean;
  /** NULL or NOT NULL was written (a MODIFY without it leaves the column as it was). */
  nullSpecified?: boolean;
  pk: boolean;
  defaultValue?: string;
  comment?: string;
  identity?: boolean;
  /** DROP DEFAULT: there is no default any more. */
  dropDefault?: boolean;
};
type ParsedTable = {
  name: string;
  columns: ParsedColumn[];
  comment?: string;
  pkName?: string;
  uniques: { name?: string; columns: string[] }[];
  checks: { name?: string; expression: string }[];
  /** Set when the script changes the table without creating it: everything here is a change to apply. */
  partial?: {
    modified: ParsedColumn[];
    /** Columns of a PRIMARY KEY added to columns that are not in the script. */
    pkColumns: string[];
    comments: Map<string, string>;
  };
};
type ParsedForeignKey = {
  name?: string;
  child: string;
  childColumns: string[];
  parent: string;
  parentColumns: string[] | null;
  onDelete: OnDeleteAction;
};

export type ParsedScript = {
  tables: ParsedTable[];
  foreignKeys: ParsedForeignKey[];
  ignored: Record<string, number>;
  warnings: string[];
  dialect: Dialect;
};

const COLUMN_STOP = new Set([
  'DEFAULT',
  'NOT',
  'NULL',
  'CONSTRAINT',
  'PRIMARY',
  'REFERENCES',
  'UNIQUE',
  'CHECK',
  'GENERATED',
  'COLLATE',
  'ENABLE',
  'DISABLE',
  'VISIBLE',
  'INVISIBLE',
  'ENCRYPT',
  'AS',
  'SORT',
]);
/** More words that end the type, once it has started, in the other databases. */
const TYPE_STOP: Partial<Record<Dialect, Set<string>>> = {
  postgres: new Set(['STORAGE', 'COMPRESSION', 'DEFERRABLE']),
  mysql: new Set(['AUTO_INCREMENT', 'COMMENT', 'CHARACTER', 'CHARSET', 'ON', 'KEY', 'STORED', 'VIRTUAL', 'FIRST', 'AFTER', 'COLUMN_FORMAT', 'STORAGE', 'SERIAL']),
  sqlserver: new Set(['IDENTITY', 'ROWGUIDCOL', 'SPARSE', 'PERSISTED', 'FILESTREAM', 'MASKED', 'WITH', 'INDEX']),
};
/** Words that end a DEFAULT expression. */
const DEFAULT_STOP = new Set([
  ...['NOT', 'NULL', 'CONSTRAINT', 'PRIMARY', 'REFERENCES', 'UNIQUE', 'CHECK', 'ENABLE', 'DISABLE'],
  ...['COMMENT', 'ON', 'AUTO_INCREMENT', 'COLLATE', 'GENERATED', 'IDENTITY', 'KEY', 'FIRST', 'AFTER', 'ROWGUIDCOL'],
]);
const CONSTRAINT_START = new Set(['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK']);
/** Indexes and other parts of a CREATE TABLE that are not drawn. */
const NOT_DRAWN: Partial<Record<Dialect, Set<string>>> = {
  postgres: new Set(['EXCLUDE', 'LIKE']),
  mysql: new Set(['KEY', 'INDEX', 'FULLTEXT', 'SPATIAL']),
  sqlserver: new Set(['INDEX', 'PERIOD']),
};
/** The words of a list in capital letters; what is not a word, empty. */
const wordsOf = (tokens: Token[]) => tokens.map((t) => (t.kind === 'word' ? t.value.toUpperCase() : ''));
const startsWith = (item: Token[], set: Set<string> | undefined) => item[0]?.kind === 'word' && !!set?.has(item[0].value.toUpperCase());

/** Joins type tokens back into text: NUMBER(12,2), VARCHAR2(50 CHAR), TIMESTAMP(6) WITH TIME ZONE. */
function joinType(tokens: { kind: Token['kind']; value: string }[]): string {
  let text = '';
  tokens.forEach((t, idx) => {
    const prev = tokens[idx - 1];
    // Space between two words/numbers, and after ")" before a word; never around other punctuation.
    const space = !!prev && t.kind !== 'punct' && (prev.kind !== 'punct' || prev.value === ')');
    // The values of an ENUM keep their letters.
    const part = t.kind === 'string' ? `'${t.value.replace(/'/g, "''")}'` : t.kind === 'quoted' ? `"${t.value}"` : t.value.toUpperCase();
    text += (space ? ' ' : '') + part;
  });
  return text;
}

/** The usual short name of a type: CHARACTER VARYING(50) → VARCHAR(50), INT(11) → INT. */
function shortType(type: string, dialect: Dialect): string {
  if (dialect === 'postgres') {
    return type
      .replace(/^(?:PG_CATALOG|PUBLIC)\./, '')
      .replace(/^CHARACTER VARYING/, 'VARCHAR')
      .replace(/^CHARACTER\b/, 'CHAR')
      .replace(/ WITHOUT TIME ZONE$/, '');
  }
  // The size of a whole number is only how wide it is shown, except in TINYINT(1), which is a yes or no.
  if (dialect === 'mysql') return type.replace(/^((?:SMALL|MEDIUM|BIG)?INT|INTEGER)\(\d+\)/, '$1').replace(/^TINYINT\((?!1\))\d+\)/, 'TINYINT');
  return type;
}

/** What happens with the rows that reference a deleted one; ON UPDATE and MATCH are read and left out. */
function readOnDelete(cur: Cursor): OnDeleteAction {
  let action: OnDeleteAction = '';
  for (;;) {
    if (cur.acceptWord('MATCH')) {
      cur.i++;
      continue;
    }
    const deletes = cur.acceptWords('ON', 'DELETE');
    if (!deletes && !cur.acceptWords('ON', 'UPDATE')) return action;
    let read: OnDeleteAction = '';
    if (cur.acceptWord('CASCADE')) read = 'CASCADE';
    else if (cur.acceptWords('SET', 'NULL')) read = 'SET NULL';
    else if (!cur.acceptWords('NO', 'ACTION') && !cur.acceptWords('SET', 'DEFAULT')) cur.acceptWord('RESTRICT');
    if (deletes) action = read;
  }
}

/** Names are compared without looking at capital letters, which most databases ignore. */
const key = (name: string) => name.trim().toUpperCase();
const findColumn = <C extends { name: string }>(columns: C[], name: string) => columns.find((c) => key(c.name) === key(name));

/** PRIMARY KEY CLUSTERED (...), PRIMARY KEY USING BTREE (...): moves to the list of columns. */
function skipToColumns(cur: Cursor): void {
  while (!cur.done() && !cur.isPunct('(')) cur.i++;
}

/** Parses one constraint (table level, or inline after a column when `column` is given). */
function parseConstraint(cur: Cursor, table: ParsedTable, fks: ParsedForeignKey[], column?: ParsedColumn): void {
  const name = cur.acceptWord('CONSTRAINT') ? cur.readName().at(-1) : undefined;

  // Named NOT NULL / NULL on a column: CONSTRAINT nn_x NOT NULL
  if (column && cur.isWord('NOT') && cur.isWord('NULL', 1)) {
    column.nullable = false;
    column.nullSpecified = true;
    cur.i += 2;
    return;
  }
  if (column && cur.acceptWord('NULL')) {
    column.nullSpecified = true;
    return;
  }

  if (cur.acceptWord('PRIMARY')) {
    cur.acceptWord('KEY');
    if (!column) skipToColumns(cur);
    const names = column ? [column.name] : cur.readNameList();
    for (const colName of names) {
      const col = findColumn(table.columns, colName);
      if (col) {
        col.pk = true;
        col.nullable = false;
      } else {
        table.partial?.pkColumns.push(colName);
      }
    }
    if (name) table.pkName = name;
    return;
  }
  if (cur.acceptWord('FOREIGN')) {
    cur.acceptWord('KEY');
    skipToColumns(cur);
    const childColumns = cur.readNameList();
    if (!cur.acceptWord('REFERENCES')) return;
    const parent = cur.readName().at(-1);
    const parentColumns = cur.isPunct('(') ? cur.readNameList() : null;
    const onDelete = readOnDelete(cur);
    if (parent) fks.push({ name, child: table.name, childColumns, parent, parentColumns, onDelete });
    return;
  }
  if (cur.acceptWord('REFERENCES')) {
    const parent = cur.readName().at(-1);
    const parentColumns = cur.isPunct('(') ? cur.readNameList() : null;
    const onDelete = readOnDelete(cur);
    if (parent && column) fks.push({ name, child: table.name, childColumns: [column.name], parent, parentColumns, onDelete });
    return;
  }
  if (cur.acceptWord('UNIQUE')) {
    if (column) {
      cur.acceptWord('KEY');
      table.uniques.push({ name, columns: [column.name] });
      return;
    }
    // MySQL also writes the name here: UNIQUE KEY name (...).
    let own: string | undefined;
    if (cur.dialect === 'mysql') {
      if (!cur.acceptWord('KEY')) cur.acceptWord('INDEX');
      if (!cur.isPunct('(') && !cur.isWord('USING')) own = cur.readName().at(-1);
    }
    skipToColumns(cur);
    const columns = cur.readNameList();
    if (columns.length) table.uniques.push({ name: name ?? own, columns });
    return;
  }
  if (cur.acceptWord('CHECK')) {
    const expression = sourceText(cur.readGroup());
    if (expression) table.checks.push({ name, expression });
  }
}

function parseColumn(cur: Cursor, table: ParsedTable, fks: ParsedForeignKey[]): void {
  const name = cur.readName().at(-1);
  if (!name) return;

  const typeTokens: { kind: Token['kind']; value: string }[] = [];
  while (!cur.done()) {
    const t = cur.peek()!;
    if (t.kind === 'word' && COLUMN_STOP.has(t.value.toUpperCase())) break;
    if (t.kind === 'word' && typeTokens.length && TYPE_STOP[cur.dialect]?.has(t.value.toUpperCase())) break;
    if (t.kind === 'quoted' && cur.dialect === 'sqlserver') {
      typeTokens.push({ kind: 'word', value: t.value });
      cur.i++;
      continue;
    }
    if (t.kind === 'punct' && t.value === '(') {
      typeTokens.push({ kind: 'punct', value: '(' }, ...cur.readGroup(), { kind: 'punct', value: ')' });
      continue;
    }
    typeTokens.push(t);
    cur.i++;
  }

  const type = shortType(joinType(typeTokens), cur.dialect);
  const column: ParsedColumn = { name, type: serialType(type) ?? type, nullable: true, pk: false };
  if (serialType(type)) Object.assign(column, { identity: true, nullable: false });
  const existing = table.columns.findIndex((c) => key(c.name) === key(name));
  if (existing >= 0) table.columns[existing] = column;
  else table.columns.push(column);
  readAttributes(cur, table, fks, column);
}

/** A default value; the next number of a sequence makes it a numbered column. */
function setDefault(column: ParsedColumn, expression: string, dialect: Dialect): void {
  if (dialect === 'postgres' && /^nextval\s*\(/i.test(expression)) column.identity = true;
  // SQL Server wraps every default: ((0)).
  else column.defaultValue = dialect === 'sqlserver' ? unwrap(expression) : expression;
}

/** Reads what follows the type of a column. */
function readAttributes(cur: Cursor, table: ParsedTable, fks: ParsedForeignKey[], column: ParsedColumn): void {
  while (!cur.done()) {
    if (cur.isWord('NOT') && cur.isWord('NULL', 1)) {
      column.nullable = false;
      column.nullSpecified = true;
      cur.i += 2;
    } else if (cur.acceptWords('NOT', 'FOR', 'REPLICATION')) {
      continue;
    } else if (cur.acceptWord('NULL')) {
      column.nullSpecified = true;
    } else if ((cur.dialect === 'mysql' && cur.acceptWord('AUTO_INCREMENT')) || (cur.dialect === 'sqlserver' && cur.acceptWord('IDENTITY'))) {
      Object.assign(column, { identity: true, nullable: false, nullSpecified: true });
    } else if (cur.acceptWord('GENERATED')) {
      // GENERATED {ALWAYS | BY DEFAULT [ON NULL]} AS IDENTITY; with an expression it is a computed column.
      while (!cur.done() && !cur.isWord('AS')) cur.i++;
      if (cur.acceptWords('AS', 'IDENTITY')) Object.assign(column, { identity: true, nullable: false, nullSpecified: true });
      else cur.i++;
    } else if (cur.dialect === 'mysql' && cur.isWord('COMMENT') && cur.peek(1)?.kind === 'string') {
      column.comment = cur.peek(1)!.value;
      cur.i += 2;
    } else if (cur.acceptWords('ON', 'UPDATE')) {
      // ON UPDATE CURRENT_TIMESTAMP (MySQL).
      cur.i++;
    } else if (cur.acceptWord('DEFAULT')) {
      // ON NULL variant: DEFAULT ON NULL <expr>
      if (cur.isWord('ON') && cur.isWord('NULL', 1)) cur.i += 2;
      const start = cur.i;
      while (!cur.done()) {
        const t = cur.peek()!;
        if (t.kind === 'word' && DEFAULT_STOP.has(t.value.toUpperCase())) {
          // "DEFAULT NULL" is a valid expression on its own.
          if (cur.i === start && t.value.toUpperCase() === 'NULL') {
            cur.i++;
            continue;
          }
          break;
        }
        if (cur.isPunct('(')) cur.readGroup();
        else cur.i++;
      }
      const expression = sourceText(cur.tokens.slice(start, cur.i));
      // MySQL writes DEFAULT NULL in every column that accepts nulls.
      if (expression && !(cur.dialect === 'mysql' && /^NULL$/i.test(expression))) setDefault(column, expression, cur.dialect);
    } else if (['CONSTRAINT', 'PRIMARY', 'REFERENCES', 'UNIQUE', 'CHECK'].some((w) => cur.isWord(w))) {
      parseConstraint(cur, table, fks, column);
    } else if (cur.isPunct('(')) {
      cur.readGroup();
    } else {
      cur.i++;
    }
  }
}

function parseItem(tokens: Token[], table: ParsedTable, fks: ParsedForeignKey[], dialect: Dialect): void {
  const cur = new Cursor(tokens, dialect);
  const first = cur.peek();
  if (!first) return;
  if (first.kind === 'word' && CONSTRAINT_START.has(first.value.toUpperCase())) {
    parseConstraint(cur, table, fks);
  } else {
    parseColumn(cur, table, fks);
  }
}

/** ALTER TABLE ... MODIFY: changes only what is written (type, DEFAULT, NULL / NOT NULL, inline constraints). */
function parseModify(tokens: Token[], table: ParsedTable, fks: ParsedForeignKey[], warnings: string[], dialect: Dialect): void {
  const scratch: ParsedTable = { name: table.name, columns: [], uniques: table.uniques, checks: table.checks };
  parseColumn(new Cursor(tokens, dialect), scratch, fks);
  const change = scratch.columns[0];
  if (!change) return;
  if (scratch.pkName) table.pkName = scratch.pkName;
  // Out of Oracle the whole column is written again: without NOT NULL it accepts nulls.
  if (dialect !== 'oracle') change.nullSpecified = true;
  changeColumn(table, change, warnings);
}

function changeColumn(table: ParsedTable, change: ParsedColumn, warnings: string[]): void {
  const column = findColumn(table.columns, change.name);
  if (column) applyChange(column, change);
  else if (table.partial) table.partial.modified.push(change);
  else warnings.push(`ALTER TABLE ${table.name} MODIFY: la columna ${change.name} no existe; se omitió.`);
}

/** ALTER TABLE ... ALTER COLUMN name ... (PostgreSQL, SQL Server). Returns whether it changes something drawn. */
function parseAlterColumn(cur: Cursor, table: ParsedTable, fks: ParsedForeignKey[], warnings: string[]): boolean {
  if (cur.dialect === 'sqlserver') {
    parseModify(cur.tokens.slice(cur.i), table, fks, warnings, cur.dialect);
    return true;
  }
  const name = cur.readName().at(-1);
  if (!name) return false;
  const change: ParsedColumn = { name, type: '', nullable: true, pk: false };
  if (cur.acceptWords('SET', 'NOT', 'NULL')) Object.assign(change, { nullable: false, nullSpecified: true });
  else if (cur.acceptWords('DROP', 'NOT', 'NULL')) change.nullSpecified = true;
  else if (cur.acceptWords('DROP', 'DEFAULT')) change.dropDefault = true;
  else if (cur.acceptWords('SET', 'DEFAULT')) setDefault(change, sourceText(cur.tokens.slice(cur.i)), cur.dialect);
  else if (cur.acceptWords('ADD', 'GENERATED')) Object.assign(change, { identity: true, nullable: false, nullSpecified: true });
  else if (cur.acceptWord('TYPE') || cur.acceptWords('SET', 'DATA', 'TYPE')) {
    const rest = cur.tokens.slice(cur.i);
    const using = rest.findIndex((t) => t.kind === 'word' && /^(USING|COLLATE)$/i.test(t.value));
    change.type = shortType(joinType(using < 0 ? rest : rest.slice(0, using)), cur.dialect);
  } else return false;
  changeColumn(table, change, warnings);
  return true;
}

/** Actions of ALTER TABLE that are not ADD: after one of these, a comma does not go on adding. */
const OTHER_ACTIONS = new Set(
  (
    'ALTER DROP RENAME OWNER SET RESET ENABLE DISABLE CHECK NOCHECK REPLICA CLUSTER ATTACH DETACH INHERIT VALIDATE ENGINE ' +
    'AUTO_INCREMENT CONVERT DEFAULT COMMENT SWITCH REBUILD MODIFY CHANGE'
  ).split(' '),
);

/** SQL Server: [CONSTRAINT name] DEFAULT value FOR column. Null when it is something else. */
function readDefaultFor(tokens: Token[], dialect: Dialect): ParsedColumn | null {
  const words = wordsOf(tokens);
  const at = words[0] === 'CONSTRAINT' ? 2 : 0;
  const target = words.lastIndexOf('FOR');
  if (dialect !== 'sqlserver' || words[at] !== 'DEFAULT' || target < at) return null;
  const name = new Cursor(tokens.slice(target + 1), dialect).readName().at(-1);
  if (!name) return null;
  const change: ParsedColumn = { name, type: '', nullable: true, pk: false };
  setDefault(change, sourceText(tokens.slice(at + 1, target)), dialect);
  return change;
}

/**
 * ALTER TABLE in PostgreSQL, MySQL and SQL Server: several changes separated by commas. Returns whether
 * there was something to draw.
 */
function parseAlter(cur: Cursor, tableOf: () => ParsedTable, fks: ParsedForeignKey[], warnings: string[]): boolean {
  const { dialect } = cur;
  let drawn = false;
  let adding = false;
  if (!cur.acceptWords('WITH', 'CHECK')) cur.acceptWords('WITH', 'NOCHECK');
  for (const item of splitTopLevel(cur.tokens.slice(cur.i))) {
    const part = new Cursor(item, dialect);
    if (part.acceptWord('ADD')) adding = true;
    else if (startsWith(item, OTHER_ACTIONS)) adding = false;

    if (adding) {
      // SQL Server goes on after the comma without repeating ADD.
      part.acceptWord('COLUMN');
      part.acceptWords('IF', 'NOT', 'EXISTS');
      // MySQL also writes ADD (a INT, b INT).
      for (const one of part.isPunct('(') ? splitTopLevel(part.readGroup()) : [item.slice(part.i)]) {
        if (startsWith(one, NOT_DRAWN[dialect])) continue;
        const value = readDefaultFor(one, dialect);
        if (value) changeColumn(tableOf(), value, warnings);
        else parseItem(one, tableOf(), fks, dialect);
        drawn = true;
      }
    } else if (dialect === 'mysql' && (part.isWord('MODIFY') || part.isWord('CHANGE'))) {
      const renames = part.isWord('CHANGE');
      part.i++;
      part.acceptWord('COLUMN');
      const table = tableOf();
      if (renames) {
        // CHANGE old new type ...
        const column = findColumn(table.columns, part.readName().at(-1) ?? '');
        const next = new Cursor(item.slice(part.i), dialect).readName().at(-1);
        if (column && next) column.name = next;
      }
      parseModify(item.slice(part.i), table, fks, warnings, dialect);
      drawn = true;
    } else if (part.acceptWord('ALTER')) {
      part.acceptWord('COLUMN');
      if (parseAlterColumn(part, tableOf(), fks, warnings)) drawn = true;
    }
  }
  return drawn;
}

/** sp_addextendedproperty 'MS_Description', text, 'SCHEMA', s, 'TABLE', t [, 'COLUMN', c]: a comment in SQL Server. */
function readDescription(statement: Token[]): { table: string; column?: string; text: string } | null {
  const texts = statement.filter((t) => t.kind === 'string').map((t) => t.value);
  if (!statement.some((t) => /^sp_(add|update)extendedproperty$/i.test(t.value)) || texts[0]?.toUpperCase() !== 'MS_DESCRIPTION') return null;
  const [, text, , , kind, table, inner, column] = texts;
  if (kind?.toUpperCase() !== 'TABLE' || !table) return null;
  if (inner && inner.toUpperCase() !== 'COLUMN') return null;
  return { table, column, text };
}

function applyChange(column: ParsedColumn | Column, change: ParsedColumn): void {
  if (change.type) column.type = change.type;
  if (change.defaultValue !== undefined) column.defaultValue = change.defaultValue;
  if (change.dropDefault || change.identity) delete column.defaultValue;
  if (change.identity) column.identity = true;
  if (change.comment !== undefined) column.comment = change.comment;
  if (change.nullSpecified) column.nullable = change.nullable;
  if (change.pk) column.pk = true;
  if (column.pk) column.nullable = false;
}

function statementKey(cur: Cursor): string {
  const words = cur.tokens.filter((t) => t.kind === 'word').slice(0, 2).map((t) => t.value.toUpperCase());
  if (!words.length) return 'otros';
  return ['CREATE', 'ALTER', 'DROP', 'GRANT'].includes(words[0]) ? words.join(' ') : words[0];
}

export const parseOracleScript = (sql: string): ParsedScript => parseScript(sql, 'oracle');

export function parseScript(sql: string, dialect: Dialect): ParsedScript {
  const result: ParsedScript = { tables: [], foreignKeys: [], ignored: {}, warnings: [], dialect };
  const byName = new Map<string, ParsedTable>();
  /** The table, or a list of changes for it when the script does not create it. */
  const tableOrChanges = (name: string): ParsedTable => {
    let table = byName.get(key(name));
    if (!table) {
      table = { name, columns: [], uniques: [], checks: [], partial: { modified: [], pkColumns: [], comments: new Map() } };
      byName.set(key(name), table);
      result.tables.push(table);
    }
    return table;
  };
  const ignore = (cur: Cursor) => {
    const what = statementKey(cur);
    result.ignored[what] = (result.ignored[what] ?? 0) + 1;
  };
  const setComment = (tableName: string, columnName: string | undefined, text: string) => {
    const table = tableOrChanges(tableName);
    if (columnName === undefined) {
      table.comment = text;
      return;
    }
    const column = findColumn(table.columns, columnName);
    if (column) column.comment = text;
    else table.partial?.comments.set(columnName, text);
  };

  for (const statement of splitStatements(tokenize(sql, dialect), dialect)) {
    const cur = new Cursor(statement, dialect);

    // CREATE [GLOBAL|PRIVATE TEMPORARY] TABLE name ( ... )
    if (cur.isWord('CREATE')) {
      cur.i++;
      while (['GLOBAL', 'PRIVATE', 'TEMPORARY', 'SHARDED', 'DUPLICATED', 'IMMUTABLE', 'BLOCKCHAIN', 'LOCAL', 'TEMP', 'UNLOGGED', 'FOREIGN'].some((w) => cur.isWord(w))) cur.i++;
      if (cur.acceptWord('TABLE')) {
        cur.acceptWords('IF', 'NOT', 'EXISTS');
        const name = cur.readName().at(-1);
        if (!name || !cur.isPunct('(')) {
          result.warnings.push(`No se pudo leer la tabla ${name ?? ''} (¿CREATE TABLE ... AS SELECT?); se omitió.`);
          continue;
        }
        if (byName.has(key(name))) {
          result.warnings.push(
            byName.get(key(name))?.partial
              ? `La tabla ${name} se cambia antes de su CREATE TABLE; esos cambios se omitieron.`
              : `La tabla ${name} se define dos veces; se usó la última.`,
          );
          result.tables = result.tables.filter((t) => key(t.name) !== key(name));
          result.foreignKeys = result.foreignKeys.filter((fk) => key(fk.child) !== key(name));
        }
        const table: ParsedTable = { name, columns: [], uniques: [], checks: [] };
        // Columns first, so table-level constraints can find them regardless of order.
        const items = splitTopLevel(cur.readGroup()).filter((item) => !startsWith(item, NOT_DRAWN[dialect]));
        const isConstraint = (item: Token[]) => startsWith(item, CONSTRAINT_START);
        items.filter((item) => !isConstraint(item)).forEach((item) => parseItem(item, table, result.foreignKeys, dialect));
        items.filter(isConstraint).forEach((item) => parseItem(item, table, result.foreignKeys, dialect));
        if (dialect === 'mysql') {
          // ) ENGINE=InnoDB COMMENT='...'
          const options = statement.slice(cur.i);
          const at = wordsOf(options).lastIndexOf('COMMENT');
          const text = at < 0 ? undefined : options.slice(at + 1, at + 3).find((t) => t.kind === 'string');
          if (text) table.comment = text.value;
        }
        byName.set(key(name), table);
        result.tables.push(table);
        continue;
      }
      cur.i = 0;
      ignore(cur);
      continue;
    }

    // ALTER TABLE name ADD ( ... ) | ADD CONSTRAINT ... | ADD column ... | MODIFY ( ... ) | MODIFY column ...
    if (cur.isWord('ALTER') && cur.isWord('TABLE', 1)) {
      cur.i += 2;
      if (dialect !== 'oracle') {
        cur.acceptWords('IF', 'EXISTS');
        cur.acceptWord('ONLY');
        const altered = cur.readName().at(-1);
        if (!altered || !parseAlter(cur, () => tableOrChanges(altered), result.foreignKeys, result.warnings)) {
          cur.i = 0;
          ignore(cur);
        }
        continue;
      }
      const name = cur.readName().at(-1);
      const isAdd = () => cur.isWord('ADD');
      // MODIFY also changes partitions, constraints and storage, which are not drawn.
      const isModify = () => cur.isWord('MODIFY') && !['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'PARTITION', 'SUBPARTITION', 'DEFAULT', 'LOB', 'NESTED', 'VARRAY'].some((w) => cur.isWord(w, 1));
      if (name && (isAdd() || isModify())) {
        const table = tableOrChanges(name);
        while (isAdd() || isModify()) {
          const add = isAdd();
          cur.i++;
          let items: Token[][];
          if (cur.isPunct('(')) items = splitTopLevel(cur.readGroup());
          else {
            items = [cur.tokens.slice(cur.i)];
            cur.i = cur.tokens.length;
          }
          for (const item of items) {
            if (add) parseItem(item, table, result.foreignKeys, dialect);
            else parseModify(item, table, result.foreignKeys, result.warnings, dialect);
          }
        }
        continue;
      }
      cur.i = 0;
      ignore(cur);
      continue;
    }

    // COMMENT ON TABLE t IS '...' / COMMENT ON COLUMN t.c IS '...'
    if (cur.isWord('COMMENT') && cur.isWord('ON', 1)) {
      cur.i += 2;
      const onColumn = cur.acceptWord('COLUMN');
      if (!onColumn) cur.acceptWord('TABLE');
      const parts = cur.readName();
      const text = cur.acceptWord('IS') ? cur.peek() : undefined;
      if (text?.kind !== 'string') continue;
      const [tableName, columnName] = onColumn ? parts.slice(-2) : [parts.at(-1), undefined];
      if (tableName && (columnName || !onColumn)) setComment(tableName, columnName, text.value);
      continue;
    }

    const description = dialect === 'sqlserver' ? readDescription(statement) : null;
    if (description) {
      setComment(description.table, description.column, description.text);
      continue;
    }

    ignore(cur);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Diagram building
// ---------------------------------------------------------------------------

export type ImportOptions = {
  /** Replace the current diagram, or add the new tables to it. */
  mode: 'replace' | 'add';
  /** Create dashed placeholder tables for tables that are only referenced or altered by the script. */
  createMissing: boolean;
};

export type ImportResult = {
  nodes: TableNode[];
  edges: RelationEdge[];
  /** Tables already in the diagram, with the script's changes applied (same ids). */
  updated: TableNode[];
  newTables: number;
  externalTables: number;
  warnings: string[];
};

/** The script's types and defaults, written for another database. */
export function translateScript(parsed: ParsedScript, to: Dialect): ParsedScript {
  if (parsed.dialect === to) return parsed;
  const warnings = [...parsed.warnings];
  const joined = new Set(
    parsed.foreignKeys.flatMap((fk) => [...fk.childColumns.map((c) => `${key(fk.child)}.${key(c)}`), ...(fk.parentColumns ?? []).map((c) => `${key(fk.parent)}.${key(c)}`)]),
  );
  const translate = (table: ParsedTable) => (c: ParsedColumn): ParsedColumn => {
    const type = convertType(c.type, parsed.dialect, to, c.pk || !!c.identity || joined.has(`${key(table.name)}.${key(c.name)}`));
    const value = c.defaultValue === undefined ? undefined : convertDefault(c.defaultValue, parsed.dialect, to, type.text);
    for (const warning of [type.warning, value?.warning]) if (warning) warnings.push(`${table.name}.${c.name}: ${warning}`);
    return { ...c, type: type.text, defaultValue: value?.text };
  };
  const tables = parsed.tables.map((t) => ({
    ...t,
    columns: t.columns.map(translate(t)),
    partial: t.partial && { ...t.partial, modified: t.partial.modified.map(translate(t)) },
  }));
  return { ...parsed, dialect: to, tables, warnings };
}

export function buildDiagram(parsed: ParsedScript, existing: TableNode[], options: ImportOptions, existingEdges: RelationEdge[] = []): ImportResult {
  const warnings = [...parsed.warnings];
  const nodes = new Map<string, TableNode>(); // all tables available for relations, by name
  const created: TableNode[] = [];
  let externalTables = 0;
  /** A table known only by what the script says about it. */
  const placeholder = (name: string): TableNode => {
    const node: TableNode = {
      id: newId('t'),
      type: 'table',
      position: { x: 0, y: 0 },
      data: { name, headerColor: TABLE_HEADER_COLOR, headerTextColor: '#ffffff', fontFamily: '', external: true, columns: [] },
    };
    nodes.set(key(name), node);
    created.push(node);
    externalTables++;
    return node;
  };

  if (options.mode === 'add') {
    for (const node of existing) nodes.set(key(node.data.name), node);
  }

  /** A table of the diagram as a copy that can be changed; the original stays as it is in the editor. */
  const updated = new Map<string, TableNode>();
  const editable = (node: TableNode): TableNode => {
    if (created.includes(node)) return node;
    const copy = updated.get(node.id) ?? {
      ...node,
      data: {
        ...node.data,
        columns: node.data.columns.map((c) => ({ ...c })),
        uniques: node.data.uniques && [...node.data.uniques],
        checks: node.data.checks && [...node.data.checks],
      },
    };
    updated.set(node.id, copy);
    nodes.set(key(node.data.name), copy);
    return copy;
  };

  /** Applies ALTER TABLE and COMMENT ON to a table the script does not create. */
  const where = options.mode === 'add' ? 'en el script ni en el diagrama' : 'en el script';
  const applyChanges = (table: ParsedTable) => {
    const partial = table.partial!;
    const found = nodes.get(key(table.name));
    const altered =
      table.columns.length + partial.modified.length + partial.pkColumns.length + table.uniques.length + table.checks.length > 0 ||
      parsed.foreignKeys.some((fk) => key(fk.child) === key(table.name));
    if (!found) {
      if (options.mode === 'replace' && existing.some((n) => key(n.data.name) === key(table.name))) replacedByMistake.push(table.name);
      if (!altered) {
        warnings.push(`COMMENT ON ${table.name}: la tabla no está ${where}; se omitió.`);
        return;
      }
      if (!options.createMissing) {
        warnings.push(`ALTER TABLE ${table.name}: la tabla no está ${where}; se omitió.`);
        return;
      }
      warnings.push(`${table.name} no está ${where}: se dibuja como externa, solo con las columnas que menciona el script.`);
    }
    const node = found ? editable(found) : placeholder(table.name);
    const { data } = node;
    const find = (name: string) => data.columns.find((c) => key(c.name) === key(name));
    /** A placeholder learns the columns the script mentions. */
    const mentioned = (name: string, type = ''): Column | undefined => {
      const column = find(name);
      if (column || found) return column;
      const added: Column = { id: newId('c'), name, type, pk: false, fk: false, nullable: true };
      data.columns.push(added);
      return added;
    };

    for (const c of table.columns) {
      const column = find(c.name);
      if (column) {
        warnings.push(`${table.name}.${c.name} ya existe en el diagrama; solo se actualizó su comentario.`);
        if (c.comment !== undefined) column.comment = c.comment;
        continue;
      }
      data.columns.push({
        id: newId('c'),
        name: c.name,
        type: c.type,
        pk: c.pk,
        fk: false,
        nullable: c.nullable && !c.pk,
        status: 'new',
        comment: c.comment,
        defaultValue: c.defaultValue,
        ...(c.identity ? { identity: true } : {}),
      });
    }
    const missing = (name: string, what: string) => warnings.push(`${what}: la columna ${table.name}.${name} no existe en el diagrama; se omitió.`);
    for (const change of partial.modified) {
      const column = mentioned(change.name, change.type);
      if (column) applyChange(column, change);
      else missing(change.name, 'MODIFY');
    }
    for (const name of partial.pkColumns) {
      const column = mentioned(name);
      if (column) Object.assign(column, { pk: true, nullable: false });
      else missing(name, 'PRIMARY KEY');
    }
    for (const [name, comment] of partial.comments) {
      const column = find(name);
      if (column) column.comment = comment;
      else missing(name, 'COMMENT ON COLUMN');
    }
    if (table.comment !== undefined) data.comment = table.comment;
    if (table.pkName) data.pkName = table.pkName;

    // Importing the same script twice must not repeat its constraints.
    const repeated = (list: { name: string }[] | undefined, name?: string) => !!name && !!list?.some((c) => key(c.name) === key(name));
    for (const u of table.uniques) {
      if (repeated(data.uniques, u.name)) continue;
      const columnIds = u.columns.map((name) => mentioned(name)?.id).filter((id): id is string => !!id);
      if (columnIds.length !== u.columns.length) warnings.push(`UNIQUE ${u.name ?? ''} de ${table.name} menciona columnas que no existen.`);
      data.uniques = [...(data.uniques ?? []), { id: newId('uk'), name: u.name ?? '', columnIds }];
    }
    for (const c of table.checks) {
      if (repeated(data.checks, c.name) || (!c.name && data.checks?.some((k) => k.expression === c.expression))) continue;
      data.checks = [...(data.checks ?? []), { id: newId('ck'), name: c.name ?? '', expression: c.expression }];
    }
  };
  const replacedByMistake: string[] = [];

  parsed.tables.forEach((table) => {
    if (table.partial) {
      applyChanges(table);
      return;
    }
    if (nodes.has(key(table.name))) {
      warnings.push(`La tabla ${table.name} ya existe en el diagrama; no se modificó.`);
      return;
    }
    const columns = table.columns.map<Column>((c) => ({
      id: newId('c'),
      name: c.name,
      type: c.type,
      pk: c.pk,
      fk: false,
      nullable: c.nullable && !c.pk,
      comment: c.comment,
      defaultValue: c.defaultValue,
      ...(c.identity ? { identity: true } : {}),
    }));
    const idOf = (name: string) => columns.find((c) => key(c.name) === key(name))?.id;

    const node: TableNode = {
      id: newId('t'),
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        name: table.name,
        headerColor: TABLE_HEADER_COLOR,
        headerTextColor: '#ffffff',
        fontFamily: '',
        comment: table.comment,
        pkName: table.pkName,
        columns,
        uniques: table.uniques.map((u) => {
          const columnIds = u.columns.map(idOf).filter((id): id is string => !!id);
          if (columnIds.length !== u.columns.length) {
            warnings.push(`UNIQUE ${u.name ?? ''} de ${table.name} menciona columnas que no existen.`);
          }
          return { id: newId('uk'), name: u.name ?? '', columnIds };
        }),
        checks: table.checks.map((c) => ({ id: newId('ck'), name: c.name ?? '', expression: c.expression })),
      },
    };
    nodes.set(key(table.name), node);
    created.push(node);
  });

  if (replacedByMistake.length) {
    warnings.unshift(`Tu diagrama ya tiene ${replacedByMistake.join(', ')}. Para aplicarles los cambios, elige «Agregar al diagrama actual».`);
  }

  const edges: RelationEdge[] = [];
  const altered = new Set(parsed.tables.filter((t) => t.partial).map((t) => key(t.name)));

  for (const fk of parsed.foreignKeys) {
    let child = nodes.get(key(fk.child));
    if (!child || (!created.includes(child) && !altered.has(key(fk.child)))) continue; // child table was skipped

    let parent = nodes.get(key(fk.parent));
    if (!parent) {
      if (!options.createMissing) {
        warnings.push(`${fk.child} referencia a ${fk.parent}, que no está en el script; se omitió la relación.`);
        continue;
      }
      parent = placeholder(fk.parent);
    }

    const parentColumns = fk.parentColumns ?? parent.data.columns.filter((c) => c.pk).map((c) => c.name);
    if (parentColumns.length !== fk.childColumns.length || parentColumns.length === 0) {
      warnings.push(`No se pudieron emparejar las columnas de la FK ${fk.name ?? `${fk.child} → ${fk.parent}`}; se omitió.`);
      continue;
    }

    // Composite keys become one edge per column pair, tied together by fkGroup.
    const fkGroup = fk.childColumns.length > 1 ? newId('fk') : undefined;

    const external = !!parent.data.external;
    if (external) parent = editable(parent);
    child = editable(child); // after the parent: they can be the same table
    const [from, to] = [parent, child];
    fk.childColumns.forEach((childName, i) => {
      let childCol = to.data.columns.find((c) => key(c.name) === key(childName));
      if (!childCol && to.data.external) {
        childCol = { id: newId('c'), name: childName, type: '', pk: false, fk: false, nullable: true };
        to.data.columns.push(childCol);
      }
      if (!childCol) {
        warnings.push(`La columna ${fk.child}.${childName} de una FK no existe; se omitió.`);
        return;
      }
      let parentCol = from.data.columns.find((c) => key(c.name) === key(parentColumns[i]));
      if (!parentCol && external) {
        // Placeholder tables only know the columns that are referenced; assume they are the key.
        parentCol = { id: newId('c'), name: parentColumns[i], type: childCol.type, pk: true, fk: false, nullable: false };
        // With the other key columns, before the rest.
        const firstPlain = from.data.columns.findIndex((c) => !c.pk);
        from.data.columns.splice(firstPlain < 0 ? from.data.columns.length : firstPlain, 0, parentCol);
      }
      if (!parentCol) {
        warnings.push(`La columna ${fk.parent}.${parentColumns[i]} referenciada no existe; se omitió la relación.`);
        return;
      }
      childCol.fk = true;
      const pair = pairKey(parentCol.id, childCol.id);
      const columnOf = (handle?: string | null) => handle?.replace(/-[lr]$/, '');
      if (existingEdges.some((e) => pairKey(columnOf(e.sourceHandle), columnOf(e.targetHandle)) === pair)) return; // already drawn
      const targetCard: Cardinality =
        childCol.pk && fk.childColumns.length === 1 ? 'zero-one' : childCol.nullable ? 'zero-many' : 'many';
      edges.push({
        id: newId('e'),
        type: 'relation',
        source: from.id,
        sourceHandle: `${parentCol.id}-r`,
        target: to.id,
        targetHandle: `${childCol.id}-l`,
        data: {
          sourceCard: 'one',
          targetCard,
          label: '',
          constraintName: fk.name ?? '',
          onDelete: fk.onDelete,
          fkGroup,
        },
      });
    });
  }

  return {
    nodes: created,
    edges,
    updated: [...updated.values()],
    newTables: created.length - externalTables,
    externalTables,
    warnings,
  };
}
