import { newDataTable } from './dataTable';
import {
  newId,
  newTable,
  type AppNode,
  type ClassNode,
  type DiagramKind,
  type Format,
  type LifelineNode,
  type LinkData,
  type ShapeKind,
  type ShapeNode,
} from './types';

export const KIND_INFO: Record<DiagramKind, { label: string; description: string }> = {
  er: { label: 'Entidad-relación', description: 'Tablas, columnas y llaves. Importa y genera SQL de Oracle.' },
  flow: { label: 'Diagrama de flujo', description: 'Procesos, decisiones, inicio y fin, datos y documentos.' },
  class: { label: 'UML: clases', description: 'Clases e interfaces con atributos y métodos, herencia y asociaciones.' },
  usecase: { label: 'UML: casos de uso', description: 'Actores, casos de uso, límite del sistema, include y extend.' },
  activity: { label: 'UML: actividad / estados', description: 'Inicio, fin, acciones, decisiones, fork/join y estados.' },
  sequence: { label: 'UML: secuencia', description: 'Participantes con línea de vida y mensajes ordenados en el tiempo.' },
  architecture: { label: 'Arquitectura', description: 'Servicios, bases de datos, colas y caché, agrupados por ambiente, red o servidor.' },
  tables: { label: 'Tablas para documentos', description: 'Tablas de datos sencillas para pegar en documentos. Importa de Excel o CSV y traduce.' },
};

export const KIND_ORDER: DiagramKind[] = ['er', 'flow', 'class', 'usecase', 'activity', 'sequence', 'architecture', 'tables'];

/** Palette entry: `key` is what gets dragged onto the canvas. */
export type PaletteItem = { key: string; label: string };

export const PALETTE: Record<DiagramKind, PaletteItem[]> = {
  er: [
    { key: 'table', label: 'Tabla' },
    { key: 'dataTable', label: 'Tabla de datos' },
    { key: 'note', label: 'Nota' },
  ],
  tables: [
    { key: 'dataTable', label: 'Tabla de datos' },
    { key: 'note', label: 'Nota' },
  ],
  flow: [
    { key: 'terminator', label: 'Inicio / fin' },
    { key: 'process', label: 'Proceso' },
    { key: 'decision', label: 'Decisión' },
    { key: 'data', label: 'Entrada / salida' },
    { key: 'document', label: 'Documento' },
    { key: 'subprocess', label: 'Subproceso' },
    { key: 'database', label: 'Base de datos' },
    { key: 'connector', label: 'Conector' },
    { key: 'note', label: 'Nota' },
  ],
  class: [
    { key: 'class', label: 'Clase' },
    { key: 'interface', label: 'Interfaz' },
    { key: 'enumeration', label: 'Enumeración' },
    { key: 'package', label: 'Paquete' },
    { key: 'note', label: 'Nota' },
  ],
  usecase: [
    { key: 'actor', label: 'Actor' },
    { key: 'usecase', label: 'Caso de uso' },
    { key: 'boundary', label: 'Sistema (límite)' },
    { key: 'note', label: 'Nota' },
  ],
  activity: [
    { key: 'initial', label: 'Inicio' },
    { key: 'final', label: 'Fin' },
    { key: 'action', label: 'Acción' },
    { key: 'decision', label: 'Decisión / unión' },
    { key: 'bar', label: 'Fork / join' },
    { key: 'state', label: 'Estado' },
    { key: 'boundary', label: 'Partición' },
    { key: 'note', label: 'Nota' },
  ],
  sequence: [
    { key: 'participant', label: 'Participante' },
    { key: 'seq-actor', label: 'Actor' },
    { key: 'note', label: 'Nota' },
  ],
  architecture: [
    { key: 'service', label: 'Servicio' },
    { key: 'webapp', label: 'Aplicación' },
    { key: 'database', label: 'Base de datos' },
    { key: 'queue', label: 'Cola / tema' },
    { key: 'cache', label: 'Caché' },
    { key: 'external', label: 'Sistema externo' },
    { key: 'user', label: 'Usuario' },
    { key: 'zone', label: 'Ambiente / red' },
    { key: 'server', label: 'Servidor' },
    { key: 'note', label: 'Nota' },
  ],
};

