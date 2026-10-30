import { useEffect, useRef } from "react";
import type { TerminalEffect } from "@/api/types";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useEffectStore } from "./store";

const LABELS: Record<TerminalEffect, string> = {
  confetti: "Confettis",
  matrix: "Pluie de code",
  shake: "Secousse",
  invert: "Couleurs inversées",
  rainbow: "Arc-en-ciel",
  crt: "Écran cathodique",
  party: "Fête",
};

const CONFETTI_COLORS = ["#ff453a", "#ff9f0a", "#ffd60a", "#30d158", "#30b0c7", "#ff9500", "#bf5af2", "#ff375f"];

/** Confettis en canvas (gravité, rotation), tirés depuis le haut de l'écran. */
function runConfetti(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = (canvas.width = window.innerWidth);
  const h = (canvas.height = window.innerHeight);
  const pieces = Array.from({ length: 180 }, () => ({
    x: Math.random() * w,
    y: -20 - Math.random() * h * 0.5,
    vx: (Math.random() - 0.5) * 3,
    vy: 2 + Math.random() * 3,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.3,
    size: 6 + Math.random() * 6,
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
  }));
  const frame = () => {
    if (signal.aborted) return;
    ctx.clearRect(0, 0, w, h);
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.04;
      p.r += p.vr;
      if (p.y > h + 20) {
        p.y = -20;
        p.vy = 2 + Math.random() * 2;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Pluie de caractères verte façon « Matrix » (dessin original). */
function runMatrix(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = (canvas.width = window.innerWidth);
  const h = (canvas.height = window.innerHeight);
  const size = 16;
  const columns = Math.ceil(w / size);
  const drops = Array.from({ length: columns }, () => Math.random() * -50);
  const glyphs = "アイウエオカキクケコサシスセソ0123456789ABCDEFRESSANE<>/{}";
  let last = 0;
  const frame = (time: number) => {
    if (signal.aborted) return;
    if (time - last > 45) {
      last = time;
      ctx.fillStyle = "rgba(0, 0, 0, 0.08)";
      ctx.fillRect(0, 0, w, h);
      ctx.font = `${size}px ui-monospace, Menlo, monospace`;
      drops.forEach((drop, i) => {
        ctx.fillStyle = Math.random() > 0.96 ? "#d1ffd6" : "#2fd16b";
        ctx.fillText(glyphs[Math.floor(Math.random() * glyphs.length)], i * size, drop * size);
        drops[i] = drop * size > h && Math.random() > 0.97 ? 0 : drop + 1;
      });
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Classes posées sur <html> pour les effets qui transforment toute la page (CSS dans styles/index.css). */
const ROOT_CLASS: Partial<Record<TerminalEffect, string>> = {
  shake: "fx-shake",
  invert: "fx-invert",
  rainbow: "fx-rainbow",
  party: "fx-rainbow",
};

/**
 * Superposition plein écran des effets du Terminal : non bloquante (pointer-events none), annoncée aux lecteurs
 * d'écran, arrêtée par Échap. En reduced-motion, l'effet est remplacé par un court fondu coloré.
 */
export function EffectOverlay() {
  const current = useEffectStore((s) => s.current);
  const stop = useEffectStore((s) => s.stop);
  const reduced = usePrefersReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!current) return;
    const duration = reduced ? Math.min(current.durationMs, 900) : current.durationMs;
    const controller = new AbortController();
    const rootClass = reduced ? (current.effect === "invert" ? "fx-invert" : undefined) : ROOT_CLASS[current.effect];
    if (rootClass) document.documentElement.classList.add(rootClass);
    const canvas = canvasRef.current;
    if (canvas && !reduced) {
      if (current.effect === "confetti" || current.effect === "party") runConfetti(canvas, controller.signal);
      if (current.effect === "matrix") runMatrix(canvas, controller.signal);
    }
    const timer = window.setTimeout(stop, duration);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") stop();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      if (rootClass) document.documentElement.classList.remove(rootClass);
    };
  }, [current, reduced, stop]);

  if (!current) return null;
  return (
    <div
      className="pointer-events-none fixed inset-0 z-[9998]"
      data-testid="effect-overlay"
      data-effect={current.effect}
      data-reduced={reduced ? "true" : undefined}
      key={current.key}
    >
      <p className="sr-only" role="status">
        Effet : {LABELS[current.effect]}
      </p>
      {reduced ? (
        <div className="fx-fade absolute inset-0 bg-white/20" />
      ) : (
        <>
          {(current.effect === "confetti" || current.effect === "party" || current.effect === "matrix") && (
            <canvas
              ref={canvasRef}
              className={current.effect === "matrix" ? "absolute inset-0 bg-black/60" : "absolute inset-0"}
            />
          )}
          {current.effect === "crt" && <div className="fx-crt absolute inset-0" />}
        </>
      )}
    </div>
  );
}
