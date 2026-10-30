import { CanvasScene, type SceneFrame } from "./CanvasScene";
import { seeded } from "./sceneUtils";
import type { SceneProps } from "./types";

type Droplet = { x: number; y: number; r: number };
type Runner = { x: number; y: number; r: number; speed: number; wobble: number; trail: Droplet[]; pause: number };

let droplets: Droplet[] = [];
let runners: Runner[] = [];
let random = seeded(9);

function newRunner(width: number, height: number, anywhere: boolean): Runner {
  const r = (2.2 + random() * 3.2) * (width / 1400 + 0.5);
  return {
    x: random() * width,
    y: anywhere ? random() * height : -10 - random() * height * 0.3,
    r,
    speed: (40 + random() * 90) * (height / 900),
    wobble: random() * Math.PI * 2,
    trail: [],
    pause: random() * 2,
  };
}

function setupRain(width: number, height: number) {
  random = seeded(9);
  const scale = width / 1400 + 0.5;
  droplets = Array.from({ length: Math.round((width * height) / 3000) }, () => ({
    x: random() * width,
    y: random() * height,
    r: (0.9 + Math.pow(random(), 2.5) * 3.4) * scale,
  }));
  runners = Array.from({ length: Math.max(10, Math.round(width / 70)) }, () => newRunner(width, height, true));
}

/** Goutte : lentille sombre en bas, reflet clair en haut (rendu « verre »). */
function drop(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(6,10,22,0.5)";
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.12, r, r * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(225,238,255,0.3)";
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.86, r * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.35, Math.max(0.5, r * 0.22), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

function drawRain({ ctx, width: w, height: h, time: t, delta }: SceneFrame) {
  ctx.clearRect(0, 0, w, h);
  for (const d of droplets) drop(ctx, d.x, d.y, d.r);
  for (let i = 0; i < runners.length; i += 1) {
    const runner = runners[i];
    if (runner.pause > 0) runner.pause -= delta;
    else {
      runner.y += runner.speed * delta * (0.6 + 0.4 * Math.sin(t * 3 + runner.wobble));
      runner.x += Math.sin(t * 1.3 + runner.wobble) * 0.25;
      if (random() < 0.25)
        runner.trail.push({
          x: runner.x + (random() - 0.5) * runner.r,
          y: runner.y - runner.r,
          r: runner.r * (0.25 + random() * 0.25),
        });
      if (runner.trail.length > 40) runner.trail.shift();
      if (random() < 0.004) runner.pause = 0.2 + random() * 0.8;
    }
    runner.trail.forEach((d, index) => drop(ctx, d.x, d.y, d.r, (index + 1) / runner.trail.length));
    // Corps allongé de la goutte qui coule
    drop(ctx, runner.x, runner.y, runner.r);
    if (runner.y - runner.r * 6 > h) runners[i] = newRunner(w, h, false);
  }
}

/** « Pluie sur la vitre » : lumières de ville floues derrière une vitre où ruissellent des gouttes. */
export default function RainGlassScene({ animated }: SceneProps) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#0b1020]">
      <div
        aria-hidden="true"
        className="absolute -inset-[5%] blur-[18px]"
        style={{
          background: [
            "radial-gradient(6% 9% at 18% 62%, rgb(255 170 80 / 0.85), transparent 70%)",
            "radial-gradient(5% 8% at 27% 70%, rgb(255 90 90 / 0.7), transparent 70%)",
            "radial-gradient(7% 10% at 46% 58%, rgb(255 210 120 / 0.65), transparent 70%)",
            "radial-gradient(5% 8% at 58% 72%, rgb(90 170 255 / 0.75), transparent 70%)",
            "radial-gradient(8% 11% at 71% 60%, rgb(255 140 60 / 0.6), transparent 70%)",
            "radial-gradient(4% 7% at 83% 68%, rgb(170 120 255 / 0.65), transparent 70%)",
            "radial-gradient(6% 9% at 92% 56%, rgb(255 200 140 / 0.6), transparent 70%)",
            "radial-gradient(5% 7% at 8% 74%, rgb(80 200 255 / 0.6), transparent 70%)",
            "radial-gradient(60% 35% at 50% 75%, rgb(255 140 70 / 0.22), transparent 75%)",
            "linear-gradient(180deg, #070b18 0%, #121a33 50%, #1d1a2e 75%, #0c0d18 100%)",
          ].join(","),
        }}
      />
      <CanvasScene animated={animated} draw={drawRain} setup={setupRain} resolution={0.8} fps={30} />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgb(0_0_0/0.45))]"
      />
    </div>
  );
}
