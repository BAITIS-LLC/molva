import { useState } from "react";
import { Icon } from "./icons";

/** Extra explanation. Hidden until the student clicks or hovers the question mark. */
export function Hint({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <span className={`hint-pop${open ? " on" : ""}`}>
      <button type="button" className="hint-btn" aria-expanded={open} aria-label={text} onClick={() => setOpen((v) => !v)}>
        <Icon name="help" size={16} />
      </button>
      <span className="hint-bubble" role="tooltip">{text}</span>
    </span>
  );
}
