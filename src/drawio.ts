import { dataTableLayout, flagOf } from './dataTable';
import { columnIdFromHandle } from './ddl';
import { C4_SHAPES, CONTAINER_SHAPES, LANE_HEAD, SERVER_DEPTH, lifelineHeaderHeight } from './diagramKinds';
import { ganttLayout } from './gantt';
import { tableSize } from './layout';
import { isFormatted, labelHtml, noteBlocks } from './noteText';
import { tablePaint, type TablePaint } from './tableLook';
import { themeOf } from './themes';
import { isRelation, type AppEdge, type AppNode, type Cardinality, type DiagramFile, type Format, type LinkData, type MarkerKind, type ShapeData, type ShapeKind } from './types';

const ROW = 26;
const HEADER = 34;

export const escapeXml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Text for a label with html=1: escaped as HTML first and then as an XML attribute. */
const htmlLabel = (text: string) => escapeXml(escapeXml(text).replace(/\r?\n/g, '<br>'));

/** Style of a shape beyond its colors. */
function shapeExtras(f: Format | undefined): string {
  if (!f) return '';
  return [
    f.gradient && !f.noFill && `gradientColor=${f.gradient};gradientDirection=south;`,
    f.strokeWidth && `strokeWidth=${f.strokeWidth};`,
    f.strokeStyle === 'dashed' && 'dashed=1;',
    f.strokeStyle === 'dotted' && 'dashed=1;dashPattern=1 3;',
    f.align && `align=${f.align};`,
    f.valign && `verticalAlign=${f.valign};`,
    f.padding && `spacing=${f.padding};`,
    f.rotation && `rotation=${f.rotation};`,
    f.flipH && 'flipH=1;',
    f.flipV && 'flipV=1;',
  ]
    .filter(Boolean)
    .join('');
}

/** Text of a note with its format. */
function noteLabel(data: ShapeData, fontSize: number): string {
  const blocks = noteBlocks(data);
  return isFormatted(blocks) ? escapeXml(labelHtml(blocks, fontSize)) : htmlLabel(data.label);
}

const ER_ARROWS: Record<Cardinality, string> = { one: 'ERmandOne', 'zero-one': 'ERzeroToOne', many: 'ERoneToMany', 'zero-many': 'ERzeroToMany' };

const EVENT = 'shape=mxgraph.bpmn.event;perimeter=ellipsePerimeter;outlineConnect=0;verticalLabelPosition=bottom;verticalAlign=top;labelWidth=150;';
const GATEWAY = 'shape=mxgraph.bpmn.shape;perimeter=rhombusPerimeter;outlineConnect=0;verticalLabelPosition=top;verticalAlign=bottom;background=gateway;outline=none;';

/** Name in bold, [type] in small letters and the description, as on the canvas. */
function c4Label(text: string): string {
  const [name, ...rest] = text.split(/\r?\n/);
  const lines = rest.map((line, i) => {
    const type = i === 0 && /^\s*\[.*\]\s*$/.test(line);
    return `<div style="font-size:${type ? '0.8em' : '0.9em'}">${escapeXml(line) || '&nbsp;'}</div>`;
  });
  return escapeXml(`<b>${escapeXml(name)}</b>${lines.join('')}`);
}