type ShapeDefaults = { width: number; height: number; fill: string; stroke: string; textColor: string; label: string; format?: Format };

export const SHAPE_DEFAULTS: Record<ShapeKind, ShapeDefaults> = {
  process: { width: 160, height: 70, fill: '#dbeafe', stroke: '#1e40af', textColor: '#1f2937', label: 'Proceso' },
  decision: { width: 150, height: 100, fill: '#fef3c7', stroke: '#b45309', textColor: '#1f2937', label: '¿Condición?' },
  terminator: { width: 150, height: 56, fill: '#dcfce7', stroke: '#15803d', textColor: '#1f2937', label: 'Inicio' },
  data: { width: 170, height: 70, fill: '#ede9fe', stroke: '#6d28d9', textColor: '#1f2937', label: 'Datos' },
  document: { width: 160, height: 80, fill: '#fce7f3', stroke: '#be185d', textColor: '#1f2937', label: 'Documento' },
  subprocess: { width: 170, height: 70, fill: '#dbeafe', stroke: '#1e40af', textColor: '#1f2937', label: 'Subproceso' },
  database: { width: 120, height: 90, fill: '#e0f2fe', stroke: '#0369a1', textColor: '#1f2937', label: 'Base de datos' },
  connector: { width: 50, height: 50, fill: '#f1f5f9', stroke: '#475569', textColor: '#1f2937', label: 'A' },
  note: { width: 170, height: 90, fill: '#fefce8', stroke: '#a16207', textColor: '#1f2937', label: 'Nota' },
  actor: { width: 70, height: 120, fill: '#ffffff', stroke: '#1f2937', textColor: '#1f2937', label: 'Actor' },
  usecase: { width: 170, height: 80, fill: '#e0f2fe', stroke: '#0369a1', textColor: '#1f2937', label: 'Caso de uso' },
  boundary: { width: 420, height: 340, fill: '#ffffff', stroke: '#475569', textColor: '#1f2937', label: 'Sistema' },
  package: { width: 220, height: 150, fill: '#f8fafc', stroke: '#475569', textColor: '#1f2937', label: 'paquete' },
  initial: { width: 32, height: 32, fill: '#1f2937', stroke: '#1f2937', textColor: '#1f2937', label: '' },
  final: { width: 36, height: 36, fill: '#1f2937', stroke: '#1f2937', textColor: '#1f2937', label: '' },
  action: { width: 160, height: 60, fill: '#ecfeff', stroke: '#0e7490', textColor: '#1f2937', label: 'Acción' },
  bar: { width: 160, height: 10, fill: '#1f2937', stroke: '#1f2937', textColor: '#1f2937', label: '' },
  state: { width: 170, height: 90, fill: '#ecfeff', stroke: '#0e7490', textColor: '#1f2937', label: 'Estado\nentry / acción' },
  service: { width: 170, height: 70, fill: '#dbeafe', stroke: '#1e40af', textColor: '#1f2937', label: 'Servicio' },
  webapp: { width: 170, height: 80, fill: '#ecfeff', stroke: '#0e7490', textColor: '#1f2937', label: 'Aplicación' },
  queue: { width: 170, height: 60, fill: '#ede9fe', stroke: '#6d28d9', textColor: '#1f2937', label: 'Cola' },
  cache: { width: 130, height: 80, fill: '#fee2e2', stroke: '#b91c1c', textColor: '#1f2937', label: 'Caché' },
  external: { width: 170, height: 70, fill: '#f1f5f9', stroke: '#475569', textColor: '#1f2937', label: 'Sistema externo' },
  zone: { width: 460, height: 320, fill: '#ffffff', stroke: '#475569', textColor: '#1f2937', label: 'Ambiente', format: { strokeStyle: 'dashed' } },
  server: { width: 300, height: 220, fill: '#ffffff', stroke: '#475569', textColor: '#1f2937', label: 'Servidor' },
};

