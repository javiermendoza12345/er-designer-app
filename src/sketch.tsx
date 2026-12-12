import { Children, Fragment, cloneElement, createContext, isValidElement, type ReactElement, type ReactNode } from 'react';
import rough from 'roughjs';
import { THEMES } from './themes';
import type { Theme } from './types';

/** Look options of the diagram; node and edge types are static, so they come through context. */
export type DiagramLook = { rounded: boolean; sketch: boolean; theme: Theme; fontSize: number };
export const LookContext = createContext<DiagramLook>({ rounded: false, sketch: false, theme: THEMES[0], fontSize: 13 });

const generator = rough.generator();

/** Stable number for an element, so its hand-drawn strokes do not change on every render. */
export function seedOf(text: string): number {
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return (Math.abs(h) % 100000) + 1; // rough.js treats 0 as "random"
}

/** Hand-drawn version of an SVG path, as one path string. */
export function roughPath(d: string, seed: number, roughness = 0.9): string {
  const drawable = generator.path(d, { seed, roughness, bowing: 1, preserveVertices: true });
  return generator
    .toPaths(drawable)
    .map((p) => p.d)
    .join(' ');
}

export function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  const c = Math.min(r, w / 2, h / 2);
  if (c <= 0) return `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
  return (
    `M ${x + c} ${y} L ${x + w - c} ${y} Q ${x + w} ${y} ${x + w} ${y + c} L ${x + w} ${y + h - c} Q ${x + w} ${y + h} ${x + w - c} ${y + h} ` +
    `L ${x + c} ${y + h} Q ${x} ${y + h} ${x} ${y + h - c} L ${x} ${y + c} Q ${x} ${y} ${x + c} ${y} Z`
  );
}

type SvgProps = Record<string, unknown> & { children?: ReactNode };

/** Outline of a basic SVG element as a path string, or null when it is not one we draw. */
function outline(type: string, p: SvgProps): string | null {
  const n = (key: string) => Number(p[key] ?? 0);
  switch (type) {
    case 'path':
      return String(p.d);
    case 'rect':
      return roundedRectPath(n('x'), n('y'), n('width'), n('height'), n('rx'));
    case 'polygon':
      return `M ${String(p.points).trim().split(/\s+/).join(' L ').replaceAll(',', ' ')} Z`;
    case 'circle':
    case 'ellipse': {
      const rx = type === 'circle' ? n('r') : n('rx');
      const ry = type === 'circle' ? n('r') : n('ry');
      const [cx, cy] = [n('cx'), n('cy')];
      return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 1 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 1 ${cx - rx} ${cy} Z`;
    }
    default:
      return null;
  }
}

/**
 * Redraws a tree of SVG elements by hand: fills stay as they are and every stroke becomes a rough one.
 * `inherits` tells whether the stroke comes from a parent <g>.
 */
export function sketchify(node: ReactNode, seed: number, inherits = false): ReactNode {
  return Children.map(node, (child, i) => {
    if (!isValidElement(child)) return child;
    const el = child as ReactElement<SvgProps>;
    const p = el.props;
    if (el.type === Fragment) return <>{sketchify(p.children, seed + i, inherits)}</>;
    if (el.type === 'g') return cloneElement(el, {}, sketchify(p.children, seed + i, inherits || !!p.stroke));
    const d = typeof el.type === 'string' ? outline(el.type, p) : null;
    if (d === null || (!p.stroke && !inherits)) return child;
    return (
      <>
        {cloneElement(el, { stroke: 'none' })}
        <path
          d={roughPath(d, seed + i)}
          fill="none"
          stroke={p.stroke as string | undefined}
          strokeWidth={p.strokeWidth as number | undefined}
          strokeDasharray={p.strokeDasharray as string | undefined}
        />
      </>
    );
  });
}

/** Hand-drawn border of a box made of HTML (tables and classes), with a line above each row. */
export function SketchFrame({ width, height, rows, radius, seed, outer = true }: { width: number; height: number; rows: number[]; radius: number; seed: number; outer?: boolean }) {
  if (!width || !height) return null;
  return (
    <svg className="sketch-frame" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {outer && <path d={roughPath(roundedRectPath(0, 0, width, height, radius), seed, 1.1)} />}
      {rows.map((y, i) => (
        <path key={i} d={roughPath(`M 0 ${y} L ${width} ${y}`, seed + i + 1)} />
      ))}
    </svg>
  );
}
