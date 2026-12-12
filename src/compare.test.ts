import { describe, expect, it } from 'vitest';
import { readVersion } from './CompareDialog';
import { compareVersions, generateAlter, hasChanges, type Version } from './compare';
import { DIALECTS, type Dialect } from './dialects';
import { sampleDiagram } from './io';
import { isRelation, isTable } from './types';

const BEFORE = `
  CREATE TABLE PAIS ( ID NUMBER(5) NOT NULL, NOMBRE VARCHAR2(50) NOT NULL, CONSTRAINT PK_PAIS PRIMARY KEY (ID), CONSTRAINT UK_PAIS UNIQUE (NOMBRE) );
  CREATE TABLE CLIENTE ( ID NUMBER(10) NOT NULL, NOMBRE VARCHAR2(50), CORREO VARCHAR2(80), TELEFONO VARCHAR2(20), SALDO NUMBER(10,2) DEFAULT 0, PAIS_ID NUMBER(5), CONSTRAINT PK_CLIENTE PRIMARY KEY (ID), CONSTRAINT CK_SALDO CHECK (SALDO >= 0) );
  CREATE TABLE BITACORA ( ID NUMBER(10) NOT NULL, CLIENTE_ID NUMBER(10), CONSTRAINT PK_BITACORA PRIMARY KEY (ID) );
  ALTER TABLE CLIENTE ADD CONSTRAINT FK_CLIENTE_PAIS FOREIGN KEY (PAIS_ID) REFERENCES PAIS (ID);
  ALTER TABLE BITACORA ADD CONSTRAINT FK_BITACORA_CLIENTE FOREIGN KEY (CLIENTE_ID) REFERENCES CLIENTE (ID);`;

const before = (): Version => readVersion(BEFORE, 'antes', 'oracle');

/** The same diagram some changes later, with the same identifiers. */
function after(): Version {
  const v = structuredClone(before0);
  const table = (name: string) => v.nodes.find((n) => n.data.name === name)!;
  const column = (t: string, c: string) => table(t).data.columns.find((x) => x.name === c)!;
  column('CLIENTE', 'NOMBRE').nullable = false;
  column('CLIENTE', 'NOMBRE').type = 'VARCHAR2(120)';
  column('CLIENTE', 'SALDO').defaultValue = '10';
  column('CLIENTE', 'CORREO').name = 'EMAIL';
  column('CLIENTE', 'TELEFONO').status = 'remove';
  column('PAIS', 'ID').type = 'NUMBER(8)';
  column('CLIENTE', 'PAIS_ID').type = 'NUMBER(8)';
  column('PAIS', 'NOMBRE').comment = 'Nombre oficial';
  table('CLIENTE').data.columns.push({ id: 'nueva', name: 'ACTIVO', type: 'NUMBER(1)', pk: false, fk: false, nullable: false, defaultValue: '1', status: 'new' });
  table('CLIENTE').data.uniques = [{ id: 'u1', name: '', columnIds: [column('CLIENTE', 'EMAIL').id] }];
  table('CLIENTE').data.checks = [];
  const log = table('BITACORA');
  v.nodes = v.nodes.filter((n) => n !== log);
  v.edges = v.edges.filter((e) => e.source !== log.id && e.target !== log.id);
  v.nodes.push({
    ...structuredClone(table('PAIS')),
    id: 'ciudad',
    data: { ...table('PAIS').data, name: 'CIUDAD', pkName: '', uniques: [], columns: [{ id: 'c1', name: 'ID', type: 'NUMBER(10)', pk: true, fk: false, nullable: false }, { id: 'c2', name: 'PAIS_ID', type: 'NUMBER(8)', pk: false, fk: true, nullable: true }] },
  });
  const parent = table('PAIS');
  v.edges.push({ id: 'e9', type: 'relation', source: parent.id, sourceHandle: `${parent.data.columns[0].id}-r`, target: 'ciudad', targetHandle: 'c2-l', data: { sourceCard: 'one', targetCard: 'zero-many', label: '' } });
  return { ...v, name: 'después' };
}
const before0 = before();