const SHAPE_STYLES: Record<ShapeKind, string> = {
  process: 'rounded=0;',
  decision: 'rhombus;',
  terminator: 'rounded=1;arcSize=50;',
  data: 'shape=parallelogram;perimeter=parallelogramPerimeter;fixedSize=1;',
  document: 'shape=document;boundedLbl=1;',
  subprocess: 'shape=process;backgroundOutline=1;',
  database: 'shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=12;',
  connector: 'ellipse;',
  note: 'shape=note;size=16;align=left;verticalAlign=top;spacingLeft=4;',
  actor: 'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;',
  usecase: 'ellipse;',
  boundary: 'swimlane;startSize=30;swimlaneFillColor=none;',
  package: 'shape=folder;tabWidth=90;tabHeight=20;tabPosition=left;verticalAlign=top;fontStyle=1;',
  initial: 'ellipse;verticalLabelPosition=bottom;verticalAlign=top;',
  final: 'ellipse;shape=endState;verticalLabelPosition=bottom;verticalAlign=top;',
  action: 'rounded=1;arcSize=30;',
  bar: 'rounded=0;verticalLabelPosition=bottom;verticalAlign=top;',
  state: 'rounded=1;verticalAlign=top;',
  service: 'shape=module;align=center;jettyWidth=16;jettyHeight=10;spacingLeft=14;',
  webapp: 'shape=internalStorage;backgroundOutline=1;dx=0;dy=16;spacingTop=14;',
  queue: 'shape=cylinder3;direction=south;boundedLbl=1;backgroundOutline=1;size=12;',
  cache: 'shape=datastore;spacingTop=14;',
  external: 'shape=ext;double=1;margin=4;',
  zone: 'rounded=1;absoluteArcSize=1;arcSize=16;align=left;verticalAlign=top;spacingLeft=8;spacingTop=4;container=0;',
  server: `shape=cube;size=${SERVER_DEPTH};align=left;verticalAlign=top;spacingLeft=${SERVER_DEPTH + 6};spacingTop=${SERVER_DEPTH + 2};container=0;`,
  lane: `swimlane;horizontal=0;startSize=${LANE_HEAD};collapsible=0;container=0;`,
  composite: 'swimlane;startSize=30;rounded=1;absoluteArcSize=1;arcSize=24;collapsible=0;container=0;',
  startEvent: `${EVENT}outline=standard;symbol=general;`,
  messageEvent: `${EVENT}outline=throwing;symbol=message;`,
  timerEvent: `${EVENT}outline=throwing;symbol=timer;`,
  endEvent: `${EVENT}outline=end;symbol=general;`,
  gateway: `${GATEWAY}symbol=exclusiveGw;`,
  parallel: `${GATEWAY}symbol=parallelGw;`,
  c4person: 'shape=mxgraph.c4.person2;spacingTop=34;',
  c4system: 'rounded=1;absoluteArcSize=1;arcSize=10;',
  c4external: 'rounded=1;absoluteArcSize=1;arcSize=10;',
  c4container: 'rounded=1;absoluteArcSize=1;arcSize=10;',
  c4store: 'shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=12;',
  c4component: 'rounded=1;absoluteArcSize=1;arcSize=10;',
  mindroot: 'rounded=1;arcSize=50;fontStyle=1;',
  topic: 'rounded=1;absoluteArcSize=1;arcSize=24;',
};

const MARKERS: Record<MarkerKind, [arrow: string, fill: number, size: number]> = {
  none: ['none', 0, 6],
  arrow: ['block', 1, 8],
  'open-arrow': ['open', 0, 10],
  triangle: ['block', 0, 14],
  diamond: ['diamondThin', 0, 16],
  'diamond-filled': ['diamondThin', 1, 16],
};

function marker(end: 'start' | 'end', kind: MarkerKind): string {
  const [arrow, fill, size] = MARKERS[kind] ?? MARKERS.none;
  return `${end}Arrow=${arrow};${end}Fill=${fill};${end}Size=${size};`;
}

const SIDES: Record<string, [number, number]> = { t: [0.5, 0], r: [1, 0.5], b: [0.5, 1], l: [0, 0.5] };

/** Fixed connection points for a handle: column handles end in -l / -r, the others are t, r, b, l. */
function port(prefix: 'exit' | 'entry', handle: string | null | undefined): string {
  const at = SIDES[handle?.match(/(?:^|-)([trbl])$/)?.[1] ?? ''];
  return at ? `${prefix}X=${at[0]};${prefix}Y=${at[1]};${prefix}Dx=0;${prefix}Dy=0;` : '';
}

/** The queue is a cylinder turned with direction=south, and draw.io turns its connection points too. */
const TURNED: Record<string, string> = { t: 'l', r: 't', b: 'r', l: 'b' };
const sideOf = (n: AppNode, handle: string | null | undefined) => (n.type === 'shape' && n.data.shape === 'queue' && handle ? (TURNED[handle] ?? handle) : handle);

