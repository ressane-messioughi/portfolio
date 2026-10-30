import { CanvasScene, type SceneFrame } from "./CanvasScene";
import type { SceneProps } from "./types";

type Blob = { color: string; x: number; y: number; ax: number; ay: number; sx: number; sy: number; radius: number };

/** Palettes originales (aucune reprise de fond d'écran existant). */
const FLUID_PALETTES = {
  dusk: {
    base: "#1b0f3b",
    blobs: [
      { color: "255,122,89", x: 0.25, y: 0.7, ax: 0.18, ay: 0.12, sx: 0.07, sy: 0.05, radius: 0.65 },
      { color: "255,64,129", x: 0.7, y: 0.35, ax: 0.2, ay: 0.15, sx: 0.05, sy: 0.08, radius: 0.6 },
      { color: "124,77,255", x: 0.45, y: 0.15, ax: 0.25, ay: 0.1, sx: 0.06, sy: 0.04, radius: 0.7 },
      { color: "255,193,94", x: 0.85, y: 0.85, ax: 0.12, ay: 0.14, sx: 0.08, sy: 0.06, radius: 0.5 },
      { color: "41,121,255", x: 0.1, y: 0.2, ax: 0.15, ay: 0.2, sx: 0.04, sy: 0.07, radius: 0.55 },
    ],
  },
  lagoon: {
    base: "#03213a",
    blobs: [
      { color: "0,200,180", x: 0.2, y: 0.75, ax: 0.2, ay: 0.12, sx: 0.06, sy: 0.05, radius: 0.65 },
      { color: "30,136,229", x: 0.72, y: 0.3, ax: 0.18, ay: 0.16, sx: 0.05, sy: 0.07, radius: 0.65 },
      { color: "120,220,255", x: 0.5, y: 0.1, ax: 0.22, ay: 0.1, sx: 0.07, sy: 0.05, radius: 0.55 },
      { color: "16,90,160", x: 0.88, y: 0.82, ax: 0.12, ay: 0.12, sx: 0.08, sy: 0.06, radius: 0.6 },
      { color: "160,255,210", x: 0.08, y: 0.25, ax: 0.12, ay: 0.18, sx: 0.05, sy: 0.08, radius: 0.45 },
    ],
  },
} satisfies Record<string, { base: string; blobs: Blob[] }>;

function makeDraw(palette: { base: string; blobs: Blob[] }) {
  return ({ ctx, width: w, height: h, time: t }: SceneFrame) => {
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, w, h);
    const size = Math.max(w, h);
    palette.blobs.forEach((blob, i) => {
      const x = (blob.x + Math.sin(t * blob.sx + i * 1.7) * blob.ax) * w;
      const y = (blob.y + Math.cos(t * blob.sy + i * 2.3) * blob.ay) * h;
      const r = blob.radius * size * (0.9 + 0.1 * Math.sin(t * 0.09 + i));
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
      gradient.addColorStop(0, `rgba(${blob.color},0.85)`);
      gradient.addColorStop(0.5, `rgba(${blob.color},0.32)`);
      gradient.addColorStop(1, `rgba(${blob.color},0)`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    });
  };
}

/**
 * Dégradés fluides : grandes taches de couleur qui dérivent très lentement. Rendu à 1/10 de la résolution :
 * l'agrandissement CSS donne des fondus parfaitement lisses pour un coût quasi nul.
 */
export function FluidGradientScene({ animated, palette }: SceneProps & { palette: keyof typeof FLUID_PALETTES }) {
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: FLUID_PALETTES[palette].base }}>
      <CanvasScene animated={animated} draw={makeDraw(FLUID_PALETTES[palette])} resolution={0.1} fps={24} />
      {/* Grain léger : évite les bandes de couleur sur les grands écrans */}
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.06] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}

export function FluidDuskScene(props: SceneProps) {
  return <FluidGradientScene {...props} palette="dusk" />;
}

export function FluidLagoonScene(props: SceneProps) {
  return <FluidGradientScene {...props} palette="lagoon" />;
}
