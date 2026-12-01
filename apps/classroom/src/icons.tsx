/**
 * V-2 icon set — 20px inline SVGs replacing all interface emoji (README:
 * "No emoji in the interface. Use the icon set"). Stroke style, currentColor.
 */
import type { ReactElement } from "react";

const PATHS: Record<string, ReactElement> = {
  tick: <path d="M4 10.5 8.5 15 16 5" />,
  cross: <path d="M5 5l10 10M15 5 5 15" />,
  door: <><path d="M10 3h6v14h-6" /><path d="M4 3h6v14H4z" /><circle cx="7.5" cy="10" r="0.7" /></>,
  swords: <><path d="M4 3l9 9M13 3 4 12" /><path d="M4 16l2-2 2 2-2 2zM16 16l-2-2-2 2 2 2z" /></>,
  cards: <><rect x="3" y="5" width="9" height="12" rx="1.5" /><path d="M7 9h4M7 12h4" /><rect x="8" y="3" width="9" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></>,
  paw: <><ellipse cx="10" cy="13" rx="4" ry="3.4" /><circle cx="5.5" cy="8" r="1.6" /><circle cx="10" cy="6.5" r="1.6" /><circle cx="14.5" cy="8" r="1.6" /></>,
  crown: <path d="M3 14l1.5-8L9 10l1-6 1 6 4.5-4L17 14zM3 16h14" />,
  mic: <><rect x="7.5" y="3" width="5" height="9" rx="2.5" /><path d="M5 10a5 5 0 0 0 10 0M10 15v3" /></>,
  arrow: <path d="M3 10h12M11 5l5 5-5 5" />,
  kite: <path d="M10 2l5 7-5 9-5-9z" />,
  flame: <path d="M10 2c1 4-4 5.5-4 10a4 4 0 0 0 8 0c0-2-1-3-1-3s-1 1.5-2 1.5c1.5-3 0-6.5-1-8.5z" />,
  book: <><path d="M3 4h6a2 2 0 0 1 2 2v11a2 2 0 0 0-2-2H3z" /><path d="M17 4h-6a2 2 0 0 0-1 .9V17a2 2 0 0 1 2-2h5z" /></>,
  star: <path d="M10 2.5 12.4 8l5.6.4-4.3 3.6 1.3 5.5L10 14.5 5 17.5l1.3-5.5L2 8.4 7.6 8z" />,
  lock: <><rect x="4.5" y="9" width="11" height="8" rx="2" /><path d="M7 9V6.5a3 3 0 0 1 6 0V9" /></>,
  heart: <path d="M10 17S3.5 12.5 3.5 7.8A3.8 3.8 0 0 1 10 5.5a3.8 3.8 0 0 1 6.5 2.3C16.5 12.5 10 17 10 17z" />,
  eye: <><path d="M2.5 10S6 4.5 10 4.5 17.5 10 17.5 10 14 15.5 10 15.5 2.5 10 2.5 10z" /><circle cx="10" cy="10" r="2.4" /></>,
  bolt: <path d="M11 2 4.5 11H9l-1 7 6.5-9H10z" />,
  compass: <><circle cx="10" cy="10" r="7.5" /><path d="M13 7l-1.8 4.5L7 13l1.8-4.5z" /></>,
  play: <path d="M6 4l10 6-10 6z" />,
  pause: <path d="M7 4v12M13 4v12" />,
  chat: <path d="M3.5 5.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3h0a1.5 1.5 0 0 1-1.5-1.5z" />,
  at: <><circle cx="10" cy="10" r="3.2" /><path d="M13.2 10v1.2a2.3 2.3 0 0 0 4.3 1V10a7.5 7.5 0 1 0-3 6" /></>,
  flag: <path d="M5 17V3M5 4h9l-2 3 2 3H5" />,
  // V-10/V-11 battle items
  potion: <><path d="M8 3h4M8.5 3v3.5L5 12.5a4 4 0 0 0 3.5 5h3a4 4 0 0 0 3.5-5L11.5 6.5V3" /><path d="M6 12.5h8" /></>,
  shield: <path d="M10 2.5 4 5v4.5c0 3.8 2.6 6.8 6 8 3.4-1.2 6-4.2 6-8V5z" />,
  insight: <><path d="M7.5 14h5M8 17h4" /><path d="M10 2.5a5 5 0 0 0-3 9c.6.5 1 1.2 1 2h4c0-.8.4-1.5 1-2a5 5 0 0 0-3-9z" /></>,
  gem: <path d="M6 3h8l3 4.5L10 17 3 7.5zM3 7.5h14M10 17 7.5 7.5 10 3l2.5 4.5z" />,
  volume: <><path d="M3 8h3l4-3.5v11L6 12H3z" /><path d="M13 7.5a3.5 3.5 0 0 1 0 5M15 5.5a6.5 6.5 0 0 1 0 9" /></>,
  mute: <><path d="M3 8h3l4-3.5v11L6 12H3z" /><path d="M13 8l4 4M17 8l-4 4" /></>,
  sparkle: <><path d="M10 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" /><circle cx="15.8" cy="4.5" r="1" fill="currentColor" /></>,
  bot: <><rect x="3.5" y="6" width="13" height="10" rx="3" /><path d="M10 2.5v3.5M7.5 2.5h5M1.5 11h2M16.5 11h2" /><circle cx="7.8" cy="10.5" r="1" fill="currentColor" /><circle cx="12.2" cy="10.5" r="1" fill="currentColor" /><path d="M7.8 13.5h4.4" /></>,
  video: <><rect x="2.5" y="5" width="11" height="10" rx="2" /><path d="M13.5 8.5l4-2.5v8l-4-2.5z" /></>,
  menu: <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" />,
  back: <path d="M12.5 4.5 7 10l5.5 5.5" />,
  help: <><circle cx="10" cy="10" r="7.2" /><path d="M7.7 7.8a2.4 2.4 0 0 1 4.2 1.5c0 1.4-1.6 1.6-1.6 3" /><circle cx="10.3" cy="14.6" r="0.7" fill="currentColor" stroke="none" /></>,
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, label }: { name: IconName; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor"
      strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden={label ? undefined : true} role={label ? "img" : undefined} aria-label={label}
      style={{ flexShrink: 0 }}>
      {PATHS[name]}
    </svg>
  );
}
