import { LINK_PRESETS, newClass, newLifeline, newShape } from './diagramKinds';
import { newDataTable } from './dataTable';
import { newGantt, newTask, thisMonday } from './gantt';
import { layoutMind, orientMind } from './mindmap';
import type { AppEdge, AppNode, ClassNode, DiagramKind, LinkData, MessageKind, ShapeKind, ShapeNode } from './types';

/** Example diagrams offered by "Nuevo → Empezar con un ejemplo" (ER uses sampleDiagram in io.ts). */
export function sampleElements(kind: Exclude<DiagramKind, 'er'>): { nodes: AppNode[]; edges: AppEdge[] } {
  switch (kind) {
    case 'flow':
      return flowSample();
    case 'class':
      return classSample();
    case 'usecase':
      return useCaseSample();
    case 'activity':
      return activitySample();
    case 'state':
      return stateSample();
    case 'c4':
      return c4Sample();
    case 'bpmn':
      return bpmnSample();
    case 'mindmap':
      return mindSample();
    case 'gantt':
      return ganttSample();
    case 'sequence':
      return sequenceSample();
    case 'architecture':
      return architectureSample();
    case 'tables':
      return tablesSample();
  }
}

let counter = 0;
const shape = (id: string, kind: ShapeKind, x: number, y: number, label?: string, size?: [number, number]): ShapeNode => {
  const node = newShape(kind, { x, y }, label);
  return { ...node, id, ...(size ? { width: size[0], height: size[1] } : {}) };
};

function preset(kind: DiagramKind, name: string, patch: Partial<LinkData> = {}): LinkData {
  const found = LINK_PRESETS[kind].find((p) => p.name === name) ?? LINK_PRESETS[kind][0];
  return { ...found.data, ...patch };
}

function link(source: string, sh: string, target: string, th: string, data: LinkData): AppEdge {
  return { id: `e${++counter}_${source}_${target}`, type: 'link', source, sourceHandle: sh, target, targetHandle: th, data };
}

function tablesSample() {
  const rules = newDataTable(
    { x: 0, y: 0 },
    {
      title: 'Reglas de límite',
      columns: ['ID', 'NOMBRE', 'TIPO', 'DESCRIPCIÓN', 'ACTIVO'],
      rows: [
        ['1', 'REGLA_GENERAL', 'ENVIO', 'Aplica a todos los clientes', '1'],
        ['2', 'REGLA_MEX', 'ENVIO', 'Clientes con destino México', '1'],
        ['3', 'REGLA_VIP', 'PAGO', 'Clientes de nivel oro', '0'],
      ],
      flagColumn: 4,
    },
  );
  return { nodes: [{ ...rules, id: 'd1' }], edges: [] };
}

function flowSample() {
  const nodes = [
    shape('f1', 'terminator', 205, 0, 'Inicio'),
    shape('f2', 'data', 195, 100, 'Recibir solicitud de envío'),
    shape('f3', 'decision', 205, 220, '¿Datos válidos?'),
    shape('f4', 'process', 200, 380, 'Calcular comisión'),
    shape('f5', 'document', 200, 500, 'Generar recibo'),
    shape('f6', 'terminator', 205, 640, 'Fin'),
    shape('f7', 'process', 460, 235, 'Mostrar error'),
  ];
  const arrow = (label = '') => preset('flow', 'Flecha', { label });
  const edges = [
    link('f1', 'b', 'f2', 't', arrow()),
    link('f2', 'b', 'f3', 't', arrow()),
    link('f3', 'b', 'f4', 't', arrow('Sí')),
    link('f3', 'r', 'f7', 'l', arrow('No')),
    link('f7', 't', 'f2', 'r', arrow()),
    link('f4', 'b', 'f5', 't', arrow()),
    link('f5', 'b', 'f6', 't', arrow()),
  ];
  return { nodes, edges };
}

function classSample() {
  const cls = (id: string, x: number, y: number, stereotype: ClassNode['data']['stereotype'], name: string, attributes: string, methods: string): ClassNode => {
    const node = newClass({ x, y }, stereotype, name);
    return { ...node, id, data: { ...node.data, attributes, methods } };
  };
  const nodes = [
    cls('k1', 0, 0, '', 'Cliente', '- id: Long\n- nombre: String\n- email: String', '+ getCuentas(): List<Cuenta>'),
    cls('k2', 420, 0, 'abstract', 'Cuenta', '# numero: String\n# saldo: BigDecimal', '+ depositar(monto: BigDecimal): void\n+ retirar(monto: BigDecimal): void'),
    cls('k3', 300, 280, '', 'CuentaAhorro', '- tasaInteres: BigDecimal', '+ calcularInteres(): BigDecimal'),
    cls('k4', 600, 280, '', 'CuentaCorriente', '- sobregiro: BigDecimal', ''),
    cls('k5', 0, 280, 'interface', 'Notificable', '', '+ notificar(mensaje: String): void'),
  ];
  const edges = [
    link('k1', 'r', 'k2', 'l', preset('class', 'Asociación', { label: 'posee', startLabel: '1', endLabel: '0..*' })),
    link('k3', 't', 'k2', 'b', preset('class', 'Herencia')),
    link('k4', 't', 'k2', 'b', preset('class', 'Herencia')),
    link('k1', 'b', 'k5', 't', preset('class', 'Implementación')),
  ];
  return { nodes, edges };
}

