import TableLookSection, { type LookTools } from './TableLookSection';
import { useState } from 'react';
import { ArrangeTab, ColorField, CommonStyle, Inspector, LineStyle, ShapeStyle, Swatches, TextFormat, type FormatTools } from './Inspector';
import NoteEditor from './NoteEditor';
import { DEFAULT_CELL_WIDTH } from './dataTable';
import { C4_SHAPES, CONTAINER_SHAPES, KIND_HINTS, LABEL_OUTSIDE, LINK_PRESETS, YES_NO } from './diagramKinds';
import { SCALE_LABELS } from './gantt';
import {
  MARKER_LABELS,
  MESSAGE_LABELS,
  STEREOTYPE_LABELS,
  type ClassData,
  type ClassNode,
  type ClassStereotype,
  type DataTableData,
  type DataTableNode,
  type DiagramKind,
  type GanttData,
  type GanttNode,
  type GanttScale,
  type LifelineData,
  type LifelineNode,
  type LinkData,
  type LinkEdge,
  type LinkPathKind,
  type MarkerKind,
  type MessageData,
  type MessageEdge,
  type MessageKind,
  type ShapeData,
  type ShapeNode,
} from './types';

type Props = {
  kind: DiagramKind;
  node?: ShapeNode | ClassNode | LifelineNode | DataTableNode | GanttNode;
  edge?: LinkEdge | MessageEdge;
  names: Record<string, string>;
  onNodeChange: (id: string, patch: Partial<ShapeData & ClassData & LifelineData & DataTableData & GanttData>) => void;
  onLinkChange: (id: string, patch: Partial<LinkData>) => void;
  onMessageChange: (id: string, patch: Partial<MessageData>) => void;
  onMessageMove: (id: string, delta: -1 | 1) => void;
  onMessageReverse: (id: string) => void;
  onSelfMessage: (lifelineId: string) => void;
  onEditTable: (node: DataTableNode) => void;
  onEditPlan: (node: GanttNode) => void;
  /** Adds a topic to a mind map, under the selected one or beside it. */
  onAddTopic: (how: 'child' | 'sibling') => void;
  onCopyTable: (data: DataTableData) => Promise<void>;
  onDelete: () => void;
  lookTools: LookTools;
  tools: FormatTools;
  /** Color of the diagram's lines. */
  edgeColor: string;
};

/** Properties of flowchart and UML elements (everything except ER tables and relations). */
export default function ElementPanel(props: Props) {
  const { node, edge, kind } = props;
  let content;
  if (node?.type === 'shape') content = <ShapeProperties {...props} node={node} />;
  else if (node?.type === 'umlClass') content = <ClassProperties {...props} node={node} />;
  else if (node?.type === 'lifeline') content = <LifelineProperties {...props} node={node} />;
  else if (node?.type === 'dataTable') content = <DataTableProperties key={node.id} {...props} node={node} />;
  else if (node?.type === 'gantt') content = <GanttProperties {...props} node={node} />;
  else if (edge?.type === 'link') content = <LinkProperties {...props} edge={edge} />;
  else if (edge?.type === 'message') content = <MessageProperties {...props} edge={edge} />;
  else
    content = (
      <section>
        <h3>Propiedades</h3>
        <p className="hint">Selecciona un elemento o una línea para editarlo.</p>
        {KIND_HINTS[kind].map((hint) => (
          <p key={hint} className="hint">
            {hint}
          </p>
        ))}
        <p className="hint">
          Atajos: <kbd>Supr</kbd> borra lo seleccionado, <kbd>Shift</kbd> + arrastrar selecciona varios, rueda del
          ratón para zoom.
        </p>
      </section>
    );
  return <aside className="panel properties">{content}</aside>;
}

const titleOf = (tools: FormatTools, one: string) => (tools.selected.length > 1 ? `${tools.selected.length} elementos seleccionados` : one);

