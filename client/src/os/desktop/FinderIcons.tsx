import { useId, type ReactNode } from "react";

/** Couleurs des dossiers / tags du Finder (macOS). */
export const TAGS = {
  teal: { back: "#1f8a9c", top: "#8be3ef", bottom: "#30b0c7", glyph: "#17788a", dot: "#30b0c7" },
  green: { back: "#2f9a40", top: "#9df19a", bottom: "#48c24f", glyph: "#2a8a3a", dot: "#34c759" },
  purple: { back: "#8d27b8", top: "#ea94ff", bottom: "#b23fe0", glyph: "#7f1fae", dot: "#bf5af2" },
  red: { back: "#c9302c", top: "#ff8f87", bottom: "#ee4039", glyph: "#b3221e", dot: "#ff453a" },
  orange: { back: "#d36f0f", top: "#ffc579", bottom: "#f58f22", glyph: "#c05f05", dot: "#ff9f0a" },
  gray: { back: "#6f7178", top: "#d4d6db", bottom: "#9a9ca3", glyph: "#65676e", dot: "#98989d" },
} as const;

export type TagColor = keyof typeof TAGS;

/** Dossier macOS (Big Sur et +) coloré, avec un pictogramme en relief facultatif. */
export function FolderIcon({ color, glyph, size = 64 }: { color: TagColor; glyph?: ReactNode; size?: number }) {
  const id = useId().replace(/:/g, "");
  const c = TAGS[color];
  return (
    <svg
      width={size}
      height={size * 0.8}
      viewBox="0 0 100 80"
      aria-hidden="true"
      className="drop-shadow-[0_3px_5px_rgb(0_0_0/0.4)]"
    >
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.top} />
          <stop offset="0.18" stopColor={c.bottom} stopOpacity="0.92" />
          <stop offset="1" stopColor={c.bottom} />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.back} />
          <stop offset="1" stopColor={c.back} stopOpacity="0.85" />
        </linearGradient>
      </defs>
      <path
        d="M4 12a6 6 0 0 1 6-6h22.5a5 5 0 0 1 3.6 1.5L41 13h49a6 6 0 0 1 6 6v49a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6Z"
        fill={`url(#${id}b)`}
      />
      <rect x="4" y="19" width="92" height="57" rx="6" fill={`url(#${id}f)`} />
      <rect x="4.5" y="19.5" width="91" height="56" rx="5.5" fill="none" stroke="#fff" strokeOpacity="0.35" />
      {glyph && (
        <g
          transform="translate(50 49)"
          fill="none"
          stroke={c.glyph}
          strokeOpacity="0.75"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {glyph}
        </g>
      )}
    </svg>
  );
}

/** Pictogrammes en relief (centrés sur 0,0, ~30 px). */
export const GLYPHS = {
  code: <path d="m-7-9-9 9 9 9M7-9l9 9-9 9M3-13l-6 26" />,
  pen: <path d="m-10 11 3-9L6-11a3 3 0 0 1 4 4L-3 6l-9 3Zm13-19 4 4" />,
  mail: (
    <>
      <rect x="-14" y="-10" width="28" height="20" rx="3" />
      <path d="m-13-8 13 10 13-10" />
    </>
  ),
  gamepad: (
    <>
      <path d="M-9-7h18a7 7 0 0 1 7 7v2a6 6 0 0 1-10 4l-2-2h-10l-2 2a6 6 0 0 1-10-4v-2a7 7 0 0 1 7-7Z" />
      <path d="M-9-2v6M-12 1h6" />
      <circle cx="7" cy="-1" r="1" />
      <circle cx="10" cy="3" r="1" />
    </>
  ),
  gear: (
    <>
      <circle r="5" />
      <path d="M0-14v5M0 9v5M-14 0h5M9 0h5M-10-10l3.5 3.5M6.5 6.5 10 10M-10 10l3.5-3.5M6.5-6.5 10-10" />
    </>
  ),
  user: (
    <>
      <circle cy="-5" r="6" />
      <path d="M-11 12a11 9 0 0 1 22 0" />
    </>
  ),
};

/** Aperçu de document (page blanche avec coin plié). */
export function DocumentIcon({ size = 64, children }: { size?: number; children?: ReactNode }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg
      width={size * 0.8}
      height={size}
      viewBox="0 0 80 100"
      aria-hidden="true"
      className="drop-shadow-[0_3px_5px_rgb(0_0_0/0.4)]"
    >
      <defs>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e9edf3" />
        </linearGradient>
      </defs>
      <path d="M10 4h44l20 20v68a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4Z" fill={`url(#${id}p)`} />
      <path d="M54 4v16a4 4 0 0 0 4 4h16" fill="#d5dbe4" />
      {children}
    </svg>
  );
}
