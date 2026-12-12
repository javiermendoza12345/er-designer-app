import { useEffect, useState } from 'react';

/** The mode the user chose: 'dark' or 'light'. Nothing is stored until then, and the system's is used. */
const MODE_KEY = 'er-designer:color-mode';

const readMode = () => {
  try {
    return localStorage.getItem(MODE_KEY);
  } catch {
    return null;
  }
};

/** Whether the page is dark: what the user chose or, until they choose, what the system uses. */
export const isDarkMode = (chosen: string | null, systemDark: boolean) => (chosen === 'dark' || chosen === 'light' ? chosen === 'dark' : systemDark);

/** Dark mode of the page, and the switch that turns it on and off. The colors are in styles.css. */
export function useDarkMode() {
  const [chosen, setChosen] = useState(readMode);
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const dark = isDarkMode(chosen, systemDark);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);

  const toggle = () => {
    const mode = dark ? 'light' : 'dark';
    setChosen(mode);
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      // Not available: it lasts while the page is open.
    }
  };
  return { dark, toggle };
}
