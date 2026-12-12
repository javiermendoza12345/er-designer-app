import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type KeyboardEvent } from 'react';
import { readBlocks } from './noteDom';
import { NOTE_SIZES, editorHtml, isFormatted, markers, noteBlocks, noteData } from './noteText';
import type { NoteBlock, NoteRun, ShapeData } from './types';

const runStyle = (r: NoteRun): CSSProperties => ({
  fontWeight: r.bold ? 700 : undefined,
  fontStyle: r.italic ? 'italic' : undefined,
  textDecoration: [r.underline && 'underline', r.strike && 'line-through'].filter(Boolean).join(' ') || undefined,
  color: r.color,
  backgroundColor: r.mark,
  fontSize: r.size ? `${r.size}em` : undefined,
});

const Runs = ({ runs }: Pick<NoteBlock, 'runs'>) => (
  <>
    {runs.map((r, i) =>
      Object.keys(r).length > 1 ? (
        <span key={i} style={runStyle(r)}>
          {r.text}
        </span>
      ) : (
        r.text
      ),
    )}
  </>
);

/** The text of a note with its format. */
export function NoteText({ data }: { data: ShapeData }) {
  const blocks = noteBlocks(data);
  if (!isFormatted(blocks)) return <>{data.label}</>;
  const marks = markers(blocks);
  return (
    <div className="note-text">
      {blocks.map((b, i) =>
        b.level === undefined ? (
          <div key={i} className="note-line">
            <Runs runs={b.runs} />
          </div>
        ) : (
          <div key={i} className="note-line note-item" style={{ paddingLeft: `${b.level * 1.4}em` }}>
            <span className="note-bullet">{marks[i]}</span>
            <span className="note-item-text">
              <Runs runs={b.runs} />
            </span>
          </div>
        ),
      )}
    </div>
  );
}

const TEXT_COLORS = ['#111827', '#6b7280', '#dc2626', '#ea580c', '#ca8a04', '#16a34a', '#0891b2', '#2563eb', '#1e3a8a', '#7c3aed', '#db2777', '#ffffff'];
const MARK_COLORS = ['#fef08a', '#bbf7d0', '#a5f3fc', '#bfdbfe', '#ddd6fe', '#fbcfe8', '#fecaca', '#fed7aa', '#e5e7eb'];
/** Number the browser's `fontSize` command uses for each of NOTE_SIZES, and the word it writes. */
const SIZE_COMMANDS = ['2', '3', '4', '6', '7'];
const SIZE_WORDS = ['small', 'medium', 'large', 'xx-large', 'xxx-large'];
const STATES = ['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList'];

type Menu = 'color' | 'mark' | 'size' | null;
type Props = {
  data: ShapeData;
  /** Size in pixels of the note's letters in this editor. */
  size: number;
  onChange: (patch: Pick<ShapeData, 'label' | 'rich'>) => void;
  /** Only for the editor on the canvas: `keep` is false when Esc was pressed. */
  onDone?: (keep: boolean) => void;
  barStyle?: CSSProperties;
};