function useCaseSample() {
  const nodes = [
    // The system boundary goes first so it is drawn behind the use cases.
    shape('u0', 'boundary', 200, 0, 'Plataforma de envíos', [460, 320]),
    shape('u1', 'actor', 60, 120, 'Cliente'),
    shape('u2', 'usecase', 240, 50, 'Enviar dinero'),
    shape('u3', 'usecase', 240, 190, 'Consultar estado'),
    shape('u4', 'usecase', 460, 190, 'Validar identidad'),
    shape('u5', 'actor', 740, 170, 'Banco'),
  ];
  const edges = [
    link('u1', 'r', 'u2', 'l', preset('usecase', 'Asociación')),
    link('u1', 'r', 'u3', 'l', preset('usecase', 'Asociación')),
    link('u2', 'r', 'u4', 't', preset('usecase', 'Include')),
    link('u4', 'r', 'u5', 'l', preset('usecase', 'Asociación')),
  ];
  return { nodes, edges };
}

function activitySample() {
  const nodes = [
    shape('a1', 'initial', 264, 0),
    shape('a2', 'action', 200, 80, 'Recibir solicitud'),
    shape('a3', 'decision', 205, 190, '¿Aprobada?', [150, 90]),
    shape('a4', 'action', 200, 340, 'Procesar pago'),
    shape('a5', 'action', 440, 205, 'Notificar rechazo'),
    shape('a6', 'bar', 200, 450),
    shape('a7', 'action', 110, 510, 'Enviar recibo', [140, 60]),
    shape('a8', 'action', 310, 510, 'Actualizar saldo', [140, 60]),
    shape('a9', 'bar', 200, 620),
    shape('a10', 'final', 262, 690),
  ];
  const flow = (label = '') => preset('activity', 'Flujo / transición', { label });
  const edges = [
    link('a1', 'b', 'a2', 't', flow()),
    link('a2', 'b', 'a3', 't', flow()),
    link('a3', 'b', 'a4', 't', flow('[sí]')),
    link('a3', 'r', 'a5', 'l', flow('[no]')),
    link('a4', 'b', 'a6', 't', flow()),
    link('a6', 'b', 'a7', 't', flow()),
    link('a6', 'b', 'a8', 't', flow()),
    link('a7', 'b', 'a9', 't', flow()),
    link('a8', 'b', 'a9', 't', flow()),
    link('a9', 'b', 'a10', 't', flow()),
    link('a5', 'b', 'a10', 'r', flow()),
  ];
  return { nodes, edges };
}

function architectureSample() {
  const nodes = [
    // Frames go first, the outer one before the inner one, so they are drawn behind their contents.
    shape('r0', 'zone', 200, 0, 'Producción', [800, 480]),
    shape('r1', 'server', 480, 50, 'Clúster de servicios', [240, 390]),
    shape('r2', 'actor', 40, 160, 'Cliente'),
    shape('r3', 'webapp', 240, 180, 'Tienda web\n[React]'),
    shape('r4', 'service', 515, 100, 'Pedidos\n[Spring Boot]'),
    shape('r5', 'queue', 515, 225, 'pedidos-creados\n[Kafka]'),
    shape('r6', 'service', 515, 340, 'Notificaciones\n[Spring Boot]'),
    shape('r7', 'database', 820, 50, 'Pedidos\n[Oracle]', [130, 90]),
    shape('r8', 'cache', 820, 185, 'Catálogo\n[Redis]'),
    shape('r9', 'external', 1060, 340, 'Proveedor de correo'),
  ];
  const call = (label: string) => preset('architecture', 'Llamada', { label });
  const event = (label: string) => preset('architecture', 'Mensaje / evento', { label });
  const edges = [
    link('r2', 'r', 'r3', 'l', call('HTTPS')),
    link('r3', 'r', 'r4', 'l', call('REST')),
    link('r4', 'r', 'r7', 'l', call('JDBC')),
    link('r4', 'r', 'r8', 'l', call('')),
    link('r4', 'b', 'r5', 't', event('publica')),
    link('r5', 'b', 'r6', 't', event('consume')),
    link('r6', 'r', 'r9', 'l', call('HTTPS')),
  ];
  return { nodes, edges };
}

