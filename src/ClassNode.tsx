import { memo, useContext, useRef, type CSSProperties } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { LookContext, SketchFrame, seedOf } from './sketch';
import { useRowOffsets } from './useRowOffsets';
import type { ClassNode } from './types';

const STEREOTYPE_TEXT = { '': '', abstract: '«abstract»', interface: '«interface»', enumeration: '«enumeration»' };

/** Members are written one per line; static members can be marked with a leading "$" (shown underlined). */
function Members({ text }: { text: string }) {
  const lines = text.split('\n').filter((l) => l.trim() !== '');
  if (lines.length === 0) return <div className="uml-section empty" />;
  return (
    <div className="uml-section">
      {lines.map((line, i) => {
        const isStatic = line.trimStart().startsWith('$');
        return (
          <div key={i} className={`uml-member${isStatic ? ' static' : ''}`}>
            {isStatic ? line.replace('$', '').trimStart() : line}
          </div>
        );
      })}
    </div>
  );
}

/** UML class box: name compartment, attributes and methods. */
function ClassNodeView({ id, data, selected, width, height }: NodeProps<ClassNode>) {
  const { sketch, rounded } = useContext(LookContext);
  const root = useRef<HTMLDivElement>(null);
  const box = useRowOffsets(root, sketch, [width, height, data]);
  const style = {
    '--header-color': data.headerColor,
    '--header-text': data.headerTextColor,
    fontFamily: data.fontFamily ? `"${data.fontFamily}", var(--er-font)` : undefined,
  } as CSSProperties;

  return (
    <div ref={root} className={`uml-class${selected ? ' selected' : ''}`} style={style}>
      <div className="uml-class-header">
        {data.stereotype && <div className="uml-stereotype">{STEREOTYPE_TEXT[data.stereotype]}</div>}
        <div className={`uml-class-name${data.stereotype === 'abstract' ? ' abstract' : ''}`}>
          {data.name || '(sin nombre)'}
        </div>
      </div>
      <Members text={data.attributes} />
      {data.stereotype !== 'enumeration' && <Members text={data.methods} />}
      {sketch && <SketchFrame {...box} radius={rounded ? 12 : 4} seed={seedOf(id)} />}
      {(['t', 'r', 'b', 'l'] as const).map((side) => (
        <Handle
          key={side}
          id={side}
          type="source"
          position={{ t: Position.Top, r: Position.Right, b: Position.Bottom, l: Position.Left }[side]}
        />
      ))}
    </div>
  );
}

export default memo(ClassNodeView);
