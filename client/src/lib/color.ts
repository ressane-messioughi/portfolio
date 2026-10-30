/** Petits calculs de contraste WCAG (sans dépendance). Couleurs en "#rrggbb". */
export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

/** `a` dans la proportion `t`, `b` pour le reste. */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [0, 1, 2].map((i) => a[i] * t + b[i] * (1 - t)) as Rgb;
}

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Rapproche `color` de `toward` (blanc ou noir) jusqu'à atteindre `ratio` sur `background`. */
export function ensureContrast(color: Rgb, background: Rgb, toward: Rgb, ratio: number): Rgb {
  for (let t = 1; t >= 0; t -= 0.04) {
    const candidate = mix(color, toward, t);
    if (contrast(candidate, background) >= ratio) return candidate;
  }
  return toward;
}
