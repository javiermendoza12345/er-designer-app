import { useCallback, useState } from 'react';

/** Copies a text and says so for a moment. `field` is the box that shows it, used when the browser has no clipboard. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async (text: string, field: HTMLTextAreaElement | null) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API can be unavailable (e.g. some file:// contexts): fall back to a selection copy.
      if (!field) return;
      field.select();
      document.execCommand('copy');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, []);
  return { copied, copy };
}
