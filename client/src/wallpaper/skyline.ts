// Génération et dessin procédural de la ville vue depuis la tour (canvas 2D, aucune image).
// Tout est déterministe (graine fixe) : la ville est identique à chaque visite.

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Win = { x: number; y: number; w: number; h: number; lit: boolean; warm: boolean };

type Building = {
  x: number;
  w: number;
  top: number;
  base: number;
  windows: Win[];
  tank: boolean;
  antenna: number; // hauteur de l'antenne en px (0 = aucune)
  crown: boolean; // couronne lumineuse au sommet
};

export type Beacon = { x: number; y: number; delay: number };

export type LayerSpec = {
  seed: number;
  /** Fractions de la hauteur : sommet le plus haut / le plus bas, et base. */
  topMin: number;
  topMax: number;
  base: number;
  /** Probabilité d'une tour nettement plus haute, et son sommet (fraction). */
  towerChance: number;
  towerTop: number;
  /** Largeur des immeubles en px à 1440 px de large (mise à l'échelle). */
  widthMin: number;
  widthMax: number;
  body: [string, string]; // dégradé haut → bas
  edge: string; // arête éclairée par la lune
  window: { w: number; h: number; gapX: number; gapY: number; pad: number };
  litRatio: number;
  warmRatio: number;
  unlit: string;
  beaconChance: number;
  crownChance: number;
};

export type Layer = { spec: LayerSpec; buildings: Building[]; beacons: Beacon[]; width: number; height: number };

const WARM = ["#ffd98a", "#ffcf7a", "#ffe6b0", "#f9b867"];
const COOL = ["#9fdcff", "#bfe9ff", "#7cc4f5"];

export function buildLayer(spec: LayerSpec, width: number, height: number): Layer {
  const rng = mulberry32(spec.seed);
  const scale = Math.min(Math.max(width / 1440, 0.55), 1.6);
  const buildings: Building[] = [];
  const beacons: Beacon[] = [];
  const base = height * spec.base;
  let x = -Math.round(rng() * spec.widthMin * scale);

  while (x < width) {
    const w = Math.round((spec.widthMin + rng() * (spec.widthMax - spec.widthMin)) * scale);
    const tower = rng() < spec.towerChance;
    const topFraction = tower
      ? spec.towerTop + rng() * (spec.topMin - spec.towerTop) * 0.5
      : spec.topMin + rng() * (spec.topMax - spec.topMin);
    const top = Math.round(height * topFraction);
    const win = spec.window;
    const ww = Math.max(1, Math.round(win.w * scale));
    const wh = Math.max(1, Math.round(win.h * scale));
    const gx = Math.max(1, Math.round(win.gapX * scale));
    const gy = Math.max(1, Math.round(win.gapY * scale));
    const pad = Math.round(win.pad * scale);
    const cols = Math.max(0, Math.floor((w - pad * 2 + gx) / (ww + gx)));
    const offsetX = Math.round((w - (cols * (ww + gx) - gx)) / 2);
    const windows: Win[] = [];
    // Des « bandes » d'étages éteints rendent la ville plus crédible.
    const floorBias = rng();
    for (let y = top + pad + 2; y + wh < base - 2; y += wh + gy) {
      const floorLit = rng() < 0.15 + floorBias * 0.85;
      for (let c = 0; c < cols; c++) {
        windows.push({
          x: x + offsetX + c * (ww + gx),
          y,
          w: ww,
          h: wh,
          lit: floorLit && rng() < spec.litRatio,
          warm: rng() < spec.warmRatio,
        });
      }
    }
    const antenna = rng() < spec.beaconChance ? Math.round((10 + rng() * 34) * scale) : 0;
    const building: Building = {
      x,
      w,
      top,
      base,
      windows,
      tank: !antenna && rng() < 0.35 && w > 30 * scale,
      antenna,
      crown: rng() < spec.crownChance,
    };
    if (antenna) beacons.push({ x: x + w / 2, y: top - antenna, delay: rng() * 2.4 });
    buildings.push(building);
    x += w + Math.round((rng() < 0.3 ? rng() * 14 : -rng() * 8) * scale);
  }
  return { spec, buildings, beacons, width, height };
}

