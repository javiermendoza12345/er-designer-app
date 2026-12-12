import { LINK_PRESETS, newClass, newLifeline, newShape } from './diagramKinds';
import { newDataTable } from './dataTable';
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