function stateSample() {
  const nodes = [
    shape('s0', 'composite', 180, 165, 'En proceso', [560, 170]),
    shape('s1', 'initial', 40, 34),
    shape('s2', 'action', 220, 20, 'Pendiente'),
    shape('s3', 'state', 205, 215, 'En revisión\nentry / avisar al revisor', [190, 80]),
    shape('s4', 'action', 520, 225, 'En envío'),
    shape('s5', 'action', 520, 415, 'Pagada'),
    shape('s6', 'action', 220, 415, 'Cancelada'),
    shape('s7', 'final', 582, 535),
    shape('s8', 'final', 282, 535),
  ];
  const go = (label = '') => preset('state', 'Transición', { label });
  const edges = [
    link('s1', 'r', 's2', 'l', go()),
    link('s2', 'b', 's3', 't', go('pago recibido')),
    link('s3', 'r', 's4', 'l', go('aprobada')),
    link('s4', 'b', 's5', 't', go('confirmación')),
    link('s3', 'b', 's6', 't', go('rechazada')),
    link('s5', 'b', 's7', 't', go()),
    link('s6', 'b', 's8', 't', go()),
  ];
  return { nodes, edges };
}

function c4Sample() {
  const nodes = [
    shape('c0', 'zone', 300, 0, 'Tienda en línea [sistema de software]', [600, 480]),
    shape('c1', 'c4person', 0, 60, 'Cliente\n[Persona]\nCompra productos'),
    shape('c2', 'c4container', 340, 80, 'Aplicación web\n[Contenedor: React]\nCatálogo, carrito y pagos'),
    shape('c3', 'c4container', 650, 80, 'API de pedidos\n[Contenedor: Spring Boot]\nReglas de negocio y pedidos'),
    shape('c4', 'c4store', 650, 310, 'Base de datos\n[Contenedor: Oracle]\nClientes, productos y pedidos'),
    shape('c5', 'c4external', 1060, 80, 'Pasarela de pago\n[Sistema externo]\nCobra con tarjeta'),
    shape('c6', 'c4external', 1060, -100, 'Servicio de correo\n[Sistema externo]\nEnvía avisos al cliente'),
  ];
  const uses = (label: string) => preset('c4', 'Usa', { label });
  const edges = [
    link('c1', 'r', 'c2', 'l', uses('Compra')),
    link('c2', 'r', 'c3', 'l', uses('JSON')),
    link('c3', 'b', 'c4', 't', uses('Lee y guarda')),
    link('c3', 'r', 'c5', 'l', uses('Cobra')),
    link('c3', 't', 'c6', 'l', preset('c4', 'Usa (asíncrono)', { label: 'Avisa' })),
  ];
  return { nodes, edges };
}

function bpmnSample() {
  const nodes = [
    shape('p1', 'lane', 0, 0, 'Cliente', [1180, 130]),
    shape('p2', 'lane', 0, 130, 'Tienda', [1180, 190]),
    shape('p3', 'lane', 0, 320, 'Almacén', [1180, 130]),
    shape('b1', 'startEvent', 70, 45, 'Necesita algo'),
    shape('b2', 'action', 180, 35, 'Hacer el pedido'),
    shape('b3', 'action', 180, 195, 'Cobrar el pedido'),
    shape('b4', 'gateway', 420, 200, '¿Pago aceptado?'),
    shape('b5', 'messageEvent', 620, 45, 'Aviso de rechazo'),
    shape('b6', 'endEvent', 760, 45, 'Sin compra'),
    shape('b7', 'action', 560, 355, 'Preparar el paquete'),
    shape('b8', 'timerEvent', 780, 365, 'Recolección'),
    shape('b9', 'action', 880, 355, 'Entregar al transporte'),
    shape('b10', 'action', 880, 195, 'Enviar la guía'),
    shape('b11', 'endEvent', 1100, 45, 'Pedido recibido'),
  ];
  const next = (label = '') => preset('bpmn', 'Secuencia', { label });
  const edges = [
    link('b1', 'r', 'b2', 'l', next()),
    link('b2', 'b', 'b3', 't', next()),
    link('b3', 'r', 'b4', 'l', next()),
    link('b4', 'r', 'b5', 'l', next('No')),
    link('b5', 'r', 'b6', 'l', next()),
    link('b4', 'b', 'b7', 'l', next('Sí')),
    link('b7', 'r', 'b8', 'l', next()),
    link('b8', 'r', 'b9', 'l', next()),
    link('b9', 't', 'b10', 'b', next()),
    link('b10', 'r', 'b11', 'l', next()),
  ];
  return { nodes, edges };
}

