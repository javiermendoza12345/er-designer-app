import { cleanTheme } from './themes';
import { newId, type Theme } from './types';

/** The user's own themes, kept in this browser. */
const KEY = 'er-designer:themes';

const readList = (list: unknown): Theme[] => (Array.isArray(list) ? list.map(cleanTheme).filter((t): t is Theme => t !== null) : []);

export function loadThemes(): Theme[] {
  try {
    return readList(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return []; // storage not available or damaged content
  }
}

/** Writes the list; throws with a message for the user when the browser does not allow it. */
function store(themes: Theme[]): Theme[] {
  try {
    localStorage.setItem(KEY, JSON.stringify(themes));
  } catch {
    throw new Error('Este navegador no permitió guardar el tema. Expórtalo a un archivo para no perderlo.');
  }
  return themes;
}

// The list is read again before each change: another tab may have added themes meanwhile.

/** Adds a theme, or replaces the one with the same id. */
export function putTheme(theme: Theme): Theme[] {
  const themes = loadThemes();
  const at = themes.findIndex((t) => t.id === theme.id);
  return store(at < 0 ? [...themes, theme] : themes.map((t, i) => (i === at ? theme : t)));
}

export const removeTheme = (id: string): Theme[] => store(loadThemes().filter((t) => t.id !== id));

export function watchThemes(onChange: (themes: Theme[]) => void): () => void {
  const onStorage = (e: StorageEvent) => e.key === KEY && onChange(loadThemes());
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

/* ---------- Sharing ---------- */

export const themesFile = (themes: Theme[]) => JSON.stringify({ app: 'er-designer-themes', version: 1, themes }, null, 2);

/** Themes of an exported file. */
export function parseThemes(text: string): Theme[] {
  let parsed: { app?: unknown; themes?: unknown } | null = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // Reported below.
  }
  const themes = parsed?.app === 'er-designer-themes' ? readList(parsed.themes) : [];
  if (!themes.length) throw new Error('El archivo no tiene temas de este editor.');
  return themes;
}

/** Adds the themes of a file. One already here with other content is kept, and the file's comes in as a new one. */
export function addThemes(incoming: Theme[]): { themes: Theme[]; added: number } {
  const themes = loadThemes();
  let added = 0;
  for (const theme of incoming) {
    const mine = themes.find((t) => t.id === theme.id);
    if (mine && JSON.stringify(mine) === JSON.stringify(theme)) continue;
    themes.push(mine ? { ...theme, id: newId('tema'), label: `${theme.label} (importado)` } : theme);
    added++;
  }
  return { themes: added ? store(themes) : themes, added };
}
