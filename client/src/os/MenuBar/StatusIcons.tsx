// Icônes d'état de la barre de menus (dessinées à la main, monochromes comme sous macOS).

export function WifiGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.75} viewBox="0 0 20 15" aria-hidden="true" fill="currentColor">
      <path d="M10 2.2c3.1 0 5.9 1.2 8 3.2l1.3-1.4C16.9 1.6 13.6.2 10 .2S3.1 1.6.7 4l1.3 1.4c2.1-2 4.9-3.2 8-3.2Z" />
      <path d="M10 6.2c2 0 3.8.8 5.2 2l1.4-1.4C14.8 5.2 12.5 4.2 10 4.2s-4.8 1-6.6 2.6l1.4 1.4c1.4-1.2 3.2-2 5.2-2Z" />
      <path d="M10 10.2c.9 0 1.7.3 2.4.9l1.4-1.4c-1-.9-2.3-1.5-3.8-1.5s-2.8.6-3.8 1.5l1.4 1.4c.7-.6 1.5-.9 2.4-.9Z" />
      <path d="m10 14.6 1.9-1.9a2.7 2.7 0 0 0-3.8 0L10 14.6Z" />
    </svg>
  );
}

export function BatteryGlyph({ level = 0.82, charging = true }: { level?: number; charging?: boolean }) {
  const width = Math.max(2, Math.round(19 * level));
  return (
    <svg width={27} height={13} viewBox="0 0 27 13" aria-hidden="true">
      <rect
        x="0.75"
        y="0.75"
        width="22.5"
        height="11.5"
        rx="3.2"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.45"
        strokeWidth="1.1"
      />
      <rect x="2.5" y="2.5" width={width} height="8" rx="1.7" fill="currentColor" />
      <path d="M24.6 4.4v4.2c.8-.2 1.4-1 1.4-2.1s-.6-1.9-1.4-2.1Z" fill="currentColor" fillOpacity="0.5" />
      {charging && (
        <path
          d="m12.6 1.4-4.4 6h3.1l-.9 4.2 4.4-6h-3.1l.9-4.2Z"
          fill="currentColor"
          stroke="rgb(0 0 0 / 0.55)"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function SearchGlyph({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    >
      <circle cx="6.8" cy="6.8" r="5" />
      <path d="m10.6 10.6 4 4" />
    </svg>
  );
}

/** Centre de contrôle : deux interrupteurs empilés. */
export function ControlCenterGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <rect x="0.9" y="1.4" width="14.2" height="5.6" rx="2.8" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <circle cx="12.3" cy="4.2" r="1.7" fill="currentColor" />
      <rect x="0.9" y="9" width="14.2" height="5.6" rx="2.8" fill="currentColor" />
      <circle cx="3.7" cy="11.8" r="1.7" fill="#000" fillOpacity="0.55" />
    </svg>
  );
}
