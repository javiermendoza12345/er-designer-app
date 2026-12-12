import { useEffect, useRef } from 'react';

type Actions = Record<'undo' | 'redo' | 'paste' | 'deleteSelected' | 'duplicate' | 'selectAll' | 'save' | 'saveAs' | 'open' | 'find' | 'fit', () => unknown> & {
  /** Whether there was something to copy. */
  copySelection: () => boolean;
  tabs: { id: string }[];
  activate: (id: string) => unknown;
  addTopic: (how: 'child' | 'sibling') => boolean;
};

/** Keyboard shortcuts. While typing in a field the browser's own undo/copy/paste apply instead. */
export function useShortcuts(current: Actions, dialogOpen: boolean) {
  const shortcuts = useRef(current);
  shortcuts.current = current;
  useEffect(() => {
    const goToTab = (index: number) => {
      const tab = shortcuts.current.tabs[index];
      // Leaving the field first keeps what was being typed.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (tab) setTimeout(() => shortcuts.current.activate(tab.id));
    };
    const onKey = (event: KeyboardEvent) => {
      const actions = shortcuts.current;
      const digit = event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && /^Digit([1-9])$/.exec(event.code);
      if (digit && !dialogOpen) {
        event.preventDefault();
        goToTab(Number(digit[1]) - 1);
        return;
      }
      // Mind map: Tab adds a topic under the selected one, and Enter beside it. Only from the canvas, so Tab still walks through the panels.
      if ((event.key === 'Tab' || event.key === 'Enter') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !dialogOpen) {
        const from = event.target instanceof Element ? event.target : document.activeElement;
        const onCanvas = !from || from === document.body || (from.closest('.react-flow') && !from.closest('input, textarea, button, a, [contenteditable="true"]'));
        if (onCanvas && actions.addTopic(event.key === 'Tab' ? 'child' : 'sibling')) event.preventDefault();
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (dialogOpen) {
        if (key === 's') event.preventDefault(); // not the browser's "save page"
        return;
      }
      // Ctrl+S saves even while typing (instead of the browser's "save page").
      if (key === 's') {
        event.preventDefault();
        if (event.shiftKey) actions.saveAs();
        else actions.save();
        return;
      }
      if (key === 'f' && !event.shiftKey) {
        event.preventDefault(); // the browser's own search does not move the canvas
        actions.find();
        return;
      }
      const target = event.target;
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (key === 'z' && !event.shiftKey) actions.undo();
      else if (key === 'y' || (key === 'z' && event.shiftKey)) actions.redo();
      else if (key === 'c') actions.copySelection();
      else if (key === 'x') {
        if (actions.copySelection()) actions.deleteSelected();
      } else if (key === 'v') actions.paste();
      else if (key === 'd') actions.duplicate();
      else if (key === 'a') actions.selectAll();
      else if (key === 'o') actions.open();
      else if (key === 'h' && event.shiftKey) actions.fit();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogOpen]);
}
