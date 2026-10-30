import { CanvasScene, type SceneFrame } from "./CanvasScene";
import { drawStars, seeded } from "./sceneUtils";
import type { SceneProps } from "./types";

type Star = { radius: number; angle: number; speed: number; size: number; color: string; alpha: number };
let stars: Star[] = [];
const ARMS = 3;

function setupGalaxy(width: number, height: number) {
  const random = seeded(2026);
  const maxRadius = Math.hypot(width, height) * 0.42;
  const count = Math.min(5200, Math.round((width * height) / 220));
  stars = [];
  for (let i = 0; i < count; i += 1) {
    const r = (0.02 + Math.pow(random(), 1.25) * 0.98) * maxRadius;
    const arm = Math.floor(random() * ARMS);
    // Bras spiraux : angle lié au rayon, dispersion qui croît vers l'extérieur.
    // Dispersion quasi gaussienne (somme de trois tirages) : bras épais et diffus, pas des traits.
    const spread = (random() + random() + random() - 1.5) * (0.5 + (r / maxRadius) * 1.1);
    const angle = (arm / ARMS) * Math.PI * 2 + (r / maxRadius) * 5.2 + spread;
    const near = r / maxRadius;
    const color =
      near < 0.12
        ? "#fff3d6"
        : near < 0.35
          ? random() < 0.5
            ? "#ffd9f0"
            : "#e4dcff"
          : random() < 0.6
            ? "#a9c8ff"
            : "#c9a6ff";
    stars.push({
      radius: r,
      angle,
      speed: 0.018 / Math.sqrt(0.08 + near),
      size: random() < 0.94 ? 1 + random() * 0.9 : 2 + random() * 1.4,
      color,
      alpha: 0.25 + random() * 0.55,
    });
  }
}

function drawGalaxy({ ctx, width: w, height: h, time: t }: SceneFrame) {
  ctx.clearRect(0, 0, w, h);
  const cx = w * 0.52;
  const cy = h * 0.5;
  const tilt = 0.48;
  const rotation = -0.35;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.34);
  core.addColorStop(0, "rgba(255,236,205,0.7)");
  core.addColorStop(0.12, "rgba(255,214,180,0.3)");
  core.addColorStop(0.35, "rgba(214,160,255,0.16)");
  core.addColorStop(1, "rgba(120,90,255,0)");
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "lighter";
  for (const star of stars) {
    const a = star.angle + t * star.speed;
    const x0 = Math.cos(a) * star.radius;
    const y0 = Math.sin(a) * star.radius * tilt;
    const x = cx + x0 * cos - y0 * sin;
    const y = cy + x0 * sin + y0 * cos;
    if (x < -4 || x > w + 4 || y < -4 || y > h + 4) continue;
    ctx.globalAlpha = star.alpha;
    ctx.fillStyle = star.color;
    ctx.fillRect(x, y, star.size, star.size);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

/** « Galaxie » : spirale d'étoiles en lente rotation, nébuleuses colorées en fond. */
export default function GalaxyScene({ animated }: SceneProps) {
  return (
    <div
      className="absolute inset-0 overflow-hidden"
      style={{
        background: [
          "radial-gradient(45% 40% at 30% 30%, rgb(91 33 182 / 0.35), transparent 70%)",
          "radial-gradient(40% 45% at 75% 70%, rgb(14 116 144 / 0.32), transparent 70%)",
          "radial-gradient(35% 30% at 70% 20%, rgb(190 24 93 / 0.22), transparent 70%)",
          "#03020c",
        ].join(","),
      }}
    >
      <CanvasScene animated={false} draw={({ ctx, width, height }) => drawStars(ctx, width, height, { seed: 3 })} />
      <CanvasScene animated={animated} draw={drawGalaxy} setup={setupGalaxy} resolution={0.75} fps={30} />
    </div>
  );
}