/** Converts a diagram to a .drawio (XML) file that diagrams.net / draw.io can open and edit. */
export function toDrawio(file: DiagramFile): string {
  const { style } = file;
  const theme = themeOf(style);
  const cells: string[] = [];
  // Own ids: "0" and "1" are reserved in draw.io files.
  const ids = new Map<string, string>();
  const idOf = (key: string) => {
    if (!ids.has(key)) ids.set(key, `n${ids.size + 2}`);
    return ids.get(key)!;
  };
  const font = (family: string, size?: number) => `fontFamily=${(family || style.fontFamily).replace(/[;=]/g, '')};fontSize=${size || style.fontSize};`;
  const look = `${style.sketch ? 'sketch=1;fillStyle=solid;' : ''}${style.shadow ? 'shadow=1;' : ''}`;
  const geometry = (x: number, y: number, w: number, h: number, inner = '') =>
    `<mxGeometry x="${Math.round(x)}" y="${Math.round(y)}" width="${Math.round(w)}" height="${Math.round(h)}" as="geometry">${inner}</mxGeometry>`;
  const vertex = (id: string, value: string, css: string, geo: string, parent = '1', extra = '') =>
    cells.push(`<mxCell id="${id}" value="${value}" style="${escapeXml(css)}" vertex="1" parent="${parent}"${extra}>${geo}</mxCell>`);
  const row = (id: string, value: string, css: string, y: number, w: number, h: number, parent: string) =>
    vertex(
      id,
      value,
      'text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;spacingLeft=6;spacingRight=6;overflow=hidden;rotatable=0;' +
        `whiteSpace=wrap;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;${css}`,
      geometry(0, y, w, h),
      parent,
    );

  /** draw.io has no double line, so it comes out as a thick one. */
  const stroke = (color: string, width: number, kind: TablePaint['borderLine']) =>
    `strokeColor=${color};strokeWidth=${width};${kind === 'dashed' ? 'dashed=1;' : kind === 'dotted' ? 'dashed=1;dashPattern=1 3;' : ''}`;
  const corners = (p: TablePaint) => (p.radius === undefined ? `rounded=${style.rounded ? 1 : 0};arcSize=8;` : `rounded=${p.radius ? 1 : 0};absoluteArcSize=1;arcSize=${p.radius * 2};`);

  /** 1 bold, 2 italic, 4 underline. */
  const letters = (f: Format | undefined, bold = false) => {
    const sum = (bold || f?.bold ? 1 : 0) + (f?.italic ? 2 : 0) + (f?.underline ? 4 : 0);
    return sum ? `fontStyle=${sum};` : '';
  };
  const drawNode = (n: AppNode) => {
    const id = idOf(n.id);
    const { format } = n.data;
    const common =
      `${format?.shadow && !style.shadow ? 'shadow=1;' : ''}${format?.opacity ? `opacity=${format.opacity};textOpacity=${format.opacity};` : ''}` +
      (format?.locked ? 'movable=0;resizable=0;rotatable=0;deletable=0;' : '');
    const { x, y } = n.position;
    const size = tableSize(n, style.fontSize);
    switch (n.type) {
      case 'table': {
        const { data } = n;
        const paint = tablePaint(theme, data, true);
        const width = data.collapsed ? tableSize({ ...n, measured: undefined }, style.fontSize, true).width : size.width;
        const full = HEADER + data.columns.length * ROW;
        const geo = data.collapsed
          ? geometry(
              x,
              y,
              size.width,
              HEADER,
              `<mxRectangle x="${Math.round(x)}" y="${Math.round(y)}" width="${Math.round(width)}" height="${full}" as="alternateBounds"/>`,
            )
          : geometry(x, y, width, full);
        vertex(
          id,
          htmlLabel(data.name),
          `swimlane;html=1;${letters(format, true)}${common}childLayout=stackLayout;horizontal=1;startSize=${HEADER};horizontalStack=0;resizeParent=1;resizeParentMax=0;` +
            `resizeLast=0;collapsible=1;marginBottom=0;${corners(paint)}${look}fillColor=${data.headerColor};` +
            `fontColor=${data.headerTextColor};${stroke(paint.outer ? paint.border : 'none', paint.borderWidth, paint.borderLine)}swimlaneFillColor=${paint.body};${data.external ? 'dashed=1;' : ''}${font(data.fontFamily, data.fontSize)}`,
          geo,
          '1',
          data.collapsed ? ' collapsed="1"' : '',
        );
        data.columns.forEach((c, i) => {
          const unique = !c.pk && (data.uniques ?? []).some((u) => u.columnIds.includes(c.id));
          const keys = [c.pk && 'PK', c.fk && 'FK', unique && 'UK'].filter(Boolean).join(',');
          const text = `${keys ? `${keys}  ` : ''}${c.name} : ${c.type}${c.nullable || c.pk ? '' : ' NN'}`;
          const color = c.status === 'new' ? '#16a34a' : c.status === 'remove' ? '#dc2626' : paint.text;
          const css = `fontColor=${color};${common}${letters(format, c.pk)}${font(data.fontFamily, data.fontSize)}`;
          row(idOf(`${n.id}/${c.id}`), htmlLabel(text), css, HEADER + i * ROW, width, ROW, id);
        });
        break;
      }
      case 'dataTable': {
        const { data } = n;
        const paint = tablePaint(theme, data);
        const plan = dataTableLayout(data, data.fontSize ?? style.fontSize, paint.padding);
        // Keep the size it has on the canvas, sharing the difference among the columns.
        const widths = plan.widths.map((w) => Math.round((w * size.width) / plan.width));
        const width = widths.reduce((a, b) => a + b, 0);
        if (data.title) {
          const css = `text;html=1;align=left;verticalAlign=middle;strokeColor=none;fillColor=none;fontStyle=1;fontColor=${theme.onCanvas};${font(data.fontFamily, data.fontSize)}`;
          vertex(idOf(`${n.id}/title`), htmlLabel(data.title), css, geometry(x, y, width, plan.title));
        }
        vertex(
          id,
          '',
          `shape=table;${common}startSize=0;container=1;collapsible=0;childLayout=tableLayout;fixedRows=1;rowLines=0;columnLines=0;${corners(paint)}${look}fillColor=${paint.body};${stroke(paint.outer ? paint.border : 'none', paint.borderWidth, paint.borderLine)}${font(data.fontFamily, data.fontSize)}`,
          geometry(x, y + plan.title, width, plan.height - plan.title),
        );
        let top = 0;
        [data.columns, ...data.rows].forEach((cellsOfRow, r) => {
          const rowId = idOf(`${n.id}/r${r}`);
          const height = plan.heights[r];
          const fill = r === 0 ? data.headerColor : data.zebra && r % 2 ? paint.alt : paint.body;
          vertex(
            rowId,
            '',
            `shape=tableRow;horizontal=0;startSize=0;swimlaneHead=0;swimlaneBody=0;top=0;left=0;bottom=0;right=0;collapsible=0;dropTarget=0;fillColor=${fill};strokeColor=none;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;`,
            geometry(0, top, width, height),
            id,
          );
          const flag = r === 0 || data.flagColumn === undefined ? '' : flagOf(cellsOfRow[data.flagColumn]);
          const lineAbove = r === 1 ? paint.headerLine : r > 1 && (paint.lines === 'rows' || paint.lines === 'all');
          const between = paint.lines === 'columns' || paint.lines === 'all';
          let left = 0;
          cellsOfRow.forEach((text, c) => {
            const look = r === 0
              ? `fontStyle=1;align=${paint.headerAlign};fontColor=${data.headerTextColor};`
              : flag === 'off' ? `fontStyle=2;fontColor=${paint.dim};`
              : flag === 'on' && c === data.flagColumn ? `fontStyle=1;fontColor=${paint.on};`
              : `fontColor=${paint.text};`;
            vertex(
              idOf(`${n.id}/r${r}c${c}`),
              htmlLabel(text),
              `shape=partialRectangle;html=1;whiteSpace=wrap;connectable=0;fillColor=none;top=${lineAbove ? 1 : 0};left=${between && c ? 1 : 0};bottom=0;right=0;${stroke(paint.line, paint.lineWidth, paint.borderLine)}align=left;spacingLeft=8;spacingRight=8;overflow=hidden;${look}${font(data.fontFamily, data.fontSize)}`,
              geometry(left, 0, widths[c], height, `<mxRectangle width="${widths[c]}" height="${height}" as="alternateBounds"/>`),
              rowId,
            );
            left += widths[c];
          });
          top += height;
        });
        break;
      }
      case 'gantt': {
        const { data } = n;
        const size = data.fontSize ?? style.fontSize;
        const plan = ganttLayout(data, size, null);
        const letter = font(data.fontFamily, data.fontSize);
        // Everything in one group, so the plan moves as a single element.
        vertex(id, '', `group;${common}`, geometry(x, y, plan.width, plan.height));
        let count = 0;
        const part = (value: string, css: string, box: [number, number, number, number], own = `${n.id}/${++count}`) =>
          vertex(idOf(own), htmlLabel(value), `html=1;whiteSpace=nowrap;connectable=0;${css}${letter}`, geometry(...box), id);
        const body = plan.title + plan.header;
        const line = theme.line ?? theme.border;
        const bar = plan.row * 0.6;
        const text = `text;strokeColor=none;fillColor=none;verticalAlign=middle;`;
        if (data.title) part(data.title, `${text}align=left;fontStyle=1;fontColor=${theme.onCanvas};`, [0, 0, plan.width, plan.title]);
        part('', `fillColor=${theme.body};strokeColor=${theme.border};`, [0, plan.title, plan.width, plan.height - plan.title]);
        for (const w of plan.weekends) part('', `fillColor=${theme.bodyText};strokeColor=none;opacity=7;`, [w.x, body, w.width, plan.height - body]);
        part('', `fillColor=${data.headerColor};strokeColor=none;`, [0, plan.title, plan.width, plan.header]);
        part('Tarea', `${text}align=left;spacingLeft=8;fontStyle=1;fontColor=${data.headerTextColor};`, [0, plan.title, plan.names, plan.header]);
        for (const m of plan.months) part(m.label, `${text}align=center;fontStyle=1;fontColor=${data.headerTextColor};`, [m.x, plan.title, m.width, plan.header / 2]);
        for (const t of plan.ticks) {
          part(t.label, `${text}align=center;fontColor=${data.headerTextColor};`, [t.x, plan.title + plan.header / 2, t.width, plan.header / 2]);
          part('', `shape=line;direction=south;strokeColor=${line};opacity=45;`, [t.x - 1, body, 2, plan.height - body]);
        }
        for (const r of plan.rows) {
          const phase = r.task.kind === 'phase';
          const top = r.y + (plan.row - bar) / 2;
          part('', `shape=line;strokeColor=${line};opacity=70;`, [0, r.y + plan.row - 1, plan.width, 2]);
          part(r.name, `${text}align=left;fontStyle=${phase ? 1 : r.task.kind === 'milestone' ? 2 : 0};fontColor=${theme.bodyText};`, [8 + (phase ? 0 : plan.indent), r.y, plan.names - 8, plan.row]);
          const own = `${n.id}/bar/${r.task.id}`;
          if (r.task.kind === 'milestone') part('', `rhombus;fillColor=${data.barColor};strokeColor=${data.barColor};`, [r.x - bar / 2, top, bar, bar], own);
          else if (phase) part('', `fillColor=${theme.bodyText};strokeColor=none;`, [r.x, top + 1, r.width, bar * 0.45], own);
          else {
            part('', `rounded=1;arcSize=20;fillColor=${data.barColor};fillOpacity=30;strokeColor=${data.barColor};`, [r.x, top, r.width, bar], own);
            if (r.progress) part('', `rounded=1;arcSize=20;fillColor=${data.barColor};strokeColor=none;`, [r.x, top, (r.width * r.progress) / 100, bar]);
          }
          if (r.progress && r.task.kind !== 'milestone') part(`${r.progress} %`, `${text}align=left;fontColor=${theme.bodyText};`, [r.textX - 2, r.y, 44, plan.row]);
        }
        for (const a of plan.arrows) {
          const point = ([px, py]: [number, number], as = '') => `<mxPoint x="${Math.round(px)}" y="${Math.round(py)}"${as && ` as="${as}"`}/>`;
          cells.push(
            `<mxCell id="${idOf(`${n.id}/arrow/${a.id}`)}" value="" style="rounded=0;endArrow=block;endFill=1;endSize=4;opacity=75;strokeColor=${theme.bodyText};" edge="1" parent="${id}">` +
              `<mxGeometry relative="1" as="geometry">${point(a.points[0], 'sourcePoint')}${point(a.points[a.points.length - 1], 'targetPoint')}` +
              `<Array as="points">${a.points.slice(1, -1).map((p) => point(p)).join('')}</Array></mxGeometry></mxCell>`,
          );
        }
        break;
      }
      case 'umlClass': {
        const { data } = n;
        const heightOf = (text: string) => Math.max(1, text.split('\n').filter((l) => l.trim()).length) * 18 + 8;
        const head = data.stereotype ? 44 : 30;
        const sections = data.stereotype === 'enumeration' ? [data.attributes] : [data.attributes, data.methods];
        vertex(
          id,
          htmlLabel(`${data.stereotype ? `«${data.stereotype}»\n` : ''}${data.name}`),
          `swimlane;html=1;${letters(format, true)}${common}childLayout=stackLayout;horizontal=1;startSize=${head};horizontalStack=0;resizeParent=1;resizeLast=0;` +
            `collapsible=1;marginBottom=0;${look}fillColor=${data.headerColor};fontColor=${data.headerTextColor};strokeColor=#64748b;` +
            `swimlaneFillColor=${theme.body};${font(data.fontFamily, data.fontSize)}`,
          geometry(x, y, size.width, head + sections.reduce((sum, s) => sum + heightOf(s), 0)),
        );
        let top = head;
        sections.forEach((text, i) => {
          const css = `${common}${letters(format)}verticalAlign=top;strokeColor=${i ? '#64748b' : 'none'};fontColor=${theme.bodyText};${font(data.fontFamily, data.fontSize)}`;
          row(idOf(`${n.id}/s${i}`), htmlLabel(text), css, top, size.width, heightOf(text), id);
          top += heightOf(text);
        });
        break;
      }
      case 'lifeline': {
        const { data } = n;
        // A stick figure is narrower than its participant and carries its name below, in a cell of its own.
        const figure = 30;
        vertex(
          id,
          data.actor ? '' : htmlLabel(data.name),
          'shape=umlLifeline;perimeter=lifelinePerimeter;whiteSpace=wrap;html=1;container=1;collapsible=0;recursiveResize=0;outlineConnect=0;' +
            `size=${data.actor ? 56 : lifelineHeaderHeight(false)};${data.actor ? 'participant=umlActor;' : ''}${look}${common}${letters(format)}` +
            `fillColor=${format?.noFill ? 'none' : data.fill};strokeColor=${format?.noStroke ? 'none' : data.stroke};fontColor=${data.textColor};${font(data.fontFamily, data.fontSize)}`,
          data.actor ? geometry(x + (size.width - figure) / 2, y, figure, size.height) : geometry(x, y, size.width, size.height),
        );
        if (data.actor) {
          const css = `text;html=1;align=center;verticalAlign=middle;strokeColor=none;fillColor=${style.background};fontStyle=1;fontColor=${data.textColor};${font(data.fontFamily, data.fontSize)}`;
          vertex(idOf(`${n.id}/name`), htmlLabel(data.name), css, geometry(x, y + 58, size.width, 22));
        }
        break;
      }
      case 'shape': {
        const { data } = n;
        // These carry their text below the figure; here the element's height includes it.
        const below = data.shape === 'actor' && data.label ? (data.fontSize || style.fontSize) * 1.8 : 0;
        vertex(
          id,
          data.shape === 'note' ? noteLabel(data, data.fontSize || style.fontSize) : C4_SHAPES.has(data.shape) ? c4Label(data.label) : htmlLabel(data.label),
          `${SHAPE_STYLES[data.shape] ?? ''}whiteSpace=wrap;html=1;${look}${common}fillColor=${(CONTAINER_SHAPES.has(data.shape) && data.shape !== 'lane') || format?.noFill ? 'none' : data.fill};${data.shape === 'lane' || data.shape === 'composite' ? 'swimlaneFillColor=none;' : ''}` +
            `strokeColor=${format?.noStroke ? 'none' : data.stroke};${shapeExtras(format)}${letters(format, ['package', 'zone', 'server', 'lane', 'composite', 'mindroot'].includes(data.shape))}fontColor=${data.textColor};${font(data.fontFamily, data.fontSize)}`,
          geometry(x, y, size.width, Math.max(data.shape === 'bar' ? 4 : 20, size.height - below)),
        );
        break;
      }
    }
  };

  const labelCell = (edgeId: string, text: string | undefined, position: number) => {
    if (!text) return;
    cells.push(
      `<mxCell id="${idOf(`${edgeId}/label${position}`)}" value="${htmlLabel(text)}" style="edgeLabel;html=1;align=center;verticalAlign=middle;` +
        `resizable=0;points=[];labelBackgroundColor=${style.background};fontColor=${theme.onCanvas};" vertex="1" connectable="0" parent="${edgeId}">` +
        `<mxGeometry x="${position}" relative="1" as="geometry"><mxPoint y="-10" as="offset"/></mxGeometry></mxCell>`,
    );
  };

  const byId = new Map(file.nodes.map((n) => [n.id, n]));
  const drawEdge = (e: AppEdge) => {
    const source = byId.get(e.source);
    const target = byId.get(e.target);
    if (!source || !target) return;
    const id = idOf(`edge/${e.id}`);
    const base = `html=1;strokeColor=${e.data?.color ?? style.edgeColor};${e.data?.width ? `strokeWidth=${e.data.width};` : ''}fontColor=${theme.onCanvas};labelBackgroundColor=${style.background};${style.sketch ? 'sketch=1;' : ''}${font('')}`;
    const edge = (value: string, css: string, ends: string, inner = '', textAt = 0.5) =>
      cells.push(
        `<mxCell id="${id}" value="${htmlLabel(value)}" style="${escapeXml(css + base)}" edge="1" parent="1"${ends}>` +
          `<mxGeometry${textAt === 0.5 ? '' : ` x="${Math.round((textAt * 2 - 1) * 100) / 100}"`} relative="1" as="geometry">${inner}</mxGeometry></mxCell>`,
      );

    if (e.type === 'message') {
      // Messages hang from a height, not from a connection point.
      const center = (n: AppNode) => Math.round(n.position.x + tableSize(n, style.fontSize).width / 2);
      const y = Math.round(e.data?.y ?? 0);
      const kind = e.data?.kind ?? 'sync';
      const self = e.source === e.target;
      const x = center(source);
      const points = self ? `<Array as="points"><mxPoint x="${x + 44}" y="${y}"/><mxPoint x="${x + 44}" y="${y + 26}"/></Array>` : '';
      edge(
        e.data?.label ?? '',
        `verticalAlign=bottom;${marker('end', kind === 'sync' ? 'arrow' : 'open-arrow')}${kind === 'reply' || kind === 'create' ? 'dashed=1;' : ''}`,
        '',
        `<mxPoint x="${x}" y="${y}" as="sourcePoint"/><mxPoint x="${center(target)}" y="${self ? y + 26 : y}" as="targetPoint"/>${points}`,
      );
      return;
    }
    if (e.type === 'link') {
      const data: LinkData = e.data ?? { label: '', dashed: false, startMarker: 'none', endMarker: 'none', path: 'step' };
      const route = {
        step: 'edgeStyle=orthogonalEdgeStyle;rounded=1;',
        straight: 'edgeStyle=none;',
        curve: 'edgeStyle=orthogonalEdgeStyle;curved=1;',
      }[data.path];
      edge(
        data.label,
        `${route}${data.dashed ? 'dashed=1;' : ''}${marker('start', data.startMarker)}${marker('end', data.endMarker)}` +
          `${port('exit', sideOf(source, e.sourceHandle))}${port('entry', sideOf(target, e.targetHandle))}`,
        ` source="${idOf(e.source)}" target="${idOf(e.target)}"`,
        '',
        typeof data.textAt === 'number' ? data.textAt : undefined,
      );
      labelCell(id, data.startLabel, -0.8);
      labelCell(id, data.endLabel, 0.8);
      return;
    }
    if (!isRelation(e)) return;
    const end = (n: AppNode, handle: string | null | undefined) => {
      const column = columnIdFromHandle(handle);
      return column && n.type === 'table' && n.data.columns.some((c) => c.id === column) ? idOf(`${n.id}/${column}`) : idOf(n.id);
    };
    edge(
      e.data?.label ?? '',
      `edgeStyle=orthogonalEdgeStyle;rounded=${style.rounded ? 1 : 0};startArrow=${ER_ARROWS[e.data?.sourceCard ?? 'one']};startFill=0;startSize=10;` +
        `endArrow=${ER_ARROWS[e.data?.targetCard ?? 'many']};endFill=0;endSize=10;${port('exit', e.sourceHandle)}${port('entry', e.targetHandle)}`,
      ` source="${end(source, e.sourceHandle)}" target="${end(target, e.targetHandle)}"`,
    );
  };

  file.nodes.forEach(drawNode);
  file.edges.forEach(drawEdge);
  return (
    `<mxfile host="er-designer"><diagram id="diagram" name="${escapeXml(file.name)}">` +
    `<mxGraphModel grid="1" gridSize="10" guides="1" connect="1" arrows="1" fold="1" page="0" pageWidth="850" pageHeight="1100" background="${escapeXml(style.background)}">` +
    `<root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram></mxfile>\n`
  );
}
