import { useLayoutEffect, useState, type RefObject } from 'react';

/** Size of an HTML box and the top of each of its rows, measured only while `active`. */
export function useRowOffsets(ref: RefObject<HTMLElement | null>, active: boolean, deps: unknown[]) {
  const [box, setBox] = useState<{ width: number; height: number; rows: number[] }>({ width: 0, height: 0, rows: [] });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const rows = [...el.children]
      .filter((c): c is HTMLElement => c instanceof HTMLElement && !c.classList.contains('react-flow__handle'))
      .slice(1)
      .map((c) => c.offsetTop);
    const next = { width: el.offsetWidth, height: el.offsetHeight, rows };
    setBox((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
  }, [active, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return box;
}
