import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EditorCore } from './editorCore';
import { tablePaint } from './tableLook';
import { THEMES, cleanTheme, themeFrom, themeNode, themeOf, themeStyle, type Theme } from './themes';
import { addThemes, loadThemes, parseThemes, putTheme, removeTheme, watchThemes } from './themeStore';
import type { AppNode, DataTableData, TableData } from './types';

/** The theme of the diagram and the user's own ones. */
export function useThemes({ nodes, style, setNodes, setStyle, checkpoint, setNotice }: EditorCore) {
  const theme = themeOf(style);
  /** The user's own themes, and the one open in its editor. */
  const [myThemes, setMyThemes] = useState(loadThemes);
  useEffect(() => watchThemes(setMyThemes), []);
  const [editingTheme, setEditingTheme] = useState<{ theme: Theme; isNew: boolean } | null>(null);
  const closeTheme = useCallback(() => setEditingTheme(null), []);

  const applyTheme = (next: Theme) => {
    checkpoint();
    setStyle((s) => ({ ...s, ...themeStyle(next) }));
    setNodes((nds) => nds.map((n) => themeNode(n, next)));
  };

  // A file may come with a theme that is not in this browser yet: it is listed too, so it can be saved.
  const listedThemes = useMemo(
    () => (style.customTheme && !myThemes.some((t) => t.id === style.customTheme!.id) ? [...myThemes, style.customTheme] : myThemes),
    [myThemes, style.customTheme],
  );
  /** A theme that looks like the diagram now, or like one of its tables. */
  const newTheme = (data?: TableData | DataTableData) => {
    const used = new Set(listedThemes.map((t) => t.label));
    let n = 1;
    while (used.has(`Mi tema ${n}`)) n++;
    // Without a table in particular, the first one tells how tables look here.
    const first = nodes.find((node) => node.type === 'dataTable' || (node.type === 'table' && !node.data.external));
    const table = data ?? (first?.type === 'table' || first?.type === 'dataTable' ? first.data : undefined);
    setEditingTheme({ theme: themeFrom(`Mi tema ${n}`, style, table && { data: table }), isNew: true });
  };
  const saveTheme = (edited: Theme, apply: boolean): string | null => {
    // The same cleaning it gets when it is read back, so the diagram does not look changed after reopening it.
    const next = cleanTheme(edited);
    // Kept as it is, it would be discarded when read back and the theme would be lost.
    if (!next) return 'El color del encabezado no es válido. Elige otro y vuelve a guardar.';
    try {
      setMyThemes(putTheme(next));
    } catch (err) {
      return (err as Error).message;
    }
    setEditingTheme(null);
    if (apply) applyTheme(next);
    setNotice({ text: `✓ Tema «${next.label}» guardado` });
    return null;
  };
  const deleteTheme = (id: string) => {
    try {
      setMyThemes(removeTheme(id));
    } catch (err) {
      alert((err as Error).message);
    }
    setEditingTheme(null);
  };
  const importThemes = async (file: File) => {
    try {
      const { themes, added } = addThemes(parseThemes(await file.text()));
      setMyThemes(themes);
      setNotice({ text: added ? `✓ Temas agregados: ${added}` : 'Esos temas ya estaban en tu lista' });
    } catch (err) {
      alert((err as Error).message);
    }
  };
  /** Copies how one table looks to all the others. */
  const lookToAll = (data: TableData | DataTableData) => {
    checkpoint();
    const { headerColor, headerTextColor, look } = data;
    setNodes((nds) => nds.map((n) => (n.type === 'table' || n.type === 'dataTable' ? ({ ...n, data: { ...n.data, headerColor, headerTextColor, look } } as AppNode) : n)));
  };
  /** Word gets the table on white paper unless its look was chosen by the user. */
  const wordPaint = (data: DataTableData) => {
    const own = themeOf(style);
    return own.custom || data.look ? tablePaint(own.custom ? own : THEMES[0], data) : undefined;
  };
  return { theme, myThemes, listedThemes, editingTheme, setEditingTheme, closeTheme, applyTheme, newTheme, saveTheme, deleteTheme, importThemes, lookToAll, wordPaint };
}