const compare = (a: Version, b: Version, dialect: Dialect = 'oracle') => compareVersions(a, b, { dialect, schema: '' });
const script = (dialect: Dialect, includeDrops = false) => generateAlter(compare(before0, after(), dialect), { before: 'antes', after: 'después' }, { includeDrops });
/** Statements that would run, without comments. */
const running = (sql: string) => sql.split('\n').filter((l) => l.trim() && !l.startsWith('--')).join('\n');

describe('comparar versiones', () => {
  it('una versión consigo misma no tiene cambios, en ninguna base', () => {
    const { nodes, edges } = sampleDiagram();
    const sample: Version = { name: 'x', nodes: nodes.filter(isTable), edges: edges.filter(isRelation), dialect: 'oracle' };
    for (const dialect of DIALECTS) {
      for (const v of [sample, before0]) {
        const c = compare(v, structuredClone(v), dialect);
        expect(hasChanges(c)).toBe(false);
        expect(running(generateAlter(c, { before: 'a', after: 'b' }, { includeDrops: true }).sql)).toBe('');
      }
      // Read again from the script, with other identifiers.
      expect(hasChanges(compare(before0, before(), dialect))).toBe(false);
    }
  });

  it('encuentra lo que cambió', () => {
    const c = compare(before0, after());
    expect(c.added.map((t) => t.name)).toEqual(['CIUDAD']);
    expect(c.removed.map((t) => t.name)).toEqual(['BITACORA']);
    expect(c.fks.added.map((f) => f.name)).toEqual(['FK_CIUDAD_PAIS']);
    expect(c.fks.removed.map((f) => f.name)).toEqual(['FK_BITACORA_CLIENTE']);
    const client = c.changed.find((t) => t.after.name === 'CLIENTE')!;
    expect(client.columnsAdded.map((x) => x.name)).toEqual(['ACTIVO']);
    expect(client.columnsRemoved.map((x) => x.name)).toEqual(['TELEFONO']);
    expect(client.columnsChanged.map((x) => [x.after.name, x.renamed, x.type, x.nulls, x.defaultValue])).toEqual([
      ['NOMBRE', false, true, true, false],
      ['EMAIL', true, false, false, false],
      ['SALDO', false, false, false, true],
      ['PAIS_ID', false, true, false, false],
    ]);
    expect(client.uniques.added).toHaveLength(1);
    expect(client.checks.removed).toHaveLength(1);
    expect(client.pk).toBe(false);
  });

  it('el script de Oracle cambia solo lo necesario', () => {
    const { sql, warnings } = script('oracle');
    const run = running(sql);
    for (const line of [
      'ALTER TABLE CLIENTE RENAME COLUMN CORREO TO EMAIL;',
      'ALTER TABLE CLIENTE ADD (ACTIVO NUMBER(1) DEFAULT 1 NOT NULL);',
      'ALTER TABLE CLIENTE MODIFY (NOMBRE VARCHAR2(120) NOT NULL);',
      'ALTER TABLE CLIENTE MODIFY (SALDO DEFAULT 10);',
      'ALTER TABLE PAIS MODIFY (ID NUMBER(8));',
      'ALTER TABLE CLIENTE DROP CONSTRAINT CK_SALDO;',
      'ALTER TABLE CLIENTE ADD CONSTRAINT UK_CLIENTE UNIQUE (EMAIL);',
      "COMMENT ON COLUMN PAIS.NOMBRE IS 'Nombre oficial';",
      'CREATE TABLE CIUDAD (',
    ]) expect(run).toContain(line);
    // The key joins columns whose type changes: it is dropped before and created after.
    const order = ['DROP CONSTRAINT FK_CLIENTE_PAIS', 'PAIS MODIFY (ID', 'ADD CONSTRAINT FK_CLIENTE_PAIS'].map((t) => run.indexOf(t));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThanOrEqual(0);
    // What deletes data is there, but as a comment.
    expect(run).not.toMatch(/DROP (TABLE|COLUMN)/);
    expect(sql).toContain('-- ALTER TABLE CLIENTE DROP COLUMN TELEFONO;');
    expect(sql).toContain('-- DROP TABLE BITACORA CASCADE CONSTRAINTS;');
    expect(running(script('oracle', true).sql)).toContain('DROP TABLE BITACORA CASCADE CONSTRAINTS;');
    expect(warnings.some((w) => w.includes('CLIENTE.NOMBRE pasa a ser obligatoria'))).toBe(true);
  });

  it('cada base recibe sus propias instrucciones', () => {
    const pg = running(script('postgres').sql);
    expect(pg).toContain('ALTER TABLE cliente ALTER COLUMN nombre TYPE VARCHAR(120) USING nombre::VARCHAR(120);');
    expect(pg).toContain('ALTER TABLE cliente ALTER COLUMN nombre SET NOT NULL;');
    expect(pg).toContain('ALTER TABLE cliente ADD COLUMN activo SMALLINT DEFAULT 1 NOT NULL;');
    const my = running(script('mysql').sql);
    expect(my).toContain('ALTER TABLE CLIENTE MODIFY COLUMN NOMBRE VARCHAR(120) NOT NULL;');
    expect(my).toContain('ALTER TABLE CLIENTE DROP CHECK CK_SALDO;');
    expect(my).toContain("ALTER TABLE PAIS MODIFY COLUMN NOMBRE VARCHAR(50) NOT NULL COMMENT 'Nombre oficial';");
    const ms = running(script('sqlserver').sql);
    expect(ms).toContain("EXEC sp_rename N'CLIENTE.CORREO', N'EMAIL', N'COLUMN';");
    expect(ms).toContain('ALTER TABLE CLIENTE ALTER COLUMN NOMBRE VARCHAR(120) NOT NULL;');
    expect(ms).toContain('ALTER TABLE CLIENTE ADD DEFAULT 10 FOR SALDO;');
    // NUMBER(5) and NUMBER(8) are both INT there: the key stays.
    expect(ms).not.toContain('FK_CLIENTE_PAIS');
  });

  it('una tabla con otro nombre y la misma llave se renombra, sin tocar sus restricciones', () => {
    const v = structuredClone(before0);
    v.nodes.find((n) => n.data.name === 'CLIENTE')!.data.name = 'PERSONA';
    const run = running(generateAlter(compare(before0, v), { before: 'a', after: 'b' }, { includeDrops: true }).sql);
    expect(run).toBe('ALTER TABLE CLIENTE RENAME TO PERSONA;');
  });

  it('cambiar la llave primaria vuelve a crear las relaciones que la usan', () => {
    const v = structuredClone(before0);
    const country = v.nodes.find((n) => n.data.name === 'PAIS')!;
    country.data.pkName = 'PAIS_PK';
    const run = running(generateAlter(compare(before0, v), { before: 'a', after: 'b' }, { includeDrops: false }).sql).split('\n');
    expect(run).toEqual([
      'ALTER TABLE CLIENTE DROP CONSTRAINT FK_CLIENTE_PAIS;',
      'ALTER TABLE PAIS DROP CONSTRAINT PK_PAIS;',
      'ALTER TABLE PAIS ADD CONSTRAINT PAIS_PK PRIMARY KEY (ID);',
      'ALTER TABLE CLIENTE ADD CONSTRAINT FK_CLIENTE_PAIS',
      '    FOREIGN KEY (PAIS_ID) REFERENCES PAIS (ID);',
    ]);
  });

  it('avisa cuando el archivo no sirve', () => {
    expect(() => readVersion('hola', 'x', 'oracle')).toThrow('No se encontraron tablas');
    expect(() => readVersion('{"a":1}', 'x', 'oracle')).toThrow();
  });
});
