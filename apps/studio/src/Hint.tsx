import { useState } from "react";

/** Extra explanation. Hidden until click or hover. */
export function Hint({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <span className={`hint-pop${open ? " on" : ""}`}>
      <button type="button" className="hint-btn" aria-expanded={open} aria-label={text} onClick={() => setOpen((v) => !v)}>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <circle cx="10" cy="10" r="7.2" />
          <path d="M7.7 7.8a2.4 2.4 0 0 1 4.2 1.5c0 1.4-1.6 1.6-1.6 3" />
          <circle cx="10.3" cy="14.6" r="0.7" fill="currentColor" stroke="none" />
        </svg>
      </button>
      <span className="hint-bubble" role="tooltip">{text}</span>
    </span>
  );
}