/** Shapes with no label inside: their (optional) label is drawn under them. */
export const LABEL_OUTSIDE = new Set<ShapeKind>(['initial', 'final', 'bar']);

/** Frame-like shapes: drawn behind other elements and without connection points. */
export const CONTAINER_SHAPES = new Set<ShapeKind>(['boundary', 'zone', 'server']);

/** Depth of the server's box, drawn in perspective. */
export const SERVER_DEPTH = 12;

export function newShape(shape: ShapeKind, position: { x: number; y: number }, label?: string): ShapeNode {
  const d = SHAPE_DEFAULTS[shape];
  return {
    id: newId('s'),
    type: 'shape',
    position,
    width: d.width,
    height: d.height,
    data: { shape, label: label ?? d.label, fill: d.fill, stroke: d.stroke, textColor: d.textColor, fontFamily: '', ...(d.format ? { format: { ...d.format } } : {}) },
  };
}

export function newClass(
  position: { x: number; y: number },
  stereotype: ClassNode['data']['stereotype'] = '',
  name?: string,
): ClassNode {
  const samples = {
    '': { name: 'Clase', attributes: '- id: Long\n- nombre: String', methods: '+ getNombre(): String' },
    abstract: { name: 'ClaseAbstracta', attributes: '# id: Long', methods: '+ procesar(): void' },
    interface: { name: 'Interfaz', attributes: '', methods: '+ ejecutar(): void' },
    enumeration: { name: 'Enumeracion', attributes: 'VALOR_1\nVALOR_2', methods: '' },
  }[stereotype];
  return {
    id: newId('k'),
    type: 'umlClass',
    position,
    data: {
      ...samples,
      name: name ?? samples.name,
      stereotype,
      headerColor: stereotype === 'interface' ? '#0f766e' : stereotype === 'enumeration' ? '#7c3aed' : '#1e40af',
      headerTextColor: '#ffffff',
      fontFamily: '',
    },
  };
}

export const LIFELINE_WIDTH = 140;
export const LIFELINE_HEADER = 44;

/** Header height of a lifeline: a box for participants, a taller stick figure for actors. */
export function lifelineHeaderHeight(actor: boolean): number {
  return actor ? 84 : LIFELINE_HEADER;
}

export function newLifeline(position: { x: number; y: number }, actor: boolean, name?: string): LifelineNode {
  return {
    id: newId('l'),
    type: 'lifeline',
    position,
    width: LIFELINE_WIDTH,
    height: 360,
    data: {
      name: name ?? (actor ? 'Actor' : 'Participante'),
      actor,
      fill: '#e0f2fe',
      stroke: '#0369a1',
      textColor: '#1f2937',
      fontFamily: '',
    },
  };
}

/** Creates the element for a palette key, or null when the key does not belong to that kind. */
export function createElement(key: string, position: { x: number; y: number }, count: number): AppNode | null {
  switch (key) {
    case 'table':
      return newTable(position, `TABLA_${count + 1}`);
    case 'dataTable':
      return newDataTable(position);
    case 'class':
      return newClass(position, '');
    case 'interface':
      return newClass(position, 'interface');
    case 'enumeration':
      return newClass(position, 'enumeration');
    case 'participant':
      return newLifeline(position, false);
    case 'seq-actor':
      return newLifeline(position, true);
    case 'user':
      return newShape('actor', position, 'Usuario');
    default:
      return key in SHAPE_DEFAULTS ? newShape(key as ShapeKind, position) : null;
  }
}

