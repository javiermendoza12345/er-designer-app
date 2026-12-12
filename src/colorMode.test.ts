import { describe, expect, it } from 'vitest';
import { isDarkMode } from './colorMode';
import { isDark } from './tableLook';
import { THEMES } from './themes';

describe('color mode', () => {
  it('follows the system until the user chooses', () => {
    expect(isDarkMode(null, true)).toBe(true);
    expect(isDarkMode(null, false)).toBe(false);
    expect(isDarkMode('light', true)).toBe(false);
    expect(isDarkMode('dark', false)).toBe(true);
    expect(isDarkMode('other', true)).toBe(true);
  });

  it('tells the themes with a dark canvas, which dark mode leaves as they are', () => {
    expect(THEMES.filter((t) => isDark(t.background)).map((t) => t.id)).toEqual(['blueprint', 'night']);
  });
});