/** Editor where the format is seen while writing, with its toolbar. */
export default function NoteEditor({ data, size, onChange, onDone, barStyle }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const selection = useRef<Range | null>(null);
  const shown = useRef('');
  const [menu, setMenu] = useState<Menu>(null);
  const [active, setActive] = useState<Record<string, boolean>>({});

  // The browser owns the content while writing; it is drawn again only when it changed somewhere else (undo, the other editor).
  const content = JSON.stringify(noteBlocks(data));
  useLayoutEffect(() => {
    if (!area.current || shown.current === content) return;
    shown.current = content;
    area.current.innerHTML = editorHtml(JSON.parse(content));
  }, [content]);

  const onCanvas = !!onDone;
  useEffect(() => {
    if (!onCanvas || !area.current) return;
    area.current.focus();
    document.getSelection()?.selectAllChildren(area.current);
  }, [onCanvas]);

  useEffect(() => {
    const onSelection = () => {
      const now = document.getSelection();
      if (!now?.rangeCount || !area.current?.contains(now.anchorNode)) return;
      selection.current = now.getRangeAt(0).cloneRange();
      setActive(Object.fromEntries(STATES.map((c) => [c, document.queryCommandState(c)])));
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  const base = { color: data.textColor, fill: data.fill, size };

  const read = () => {
    const root = area.current;
    if (!root) return;
    // The browser writes absolute sizes: make them follow the size of the note.
    for (const el of root.querySelectorAll<HTMLElement>('[style*="font-size"], font[size]')) {
      const found = el.hasAttribute('size') ? SIZE_COMMANDS.indexOf(el.getAttribute('size')!) : SIZE_WORDS.indexOf(el.style.fontSize.replace('-webkit-', ''));
      if (found < 0) continue;
      el.removeAttribute('size');
      el.style.fontSize = `calc(var(--note-size) * ${NOTE_SIZES[found][0]})`;
    }
    const next = noteData(readBlocks(root, base));
    shown.current = JSON.stringify(noteBlocks(next));
    onChange(next);
  };

  const run = (command: string, value?: string) => {
    const root = area.current;
    if (!root) return;
    // A color or a menu may have taken the cursor out of the text.
    if (document.activeElement !== root) {
      const range = selection.current;
      root.focus();
      if (range && root.contains(range.startContainer)) {
        document.getSelection()?.removeAllRanges();
        document.getSelection()?.addRange(range);
      }
    }
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('defaultParagraphSeparator', false, 'div');
    document.execCommand(command, false, value);
    read();
  };

  /** "* ", "- " or "1. " at the start of a line begins a list, as in other editors. */
  const autoList = () => {
    const now = document.getSelection();
    const node = now?.anchorNode;
    if (!now?.isCollapsed || node?.nodeType !== 3 || node.parentElement?.closest('li')) return;
    const typed = /^([*-]|1\.)[  ]$/.exec((node.nodeValue ?? '').slice(0, now.anchorOffset));
    const before = node.previousSibling;
    const startsLine = (node.parentNode === area.current || node.parentElement?.tagName === 'DIV') && (!before || ['BR', 'DIV', 'UL', 'OL'].includes(before.nodeName));
    if (!typed || !startsLine) return;
    now.setBaseAndExtent(node, 0, node, now.anchorOffset);
    document.execCommand('delete');
    run(typed[1] === '1.' ? 'insertOrderedList' : 'insertUnorderedList');
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey;
    const format = ctrl && { b: 'bold', i: 'italic', u: 'underline' }[e.key.toLowerCase()];
    if (e.key === 'Escape') {
      if (menu) setMenu(null);
      else onDone?.(false);
    } else if (onDone && e.key === 'Enter' && ctrl) {
      e.preventDefault();
      onDone(true);
    } else if (e.key === 'Tab' && document.getSelection()?.anchorNode?.parentElement?.closest('.note-area li')) {
      e.preventDefault();
      run(e.shiftKey ? 'outdent' : 'indent');
    } else if (format) {
      e.preventDefault();
      run(format);
    }
  };

  const onPaste = (e: ClipboardEvent) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    if (html) {
      // Read in a separate document, where nothing runs or loads; only known formats come out of it.
      const blocks = readBlocks(new DOMParser().parseFromString(html, 'text/html').body, base, true);
      if (blocks.length) {
        const made = editorHtml(blocks);
        run('insertHTML', blocks.length === 1 && !blocks[0].list ? made.replace(/^<div>|<\/div>$/g, '') : made);
        return;
      }
    }
    if (text) run('insertText', text);
  };

  const button = (label: string, title: string, onClick: () => void, pressed?: boolean, style?: CSSProperties) => (
    <button type="button" title={title} aria-label={title} aria-pressed={pressed} className={pressed ? 'active' : undefined} style={style} onClick={onClick}>
      {label}
    </button>
  );
  const command = (label: string, title: string, name: string, style?: CSSProperties) => button(label, title, () => run(name), !!active[name], style);
  const toggleMenu = (which: Menu) => setMenu((m) => (m === which ? null : which));
  const pick = (name: string, value: string) => {
    setMenu(null);
    run(name, value);
  };
  const palette = (name: string, colors: string[], none: string, noneLabel: string) => (
    <div className="note-menu">
      <div className="note-colors">
        {colors.map((c) => (
          <button key={c} type="button" title={c} aria-label={`Color ${c}`} style={{ background: c }} onClick={() => pick(name, c)} />
        ))}
      </div>
      <button type="button" onClick={() => pick(name, none)}>
        {noneLabel}
      </button>
      <label>
        Otro color
        <input type="color" defaultValue={colors[2]} onChange={(e) => run(name, e.target.value)} />
      </label>
    </div>
  );

  return (
    <div
      ref={box}
      className={`note-editor nodrag nowheel nopan${onDone ? ' on-canvas' : ''}`}
      onBlur={(e) => {
        // Not when the whole window loses the focus: the writing goes on when coming back.
        if (box.current?.contains(e.relatedTarget) || document.activeElement === e.target) return;
        setMenu(null);
        onDone?.(true);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={onKeyDown}
    >
      <div
        className="note-bar"
        role="toolbar"
        aria-label="Formato del texto"
        style={barStyle}
        // Keeps the cursor and the selection in the text.
        onMouseDown={(e) => !(e.target as Element).closest('label') && e.preventDefault()}
      >
        {command('N', 'Negrita (Ctrl+B)', 'bold', { fontWeight: 700 })}
        {command('K', 'Cursiva (Ctrl+I)', 'italic', { fontStyle: 'italic' })}
        {command('S', 'Subrayado (Ctrl+U)', 'underline', { textDecoration: 'underline' })}
        {command('ab', 'Tachado', 'strikeThrough', { textDecoration: 'line-through' })}
        <span className="note-sep" />
        {command('•≡', 'Lista con viñetas', 'insertUnorderedList')}
        {command('1≡', 'Lista numerada', 'insertOrderedList')}
        <span className="note-sep" />
        <span className="note-drop">
          {button('A', 'Color de la letra', () => toggleMenu('color'), menu === 'color', { boxShadow: 'inset 0 -4px #2563eb' })}
          {menu === 'color' && palette('foreColor', TEXT_COLORS, data.textColor, 'El de la nota')}
        </span>
        <span className="note-drop">
          {button('A', 'Resaltado', () => toggleMenu('mark'), menu === 'mark', { background: '#fef08a' })}
          {menu === 'mark' && palette('hiliteColor', MARK_COLORS, 'transparent', 'Sin resaltado')}
        </span>
        <span className="note-drop">
          {button('aA', 'Tamaño de la letra', () => toggleMenu('size'), menu === 'size')}
          {menu === 'size' && (
            <div className="note-menu">
              {NOTE_SIZES.map(([factor, label], i) => (
                <button key={label} type="button" style={{ fontSize: Math.min(24, 12 * factor) }} onClick={() => pick('fontSize', SIZE_COMMANDS[i])}>
                  {label}
                </button>
              ))}
            </div>
          )}
        </span>
        <span className="note-sep" />
        {button('✕', 'Quitar el formato del texto seleccionado', () => run('removeFormat'))}
      </div>
      <div
        ref={area}
        className="note-area"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Texto de la nota"
        spellCheck={false}
        style={
          {
            '--note-size': `${size}px`,
            fontSize: size,
            color: data.textColor,
            textAlign: data.format?.align,
            background: data.fill,
            fontFamily: data.fontFamily ? `"${data.fontFamily}", var(--er-font)` : undefined,
          } as CSSProperties
        }
        onInput={(e) => {
          const typed = e.nativeEvent as InputEvent;
          if (typed.isComposing) return;
          read();
          if (typed.inputType === 'insertText' && typed.data === ' ') autoList();
        }}
        onCompositionEnd={read}
        onPaste={onPaste}
        onDrop={(e) => e.preventDefault()}
      />
    </div>
  );
}
