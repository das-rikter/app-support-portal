import { type RefObject, useEffect } from 'react';

// Fallback for Ctrl+P: matchMedia 'change' fires after print CSS is applied,
// so resize here catches the correct container width.
export function usePrintResize(...charts: RefObject<{ resize(): void } | null>[]) {
  useEffect(() => {
    const resize = () => charts.forEach((c) => c.current?.resize());
    const mql = window.matchMedia('print');
    mql.addEventListener('change', resize);
    window.addEventListener('beforeprint', resize);
    return () => {
      mql.removeEventListener('change', resize);
      window.removeEventListener('beforeprint', resize);
    };
  // refs are stable object identities — safe to omit from deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
