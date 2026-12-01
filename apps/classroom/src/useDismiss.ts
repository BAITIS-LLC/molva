import { useEffect, useRef } from "react";

/**
 * The one way every popover in the app closes: click outside, Escape, or a
 * route change (callers pass route into deps or call close() on navigate).
 * Attach the returned ref to the popover root (toggle + panel), or pass a
 * `guard` selector when the panel is not a DOM child of the toggle.
 */
export function useDismiss(open: boolean, close: () => void, guard?: string) {
  const ref = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const el = e.target as Element | null;
      if (guard ? el?.closest?.(guard) : ref.current?.contains(e.target as Node)) return;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    addEventListener("mousedown", onDown);
    addEventListener("keydown", onKey);
    return () => { removeEventListener("mousedown", onDown); removeEventListener("keydown", onKey); };
  }, [open, guard]);
  return ref;
}
