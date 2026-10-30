import { CanvasScene, type SceneFrame } from "./CanvasScene";
import { drawStars } from "./sceneUtils";
import type { SceneProps } from "./types";

/** Rubans d'aurore : couleur, hauteur de base, amplitude, vitesse. */
const RIBBONS = [
  { color: [72, 255, 170], y: 0.34, height: 0.26, amp: 0.05, speed: 0.11, phase: 0 },
  { color: [60, 220, 255], y: 0.27, height: 0.2, amp: 0.04, speed: 0.08, phase: 2.1 },
  { color: [190, 110, 255], y: 0.22, height: 0.16, amp: 0.035, speed: 0.06, phase: 4.2 },
] as const;

function drawAurora({ ctx, width: w, height: h, time: t }: SceneFrame) {
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, w, h);
  ctx.globalCompositeOperation = "lighter";
  const step = Math.max(2, Math.round(w / 90));
  for (const ribbon of RIBBONS) {
    const [r, g, b] = ribbon.color;
    const base = ribbon.y * h;
    const top = base - ribbon.height * h;
    const gradient = ctx.createLinearGradient(0, top - 0.05 * h, 0, base + 0.04 * h);
    gradient.addColorStop(0, `rgba(${r},${g},${b},0)`);
    gradient.addColorStop(0.55, `rgba(${r},${g},${b},0.16)`);
    gradient.addColorStop(0.88, `rgba(${r},${g},${b},0.55)`);
    gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = gradient;
    // Rideau : bord inférieur ondulant, hauteur variable (plis de l'aurore).
    ctx.beginPath();
    const lower: number[] = [];
    for (let x = 0; x <= w + step; x += step) {
      const u = x / w;
      const y =
        base +
        Math.sin(u * 5.2 + t * ribbon.speed * 3 + ribbon.phase) * ribbon.amp * h +
        Math.sin(u * 13.7 - t * ribbon.speed * 5 + ribbon.phase * 1.3) * ribbon.amp * 0.35 * h;
      lower.push(y);
      const fold = 0.65 + 0.35 * Math.sin(u * 21 + t * ribbon.speed * 7 + ribbon.phase);
      const crest = y - ribbon.height * h * fold;
      if (x === 0) ctx.moveTo(x, crest);
      else ctx.lineTo(x, crest);
    }
    for (let i = lower.length - 1; i >= 0; i -= 1) ctx.lineTo(i * step, lower[i]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
}

/** « Aurore boréale » : ciel polaire, rideaux lumineux qui ondulent lentement, montagnes et lac. */
export default function AuroraScene({ animated }: SceneProps) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[linear-gradient(180deg,#01040d_0%,#04122a_45%,#0a2a3d_72%,#061723_100%)]">
      <CanvasScene animated={false} draw={({ ctx, width, height }) => drawStars(ctx, width, height, { maxY: 0.7 })} />
      <CanvasScene animated={animated} draw={drawAurora} resolution={0.3} fps={30} className="opacity-90" />
      {/* Montagnes et lac (vectoriels : nets à toute taille) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1600 400"
        preserveAspectRatio="none"
        className="absolute inset-x-0 bottom-0 h-[42%] w-full"
      >
        <defs>
          <linearGradient id="aurora-lake" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#0d3b45" />
            <stop offset="1" stopColor="#020a10" />
          </linearGradient>
        </defs>
        <path
          d="M0 170 L120 120 L210 150 L330 70 L430 140 L520 110 L640 160 L760 60 L880 150 L990 100 L1110 150 L1230 80 L1350 140 L1470 100 L1600 150 L1600 230 L0 230 Z"
          fill="#07121c"
        />
        <path
          d="M0 200 L160 160 L300 190 L420 150 L560 195 L700 160 L860 200 L1000 165 L1160 205 L1300 170 L1450 200 L1600 175 L1600 240 L0 240 Z"
          fill="#040b12"
        />
        <rect x="0" y="236" width="1600" height="164" fill="url(#aurora-lake)" />
        <rect x="0" y="236" width="1600" height="2" fill="#5affc0" opacity="0.18" />
      </svg>
    </div>
  );
}