function DataTableProperties({ node, onNodeChange, onEditTable, onCopyTable, lookTools, tools }: Props & { node: DataTableNode }) {
  const { data } = node;
  const set = (patch: Partial<DataTableData>) => onNodeChange(node.id, patch);
  const [copied, setCopied] = useState('');
  const several = tools.selected.length > 1;

  return (
    <Inspector
      title={titleOf(tools, 'Tabla de datos')}
      tab={tools.tab}
      onTab={tools.onTab}
      style={
        <>
          <Swatches header onPick={tools.onStyle} />
          <div className="row">
            <ColorField label="Encabezado" value={data.headerColor} onChange={(headerColor) => tools.onStyle({ headerColor })} />
            <ColorField label="Texto del encabezado" value={data.headerTextColor} onChange={(headerTextColor) => tools.onStyle({ headerTextColor })} />
          </div>
          <label className="check">
            <input type="checkbox" checked={data.zebra} onChange={(e) => set({ zebra: e.target.checked })} />
            Filas alternadas
          </label>
          {!several && <TableLookSection {...lookTools} data={data} onChange={set} />}
          <CommonStyle tools={tools} format={data.format} />
        </>
      }
      text={
        <>
          {!several && (
            <>
              <label>
                Título (opcional)
                <input type="text" value={data.title} onChange={(e) => set({ title: e.target.value })} />
              </label>
              <button className="primary" onClick={() => onEditTable(node)}>
                Editar o traducir…
              </button>
              <button
                onClick={() =>
                  onCopyTable(data).then(
                    () => setCopied('Copiada: pégala en Word, Outlook o Excel con Ctrl+V.'),
                    () => setCopied('El navegador no permitió copiar la tabla.'),
                  )
                }
              >
                Copiar para Word
              </button>
              {copied && <p className="hint">{copied}</p>}
              <label>
                Atenuar las filas inactivas según
                <select value={data.flagColumn ?? ''} onChange={(e) => set({ flagColumn: e.target.value === '' ? undefined : Number(e.target.value) })}>
                  <option value="">(no atenuar)</option>
                  {data.columns.map((name, i) => (
                    <option key={i} value={i}>
                      {name || `Columna ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
              <p className="hint">0, N, No o Inactivo atenúan la fila; 1, S, Sí o Activo se ven en verde.</p>
            </>
          )}
          <TextFormat tools={tools} data={data} />
        </>
      }
      arrange={
        <ArrangeTab node={node} tools={tools} deleteText="Eliminar tabla">
          <label>
            Ancho máximo de columna: {data.cellWidth ?? DEFAULT_CELL_WIDTH}px
            <input type="range" min={80} max={800} step={20} value={data.cellWidth ?? DEFAULT_CELL_WIDTH} onChange={(e) => set({ cellWidth: Number(e.target.value) })} />
          </label>
        </ArrangeTab>
      }
    />
  );
}

function GanttProperties({ node, onNodeChange, onEditPlan, tools }: Props & { node: GanttNode }) {
  const { data } = node;
  const set = (patch: Partial<GanttData>) => onNodeChange(node.id, patch);
  const several = tools.selected.length > 1;
  return (
    <Inspector
      title={titleOf(tools, 'Plan de trabajo')}
      tab={tools.tab}
      onTab={tools.onTab}
      style={
        <>
          <Swatches header onPick={(patch) => tools.onStyle({ ...patch, barColor: patch.headerColor === '#ffffff' ? '#475569' : patch.headerColor })} />
          <div className="row">
            <ColorField label="Encabezado" value={data.headerColor} onChange={(headerColor) => tools.onStyle({ headerColor })} />
            <ColorField label="Texto del encabezado" value={data.headerTextColor} onChange={(headerTextColor) => tools.onStyle({ headerTextColor })} />
          </div>
          <ColorField label="Barras" value={data.barColor} onChange={(barColor) => tools.onStyle({ barColor })} />
          {!several && (
            <>
              <label>
                Escala
                <select value={data.scale} onChange={(e) => set({ scale: e.target.value as GanttScale })}>
                  {(Object.entries(SCALE_LABELS) as [GanttScale, string][]).map(([scale, label]) => (
                    <option key={scale} value={scale}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="check">
                <input type="checkbox" checked={data.showToday !== false} onChange={(e) => set({ showToday: e.target.checked })} />
                Línea en la fecha de hoy
              </label>
              <label className="check">
                <input type="checkbox" checked={data.weekends !== false} onChange={(e) => set({ weekends: e.target.checked })} />
                Sombrear los fines de semana
              </label>
            </>
          )}
          <CommonStyle tools={tools} format={data.format} />
        </>
      }
      text={
        <>
          {!several && (
            <>
              <label>
                Título (opcional)
                <input type="text" value={data.title} onChange={(e) => set({ title: e.target.value })} />
              </label>
              <button className="primary" onClick={() => onEditPlan(node)}>
                Editar tareas y fechas…
              </button>
              <p className="hint">También puedes hacer doble clic sobre el plan, o arrastrar sus barras.</p>
            </>
          )}
          <TextFormat tools={tools} data={data} />
        </>
      }
      arrange={<ArrangeTab node={node} tools={tools} deleteText="Eliminar plan" />}
    />
  );
}

function ShapeProperties({ node, onNodeChange, onAddTopic, tools }: Props & { node: ShapeNode }) {
  const { data } = node;
  const { shape } = data;
  const set = (patch: Partial<ShapeData>) => onNodeChange(node.id, patch);
  const outside = LABEL_OUTSIDE.has(shape);
  const isNote = shape === 'note';
  const several = tools.selected.length > 1;
  // Where the text of each figure goes unless it is changed.
  const align = outside || shape === 'actor' || C4_SHAPES.has(shape) || CONTAINER_SHAPES.has(shape) || shape === 'state' ? undefined : { h: isNote ? ('left' as const) : ('center' as const), v: isNote || shape === 'package' ? ('top' as const) : ('middle' as const) };

  return (
    <Inspector
      title={titleOf(tools, isNote ? 'Nota' : 'Figura')}
      tab={tools.tab}
      onTab={tools.onTab}
      style={
        <>
          <Swatches
            // Text drawn on the canvas, outside its figure, keeps its color.
            onPick={({ textColor, ...colors }) => tools.onStyle(shape === 'bar' ? { fill: colors.stroke, stroke: colors.stroke } : align ? { ...colors, textColor } : colors)}
          />
          {shape === 'bar' ? (
            <ColorField label="Color" value={data.fill} onChange={(color) => tools.onStyle({ fill: color, stroke: color })} />
          ) : (
            <ShapeStyle tools={tools} data={data} fill={!CONTAINER_SHAPES.has(shape) || shape === 'lane'} />
          )}
          <CommonStyle tools={tools} format={data.format} />
        </>
      }
      text={
        <>
          {!several && (
            <>
              {isNote ? (
                <NoteEditor key={node.id} data={data} size={14} onChange={set} />
              ) : (
                <label>
                  {CONTAINER_SHAPES.has(shape) ? 'Título' : shape === 'state' ? 'Texto (1.ª línea = nombre del estado)' : C4_SHAPES.has(shape) ? 'Texto (nombre, [tipo] y descripción)' : outside ? 'Etiqueta' : 'Texto'}
                  <textarea rows={3} value={data.label} onChange={(e) => set({ label: e.target.value })} />
                </label>
              )}
              <p className="hint">También puedes hacer doble clic sobre la figura para escribir.</p>
              {(shape === 'topic' || shape === 'mindroot') && (
                <div className="button-grid">
                  <button title="Tab" onClick={() => onAddTopic('child')}>
                    + Subtema
                  </button>
                  <button title="Enter" disabled={shape === 'mindroot'} onClick={() => onAddTopic('sibling')}>
                    + Tema al lado
                  </button>
                </div>
              )}
            </>
          )}
          <TextFormat tools={tools} data={data} align={align} />
          <ColorField label="Color de la letra" value={data.textColor} onChange={(textColor) => tools.onStyle({ textColor })} />
        </>
      }
      arrange={<ArrangeTab node={node} tools={tools} deleteText={isNote ? 'Eliminar nota' : 'Eliminar figura'} />}
    />
  );
}

function ClassProperties({ node, onNodeChange, tools }: Props & { node: ClassNode }) {
  const { data } = node;
  const set = (patch: Partial<ClassData>) => onNodeChange(node.id, patch);
  const isEnum = data.stereotype === 'enumeration';
  const several = tools.selected.length > 1;

  return (
    <Inspector
      title={titleOf(tools, 'Clase')}
      tab={tools.tab}
      onTab={tools.onTab}
      style={
        <>
          <Swatches header onPick={tools.onStyle} />
          <div className="row">
            <ColorField label="Encabezado" value={data.headerColor} onChange={(headerColor) => tools.onStyle({ headerColor })} />
            <ColorField label="Texto del encabezado" value={data.headerTextColor} onChange={(headerTextColor) => tools.onStyle({ headerTextColor })} />
          </div>
          <CommonStyle tools={tools} format={data.format} />
        </>
      }
      text={
        <>
          {!several && (
            <>
              <label>
                Nombre
                <input value={data.name} onChange={(e) => set({ name: e.target.value })} />
              </label>
              <label>
                Tipo
                <select value={data.stereotype} onChange={(e) => set({ stereotype: e.target.value as ClassStereotype })}>
                  {(Object.entries(STEREOTYPE_LABELS) as [ClassStereotype, string][]).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {isEnum ? 'Valores (uno por línea)' : 'Atributos (uno por línea)'}
                <textarea
                  className="mono"
                  rows={5}
                  value={data.attributes}
                  placeholder={isEnum ? 'ACTIVO\nINACTIVO' : '- id: Long\n+ nombre: String'}
                  onChange={(e) => set({ attributes: e.target.value })}
                />
              </label>
              {!isEnum && (
                <label>
                  Métodos (uno por línea)
                  <textarea
                    className="mono"
                    rows={5}
                    value={data.methods}
                    placeholder={'+ guardar(): void\n$ crear(): Clase'}
                    onChange={(e) => set({ methods: e.target.value })}
                  />
                </label>
              )}
              <p className="hint">
                Visibilidad: <code>+</code> pública, <code>-</code> privada, <code>#</code> protegida, <code>~</code> de paquete.
                Empieza la línea con <code>$</code> para un miembro estático (se subraya).
              </p>
            </>
          )}
          <TextFormat tools={tools} data={data} />
        </>
      }
      arrange={<ArrangeTab node={node} tools={tools} deleteText="Eliminar clase" />}
    />
  );
}

function LifelineProperties({ node, onNodeChange, onSelfMessage, tools }: Props & { node: LifelineNode }) {
  const { data } = node;
  const set = (patch: Partial<LifelineData>) => onNodeChange(node.id, patch);
  const several = tools.selected.length > 1;
  return (
    <Inspector
      title={titleOf(tools, 'Participante')}
      tab={tools.tab}
      onTab={tools.onTab}
      style={
        <>
          <Swatches onPick={tools.onStyle} />
          <label className="check">
            <input type="checkbox" checked={data.actor} onChange={(e) => set({ actor: e.target.checked })} />
            Dibujar como actor (figura de persona)
          </label>
          <div className="row">
            {!data.actor && <ColorField label="Relleno" value={data.fill} onChange={(fill) => tools.onStyle({ fill })} />}
            <ColorField label="Borde" value={data.stroke} onChange={(stroke) => tools.onStyle({ stroke })} />
          </div>
          <CommonStyle tools={tools} format={data.format} />
        </>
      }
      text={
        <>
          {!several && (
            <label>
              Nombre
              <input value={data.name} placeholder="objeto: Clase" onChange={(e) => set({ name: e.target.value })} />
            </label>
          )}
          <TextFormat tools={tools} data={data} />
          <ColorField label="Color de la letra" value={data.textColor} onChange={(textColor) => tools.onStyle({ textColor })} />
        </>
      }
      arrange={
        <ArrangeTab node={node} tools={tools} deleteText="Eliminar participante">
          {!several && <button onClick={() => onSelfMessage(node.id)}>+ Mensaje a sí mismo</button>}
        </ArrangeTab>
      }
    />
  );
}

function MarkerSelect({ label, value, onChange }: { label: string; value: MarkerKind; onChange: (m: MarkerKind) => void }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as MarkerKind)}>
        {(Object.entries(MARKER_LABELS) as [MarkerKind, string][]).map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

function DeleteLine({ onDelete, text }: { onDelete: () => void; text: string }) {
  return (
    <>
      <hr />
      <button className="danger" onClick={onDelete}>
        {text}
      </button>
    </>
  );
}

function LinkProperties({ kind, edge, names, onLinkChange, onDelete, tools, edgeColor }: Props & { edge: LinkEdge }) {
  const data: LinkData = { label: '', dashed: false, startMarker: 'none', endMarker: 'none', path: 'step', ...edge.data };
  const set = (patch: Partial<LinkData>) => onLinkChange(edge.id, patch);
  const presets = LINK_PRESETS[kind];
  const current = presets.find(
    (p) =>
      p.data.dashed === data.dashed &&
      p.data.startMarker === data.startMarker &&
      p.data.endMarker === data.endMarker &&
      (p.data.label === '' || p.data.label === data.label),
  );
  const from = names[edge.source] ?? 'origen';
  const to = names[edge.target] ?? 'destino';
  const ends = (
    <p className="hint">
      {from} → {to}
    </p>
  );

  return (
    <Inspector
      title="Línea"
      tab={tools.tab}
      onTab={tools.onTab}
      style={
        <>
          {ends}
          {presets.length > 1 && (
            <label>
              Tipo
              <select
                value={current?.name ?? ''}
                onChange={(e) => {
                  const preset = presets.find((p) => p.name === e.target.value);
                  // Keep the user's own label unless the preset brings one («include», «extend»).
                  if (preset) set({ ...preset.data, label: preset.data.label || (current?.data.label ? '' : data.label) });
                }}
              >
                {!current && <option value="">(personalizado)</option>}
                {presets.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <LineStyle data={data} color={edgeColor} width={2} onChange={set} />
          <label className="check">
            <input type="checkbox" checked={data.dashed} onChange={(e) => set({ dashed: e.target.checked })} />
            Línea punteada
          </label>
          <label>
            Trazo
            <select value={data.path} onChange={(e) => set({ path: e.target.value as LinkPathKind })}>
              <option value="step">En ángulo recto</option>
              <option value="straight">Recta</option>
              <option value="curve">Curva</option>
            </select>
          </label>
          <MarkerSelect label={`Extremo en ${from}`} value={data.startMarker} onChange={(startMarker) => set({ startMarker })} />
          <MarkerSelect label={`Extremo en ${to}`} value={data.endMarker} onChange={(endMarker) => set({ endMarker })} />
        </>
      }
      text={
        <>
          {ends}
          <label>
            Etiqueta
            <input value={data.label} placeholder="(opcional)" onChange={(e) => set({ label: e.target.value })} />
          </label>
          {YES_NO[kind] && (
            <div className="row quick-labels">
              <span className="hint">Rápido:</span>
              {YES_NO[kind].map((text) => (
                <button key={text} className={data.label === text ? 'active' : ''} onClick={() => set({ label: text })}>
                  {text}
                </button>
              ))}
              <button onClick={() => set({ label: '' })}>Sin texto</button>
            </div>
          )}
          <p className="hint">También puedes hacer doble clic sobre la línea para escribir su etiqueta.</p>
          {(kind === 'class' || kind === 'usecase') && (
            <div className="row">
              <label>
                Texto en {from}
                <input value={data.startLabel ?? ''} placeholder="p. ej. 1" onChange={(e) => set({ startLabel: e.target.value })} />
              </label>
              <label>
                Texto en {to}
                <input value={data.endLabel ?? ''} placeholder="p. ej. 0..*" onChange={(e) => set({ endLabel: e.target.value })} />
              </label>
            </div>
          )}
        </>
      }
      arrange={
        <>
          {ends}
          <button
            onClick={() =>
              set({
                startMarker: data.endMarker,
                endMarker: data.startMarker,
                startLabel: data.endLabel,
                endLabel: data.startLabel,
              })
            }
          >
            ⇄ Invertir extremos
          </button>
          <p className="hint">La línea se acomoda sola al mover sus figuras.</p>
          <DeleteLine onDelete={onDelete} text="Eliminar línea" />
        </>
      }
    />
  );
}

function MessageProperties({
  edge,
  names,
  onMessageChange,
  onMessageMove,
  onMessageReverse,
  onDelete,
  tools,
  edgeColor,
}: Props & { edge: MessageEdge }) {
  const data = edge.data ?? { label: '', kind: 'sync', y: 0 };
  const set = (patch: Partial<MessageData>) => onMessageChange(edge.id, patch);
  const ends = (
    <p className="hint">
      {names[edge.source] ?? '?'} → {names[edge.target] ?? '?'}
    </p>
  );
  return (
    <Inspector
      title="Mensaje"
      tab={tools.tab}
      onTab={tools.onTab}
      style={
        <>
          {ends}
          <label>
            Tipo
            <select value={data.kind} onChange={(e) => set({ kind: e.target.value as MessageKind })}>
              {(Object.entries(MESSAGE_LABELS) as [MessageKind, string][]).map(([v, text]) => (
                <option key={v} value={v}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <LineStyle data={data} color={edgeColor} width={2} onChange={set} />
        </>
      }
      text={
        <>
          {ends}
          <label>
            Texto
            <input value={data.label} placeholder="p. ej. validar(datos)" onChange={(e) => set({ label: e.target.value })} />
          </label>
        </>
      }
      arrange={
        <>
          {ends}
          <div className="row">
            <button onClick={() => onMessageMove(edge.id, -1)}>↑ Subir</button>
            <button onClick={() => onMessageMove(edge.id, 1)}>↓ Bajar</button>
            {edge.source !== edge.target && <button onClick={() => onMessageReverse(edge.id)}>⇄ Invertir</button>}
          </div>
          <label>
            Altura (px)
            <input type="number" step={10} value={Math.round(data.y)} onChange={(e) => set({ y: Number(e.target.value) })} />
          </label>
          <DeleteLine onDelete={onDelete} text="Eliminar mensaje" />
        </>
      }
    />
  );
}