/** Dessine la couche entière (appelé au redimensionnement et lors du scintillement des fenêtres). */
export function drawLayer(ctx: CanvasRenderingContext2D, layer: Layer, moonX: number): void {
  const { spec, buildings, width, height } = layer;
  ctx.clearRect(0, 0, width, height);
  for (const b of buildings) {
    const gradient = ctx.createLinearGradient(0, b.top, 0, b.base);
    gradient.addColorStop(0, spec.body[0]);
    gradient.addColorStop(1, spec.body[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(b.x, b.top, b.w, b.base - b.top);

    // Arête tournée vers la lune.
    ctx.fillStyle = spec.edge;
    const lit = b.x + b.w / 2 < moonX ? b.x + b.w - 1.5 : b.x;
    ctx.fillRect(lit, b.top, 1.5, b.base - b.top);
    ctx.fillRect(b.x, b.top, b.w, 1);

    if (b.tank) {
      const tw = Math.max(6, b.w * 0.22);
      ctx.fillStyle = spec.body[0];
      ctx.fillRect(b.x + b.w * 0.6, b.top - tw * 0.8, tw, tw * 0.8);
      ctx.fillRect(b.x + b.w * 0.6 + tw * 0.15, b.top - tw * 0.8 - 2, tw * 0.7, 2);
    }
    if (b.antenna) {
      ctx.fillStyle = spec.body[0];
      ctx.fillRect(b.x + b.w / 2 - 1, b.top - b.antenna, 2, b.antenna);
      ctx.fillRect(b.x + b.w * 0.3, b.top - 4, b.w * 0.4, 4);
    }
    if (b.crown) {
      const glow = ctx.createLinearGradient(0, b.top, 0, b.top + 18);
      glow.addColorStop(0, "rgb(125 211 252 / 0.55)");
      glow.addColorStop(1, "rgb(125 211 252 / 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(b.x, b.top, b.w, 18);
    }

    for (const w of b.windows) {
      if (w.lit) {
        const palette = w.warm ? WARM : COOL;
        const color = palette[Math.abs(Math.floor(w.x * 7 + w.y * 13)) % palette.length];
        if (w.w >= 4) {
          // Halo discret autour des grandes fenêtres (plan proche).
          ctx.fillStyle = color;
          ctx.globalAlpha = 0.12;
          ctx.fillRect(w.x - 2, w.y - 2, w.w + 4, w.h + 4);
        }
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.95;
      } else {
        ctx.fillStyle = spec.unlit;
        ctx.globalAlpha = 1;
      }
      ctx.fillRect(w.x, w.y, w.w, w.h);
    }
    ctx.globalAlpha = 1;
  }
}

/** Allume / éteint quelques fenêtres au hasard (vie nocturne). */
export function flickerWindows(layer: Layer, rng: Rng, count: number): void {
  const { buildings } = layer;
  if (!buildings.length) return;
  for (let i = 0; i < count; i++) {
    const b = buildings[Math.floor(rng() * buildings.length)];
    if (!b.windows.length) continue;
    const w = b.windows[Math.floor(rng() * b.windows.length)];
    w.lit = rng() < layer.spec.litRatio + 0.1 ? !w.lit : false;
  }
}

/* ─── Couches : lointaine (de l'autre côté de la baie), moyenne, proche (vue plongeante) ─── */

export const LAYERS: Record<"far" | "mid" | "near", LayerSpec> = {
  far: {
    seed: 11,
    topMin: 0.5,
    topMax: 0.585,
    base: 0.61,
    towerChance: 0.12,
    towerTop: 0.42,
    widthMin: 16,
    widthMax: 46,
    body: ["#1d4766", "#173a55"],
    edge: "rgb(160 220 255 / 0.25)",
    window: { w: 1.6, h: 1.6, gapX: 3, gapY: 3.5, pad: 3 },
    litRatio: 0.32,
    warmRatio: 0.5,
    unlit: "rgb(10 30 48 / 0.35)",
    beaconChance: 0.08,
    crownChance: 0.06,
  },
  mid: {
    seed: 27,
    topMin: 0.62,
    topMax: 0.73,
    base: 1,
    towerChance: 0.16,
    towerTop: 0.5,
    widthMin: 34,
    widthMax: 92,
    body: ["#123049", "#081626"],
    edge: "rgb(160 220 255 / 0.35)",
    window: { w: 3, h: 4, gapX: 4, gapY: 5, pad: 5 },
    litRatio: 0.4,
    warmRatio: 0.72,
    unlit: "rgb(8 22 38 / 0.9)",
    beaconChance: 0.18,
    crownChance: 0.1,
  },
  near: {
    seed: 53,
    topMin: 0.77,
    topMax: 0.88,
    base: 1,
    towerChance: 0.14,
    towerTop: 0.69,
    widthMin: 70,
    widthMax: 170,
    body: ["#0b1d2f", "#040b14"],
    edge: "rgb(170 225 255 / 0.4)",
    window: { w: 6, h: 8, gapX: 6, gapY: 8, pad: 9 },
    litRatio: 0.38,
    warmRatio: 0.8,
    unlit: "rgb(6 16 28 / 0.95)",
    beaconChance: 0.22,
    crownChance: 0.05,
  },
};
