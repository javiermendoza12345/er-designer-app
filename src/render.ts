import { getNodesBounds } from '@xyflow/react';
import { rotatedBox } from './format';
import type { AppEdge, AppNode } from './types';

export type RenderOptions = {
  nodes: AppNode[];
  /** Only these lines are drawn (both of their elements must be in `nodes`). */
  edges: AppEdge[];
  /** null means transparent. */
  background: string | null;
  legend?: { key: string; label: string }[];
};

const PADDING = 40;
/** Browsers refuse canvases larger than this. */
const MAX_SIDE = 16000;
const MAX_AREA = 200_000_000;

/** Area the diagram covers, including lines that go around the elements. */
function contentBounds(viewport: HTMLElement, nodes: AppNode[], edgeIds: Set<string>) {
  const b = getNodesBounds(nodes);
  let [left, top, right, bottom] = [b.x, b.y, b.x + b.width, b.y + b.height];
  for (const n of nodes) {
    if (!n.data.format?.rotation) continue;
    const box = rotatedBox({ ...n.position, width: n.measured?.width ?? n.width ?? 0, height: n.measured?.height ?? n.height ?? 0 }, n.data.format.rotation);
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  for (const edge of viewport.querySelectorAll<SVGGElement>('.react-flow__edge')) {
    if (!edgeIds.has(edge.getAttribute('data-id') ?? '')) continue;
    for (const part of edge.querySelectorAll<SVGGraphicsElement>('.react-flow__edge-path, text')) {
      const box = part.getBBox();
      if (!box.width && !box.height) continue;
      left = Math.min(left, box.x);
      top = Math.min(top, box.y);
      right = Math.max(right, box.x + box.width);
      bottom = Math.max(bottom, box.y + box.height);
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Every style rule of the page: it is a single file, so they are all readable. */
function pageCss(): string {
  return [...document.styleSheets]
    .flatMap((sheet) => {
      try {
        return [...sheet.cssRules].map((rule) => rule.cssText);
      } catch {
        return []; // a sheet added by a browser extension
      }
    })
    .join('\n');
}

/**
 * Copies the given elements from the canvas into a standalone SVG. The copy keeps the page's structure and
 * style rules, so it looks the same; width and height are the picture's size in diagram units.
 */
function buildSvg({ nodes, edges, background, legend = [] }: RenderOptions, scale = 1) {
  const viewport = document.querySelector<HTMLElement>('.react-flow__viewport');
  const flow = viewport?.closest<HTMLElement>('.react-flow');
  const canvas = viewport?.closest<HTMLElement>('.canvas');
  if (!viewport || !flow || !canvas || !nodes.length) throw new Error('El diagrama está vacío.');
  const nodeIds = new Set(nodes.map((n) => n.id));
  const edgeIds = new Set(edges.map((e) => e.id));
  const bounds = contentBounds(viewport, nodes, edgeIds);
  // The legend goes under the diagram, inside the exported area.
  const width = Math.ceil(bounds.width + PADDING * 2);
  const height = Math.ceil(bounds.height + PADDING * 2 + (legend.length ? 56 : 0));

  const copy = viewport.cloneNode(true) as HTMLElement;
  // The lines end where each element's border is on the canvas, so the copies keep that exact size
  // even when something inside them is left out (or the picture is opened without the same fonts).
  const originals = viewport.querySelectorAll<HTMLElement>('.react-flow__node');
  copy.querySelectorAll<HTMLElement>('.react-flow__node').forEach((el, i) => {
    if (nodeIds.has(el.getAttribute('data-id') ?? '')) el.style.width = getComputedStyle(originals[i]).width;
    else el.remove();
  });
  for (const el of copy.querySelectorAll('.react-flow__edge')) if (!edgeIds.has(el.getAttribute('data-id') ?? '')) el.remove();
  // Editing aids stay out of the picture; the "+" of a collapsed table stays.
  copy
    .querySelectorAll('.react-flow__handle, .react-flow__resize-control, .react-flow__edge-interaction, .react-flow__nodesselection')
    .forEach((el) => el.remove());
  // Hidden, not removed: with small fonts the button sets the header's height, and so where the rows are.
  copy.querySelectorAll<HTMLElement>('.er-toggle:not(.is-collapsed)').forEach((el) => {
    el.textContent = '';
    Object.assign(el.style, { visibility: 'hidden', width: '0', border: '0', marginRight: '-8px' });
  });
  copy.style.transform = `translate(${PADDING - bounds.x}px, ${PADDING - bounds.y}px)`;
  if (legend.length) {
    const box = document.createElement('div');
    box.className = 'er-legend er-legend-export';
    box.style.left = `${bounds.x}px`;
    box.style.top = `${bounds.y + bounds.height + 32}px`;
    for (const item of legend) {
      const span = document.createElement('span');
      span.className = `er-legend-item ${item.key}`;
      span.textContent = item.label;
      box.appendChild(span);
    }
    copy.appendChild(box);
  }

  const size = { width: `${width}px`, height: `${height}px` };
  const inner = document.createElement('div');
  inner.className = flow.className;
  inner.style.cssText = flow.style.cssText;
  Object.assign(inner.style, size, { background: 'transparent', overflow: 'hidden', position: 'relative' });
  inner.appendChild(copy);
  const outer = document.createElement('div');
  outer.className = canvas.className;
  outer.style.cssText = canvas.style.cssText; // the diagram's colors and font are variables set here
  const font = getComputedStyle(flow);
  Object.assign(outer.style, size, {
    margin: '0',
    display: 'block',
    position: 'relative',
    background: background ?? 'transparent',
    fontFamily: font.fontFamily,
    fontSize: font.fontSize,
    lineHeight: font.lineHeight,
    color: font.color,
  });
  outer.appendChild(inner);

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(Math.round(width * scale)));
  svg.setAttribute('height', String(Math.round(height * scale)));
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const css = document.createElementNS(ns, 'style');
  css.textContent = pageCss();
  const holder = document.createElementNS(ns, 'foreignObject');
  holder.setAttribute('width', String(width));
  holder.setAttribute('height', String(height));
  holder.appendChild(outer);
  svg.append(css, holder);
  return { text: new XMLSerializer().serializeToString(svg), width, height };
}

/** Draws the diagram on a canvas. The scale is lowered when the picture would exceed what browsers allow. */
export async function renderCanvas(options: RenderOptions, scale: number | { maxWidth: number; maxHeight: number }) {
  const { width, height } = buildSvg(options);
  const wanted = typeof scale === 'number' ? scale : Math.min(2, scale.maxWidth / width, scale.maxHeight / height);
  const ratio = Math.min(wanted, MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_AREA / (width * height)));
  const img = new Image();
  // A data: address, not blob: — with blob: browsers do not let the canvas be read back.
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildSvg(options, ratio).text)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { canvas, width, height, reduced: ratio < wanted };
}

export const renderSvg = (options: RenderOptions) => buildSvg(options).text;

export function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob && blob.type === type ? resolve(blob) : reject(new Error('Este navegador no puede crear ese formato de imagen.'))),
      type,
      quality,
    ),
  );
}
