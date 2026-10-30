import { CanvasScene, type SceneFrame } from "./CanvasScene";
import { drawStars, seeded } from "./sceneUtils";
import type { SceneProps } from "./types";

const HORIZON = 0.6;
const MOON_X = 0.68;
const MOON_Y = 0.24;

type Glint = { row: number; x: number; length: number; speed: number; phase: number };
let glints: Glint[] = [];

function setupOcean(width: number) {
  const random = seeded(42);
  const rows = 46;
  glints = [];
  for (let row = 0; row < rows; row += 1) {
    const perRow = 10 + Math.round(row * 0.8);
    for (let i = 0; i < perRow; i += 1) {
      glints.push({
        row,
        x: random(),
        length: (0.004 + random() * 0.012) * (1 + row * 0.06) * width,
        speed: (0.004 + random() * 0.01) * (random() < 0.5 ? -1 : 1),
        phase: random() * Math.PI * 2,
      });
    }
  }
}

function drawOcean({ ctx, width: w, height: h, time: t }: SceneFrame) {
  ctx.clearRect(0, 0, w, h);
  const horizon = HORIZON * h;
  const moonX = MOON_X * w;
  const rows = 46;

  // Lune et halo
  const halo = ctx.createRadialGradient(moonX, MOON_Y * h, 0, moonX, MOON_Y * h, h * 0.32);
  halo.addColorStop(0, "rgba(200,225,255,0.35)");
  halo.addColorStop(1, "rgba(200,225,255,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, horizon);
  ctx.fillStyle = "#f4f8ff";
  ctx.beginPath();
  ctx.arc(moonX, MOON_Y * h, h * 0.045, 0, Math.PI * 2);
  ctx.fill();

  // Mer : reflets qui scintillent, plus nombreux et brillants dans l'axe de la lune
  for (const glint of glints) {
    const depth = (glint.row + 1) / rows; // 0 = horizon, 1 = premier plan
    const y = horizon + Math.pow(depth, 1.8) * (h - horizon) + Math.sin(t * 0.8 + glint.phase) * depth * 2;
    let x = ((glint.x + t * glint.speed) % 1) * w;
    if (x < 0) x += w;
    const toMoon = Math.abs(x - moonX) / w;
    const column = Math.max(0, 1 - toMoon / (0.04 + depth * 0.2));
    const twinkle = 0.5 + 0.5 * Math.sin(t * 2.2 + glint.phase * 3);
    const alpha = (0.08 + column * 0.9) * twinkle * (0.4 + depth * 0.6);
    if (alpha < 0.02) continue;
    ctx.fillStyle = column > 0.2 ? `rgba(225,238,255,${alpha})` : `rgba(120,170,220,${alpha})`;
    ctx.fillRect(x - glint.length / 2, y, glint.length, Math.max(1, depth * 2.2));
  }
}

/** « Océan nocturne » : pleine lune sur la mer, reflets qui ondulent et scintillent. */
export default function OceanNightScene({ animated }: SceneProps) {
  return (
    <div className="absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(180deg,#030816 0%,#0a1a3a ${HORIZON * 70}%,#1d3a66 ${HORIZON * 100}%,#081a33 ${
            HORIZON * 100
          }%,#04101f 78%,#02070f 100%)`,
        }}
      />
      <CanvasScene
        animated={false}
        draw={({ ctx, width, height }) => drawStars(ctx, width, height, { seed: 11, maxY: HORIZON * 0.95 })}
      />
      <CanvasScene animated={animated} draw={drawOcean} setup={setupOcean} resolution={0.6} fps={30} />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 h-px bg-[#9cc3ff]/25"
        style={{ top: `${HORIZON * 100}%` }}
      />
    </div>
  );
}