/** Line styles offered for links, by diagram kind. The first one is used for new connections. */
export const LINK_PRESETS: Record<DiagramKind, { name: string; data: LinkData }[]> = {
  er: [{ name: 'Línea de nota', data: link({ dashed: true, path: 'straight' }) }],
  flow: [
    { name: 'Flecha', data: link({ endMarker: 'arrow' }) },
    { name: 'Línea', data: link({}) },
    { name: 'Flecha punteada', data: link({ endMarker: 'arrow', dashed: true }) },
  ],
  class: [
    { name: 'Asociación', data: link({}) },
    { name: 'Asociación dirigida', data: link({ endMarker: 'open-arrow' }) },
    { name: 'Herencia', data: link({ endMarker: 'triangle' }) },
    { name: 'Implementación', data: link({ endMarker: 'triangle', dashed: true }) },
    { name: 'Dependencia', data: link({ endMarker: 'open-arrow', dashed: true }) },
    { name: 'Agregación', data: link({ endMarker: 'diamond' }) },
    { name: 'Composición', data: link({ endMarker: 'diamond-filled' }) },
    { name: 'Línea de nota', data: link({ dashed: true, path: 'straight' }) },
  ],
  usecase: [
    { name: 'Asociación', data: link({ path: 'straight' }) },
    { name: 'Include', data: link({ path: 'straight', dashed: true, endMarker: 'open-arrow', label: '«include»' }) },
    { name: 'Extend', data: link({ path: 'straight', dashed: true, endMarker: 'open-arrow', label: '«extend»' }) },
    { name: 'Generalización', data: link({ path: 'straight', endMarker: 'triangle' }) },
    { name: 'Línea de nota', data: link({ dashed: true, path: 'straight' }) },
  ],
  activity: [
    { name: 'Flujo / transición', data: link({ endMarker: 'open-arrow' }) },
    { name: 'Línea de nota', data: link({ dashed: true, path: 'straight' }) },
  ],
  sequence: [{ name: 'Línea de nota', data: link({ dashed: true, path: 'straight' }) }],
  architecture: [
    { name: 'Llamada', data: link({ endMarker: 'arrow' }) },
    { name: 'Mensaje / evento', data: link({ endMarker: 'open-arrow', dashed: true }) },
    { name: 'Ida y vuelta', data: link({ startMarker: 'arrow', endMarker: 'arrow' }) },
    { name: 'Conexión', data: link({}) },
    { name: 'Línea de nota', data: link({ dashed: true, path: 'straight' }) },
  ],
  tables: [
    { name: 'Flecha', data: link({ endMarker: 'arrow' }) },
    { name: 'Línea', data: link({}) },
    { name: 'Línea de nota', data: link({ dashed: true, path: 'straight' }) },
  ],
};

function link(patch: Partial<LinkData>): LinkData {
  return { label: '', dashed: false, startMarker: 'none', endMarker: 'none', path: 'step', ...patch };
}

/** Hints shown in the properties panel when nothing is selected. */
export const KIND_HINTS: Record<DiagramKind, string[]> = {
  tables: [
    'Doble clic sobre una tabla para editar su contenido, pegar celdas o traducirla.',
    'Archivo → Importar tabla de datos… trae una tabla de Excel, Word, CSV o una herramienta de SQL.',
  ],
  er: [],
  flow: [
    'Arrastra figuras desde la izquierda. Para unirlas, arrastra desde uno de sus puntos hasta otra figura.',
    'Doble clic sobre una figura para escribir su texto.',
  ],
  class: [
    'Une las clases arrastrando desde sus puntos. Elige el tipo de relación en el panel.',
    'Herencia, implementación, agregación y composición: arrastra desde la hija o la parte hacia el padre o el todo.',
  ],
  usecase: [
    'Coloca el límite del sistema y pon los casos de uso dentro. Los actores van fuera.',
    'Doble clic sobre una figura para escribir su texto.',
  ],
  activity: [
    'Une los nodos arrastrando desde sus puntos. Doble clic para escribir el texto de una acción.',
    'Para una condición en una salida de decisión, escríbela como etiqueta de la flecha, p. ej. [sí].',
  ],
  architecture: [
    'Coloca primero los ambientes o servidores y pon dentro los servicios. Al mover un ambiente se mueve lo que contiene.',
    'Escribe el protocolo en la etiqueta de la línea (HTTPS, JDBC…) y la tecnología en la segunda línea del texto.',
  ],
  sequence: [
    'Agrega participantes y une sus líneas de vida arrastrando desde el punto bajo cada encabezado.',
    'Cada mensaje nuevo se coloca debajo del anterior. Cambia su orden en el panel con Subir / Bajar.',
  ],
};