function mindSample() {
  const branches: [string, string, string, string[]][] = [
    ['Alcance', '#dbeafe', '#2563eb', ['Catálogo y búsqueda', 'Carrito y pago', 'Seguimiento del pedido']],
    ['Usuarios', '#dcfce7', '#16a34a', ['Clientes', 'Operadores de la tienda']],
    ['Reglas', '#ffedd5', '#ea580c', ['Límites por compra', 'Devoluciones en 30 días']],
    ['Riesgos', '#fce7f3', '#db2777', ['Fraude con tarjetas', 'Falta de inventario', 'Caída de la pasarela']],
    ['Entregas', '#ede9fe', '#7c3aed', ['Piloto', 'Versión completa']],
  ];
  const nodes: AppNode[] = [shape('m0', 'mindroot', 0, 0, 'Tienda en línea')];
  const edges: AppEdge[] = [];
  const add = (id: string, parent: string, label: string, fill: string, stroke: string, width: number) => {
    const node = shape(id, 'topic', 300, nodes.length, label);
    nodes.push({ ...node, data: { ...node.data, fill, stroke } });
    edges.push(link(parent, 'r', id, 'l', preset('mindmap', 'Rama', { color: stroke, width })));
  };
  branches.forEach(([label, fill, stroke, ideas], i) => {
    add(`m${i + 1}`, 'm0', label, fill, stroke, 3);
    ideas.forEach((idea, j) => add(`m${i + 1}_${j + 1}`, `m${i + 1}`, idea, fill, stroke, 2));
  });
  const placed = layoutMind(nodes, edges, { fontSize: 13, sides: 'both' });
  return { nodes: placed, edges: orientMind(placed, edges) };
}

function ganttSample() {
  // Around today, so its line is seen.
  const start = thisMonday() - 14;
  const task = (id: string, day: number, days: number, name: string, progress: number, after: string[] = []) => newTask(start + day, days, name, { id, progress, after });
  const phase = (id: string, day: number, name: string) => newTask(start + day, 1, name, { id, kind: 'phase' });
  const milestone = (id: string, day: number, name: string, after: string[]) => newTask(start + day, 1, name, { id, kind: 'milestone', after });
  const plan = newGantt(
    { x: 0, y: 0 },
    {
      title: 'Plan: tienda en línea',
      tasks: [
        phase('g1', 0, 'Análisis'),
        task('g2', 0, 5, 'Levantar requerimientos', 100),
        task('g3', 7, 5, 'Diseñar la solución', 100, ['g2']),
        milestone('g4', 11, 'Diseño aprobado', ['g3']),
        phase('g5', 14, 'Desarrollo'),
        task('g6', 14, 12, 'API de pedidos', 40, ['g4']),
        task('g7', 14, 19, 'Aplicación web', 25, ['g4']),
        task('g8', 28, 5, 'Integrar la pasarela de pago', 0, ['g6']),
        phase('g9', 35, 'Salida'),
        task('g10', 35, 10, 'Pruebas de aceptación', 0, ['g7', 'g8']),
        milestone('g11', 46, 'Publicación', ['g10']),
      ],
    },
  );
  return { nodes: [{ ...plan, id: 'g0' }], edges: [] };
}

function sequenceSample() {
  const line = (id: string, x: number, name: string, actor = false) => ({
    ...newLifeline({ x, y: 0 }, actor, name),
    id,
    height: 440,
  });
  const nodes = [
    line('q1', 0, 'Cliente', true),
    line('q2', 200, 'app: AppMovil'),
    line('q3', 400, 'api: EnviosAPI'),
    line('q4', 600, 'db: BaseDatos'),
  ];
  const msg = (source: string, target: string, y: number, label: string, kind: MessageKind = 'sync'): AppEdge => ({
    id: `m${++counter}`,
    type: 'message',
    source,
    sourceHandle: 'h',
    target,
    targetHandle: 'h',
    data: { label, kind, y },
  });
  const edges = [
    msg('q1', 'q2', 130, 'enviar(monto, destino)'),
    msg('q2', 'q3', 170, 'POST /envios'),
    msg('q3', 'q4', 210, 'insertar(envio)'),
    msg('q4', 'q3', 250, 'id', 'reply'),
    msg('q3', 'q3', 290, 'calcularComision()'),
    msg('q3', 'q2', 360, '201 Created', 'reply'),
    msg('q2', 'q1', 400, 'Confirmación', 'reply'),
  ];
  return { nodes, edges };
}
