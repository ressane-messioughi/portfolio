import { useEffect, useRef, useState, type RefObject } from "react";
import { buildLayer, drawLayer, flickerWindows, LAYERS, mulberry32, type Beacon, type Layer } from "./skyline";

type Size = { w: number; h: number; dpr: number };

/** Taille CSS d'un élément (ResizeObserver, regroupé) + densité de pixels plafonnée. */
function useElementSize(ref: RefObject<HTMLElement | null>): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let timer = 0;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2);
      setSize((prev) =>
        prev && prev.w === Math.round(rect.width) && prev.h === Math.round(rect.height) && prev.dpr === dpr
          ? prev
          : { w: Math.round(rect.width), h: Math.round(rect.height), dpr },
      );
    };
    measure();
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 120);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [ref]);
  return size;
}

function prepareCanvas(canvas: HTMLCanvasElement, size: Size): CanvasRenderingContext2D | null {
  canvas.width = Math.round(size.w * size.dpr);
  canvas.height = Math.round(size.h * size.dpr);
  const ctx = canvas.getContext("2d");
  ctx?.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
  return ctx;
}

/** Une rangée d'immeubles (canvas) + feux d'obstacle clignotants (CSS). */
export function SkylineLayer({
  layerKey,
  moonX,
  animated,
}: {
  layerKey: keyof typeof LAYERS;
  /** Position horizontale de la lune (fraction de la largeur). */
  moonX: number;
  animated: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useElementSize(boxRef);
  const [beacons, setBeacons] = useState<Beacon[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || size.w === 0) return;
    const ctx = prepareCanvas(canvas, size);
    if (!ctx) return;
    const layer: Layer = buildLayer(LAYERS[layerKey], size.w, size.h);
    drawLayer(ctx, layer, size.w * moonX);
    setBeacons(layer.beacons);
    if (!animated) return;
    const rng = mulberry32(LAYERS[layerKey].seed * 7);
    const period = layerKey === "near" ? 1700 : layerKey === "mid" ? 1300 : 2100;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      flickerWindows(layer, rng, layerKey === "far" ? 10 : 4);
      drawLayer(ctx, layer, size.w * moonX);
    }, period);
    return () => window.clearInterval(timer);
  }, [size, layerKey, moonX, animated]);

  return (
    <div ref={boxRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {beacons.map((beacon, index) => (
        <span
          key={index}
          className="wp-beacon"
          style={{ left: beacon.x, top: beacon.y, animationDelay: `${beacon.delay}s` }}
        />
      ))}
    </div>
  );
}

type Star = { x: number; y: number; r: number; base: number; speed: number; phase: number };
type Meteor = { x: number; y: number; vx: number; vy: number; life: number };

/** Ciel étoilé scintillant + étoiles filantes occasionnelles. */
export function StarField({ animated, horizon }: { animated: boolean; horizon: number }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useElementSize(boxRef);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || size.w === 0) return;
    const ctx = prepareCanvas(canvas, size);
    if (!ctx) return;
    const rng = mulberry32(99);
    const skyHeight = size.h * horizon;
    const count = Math.round(Math.min(320, (size.w * skyHeight) / 3600));
    const stars: Star[] = Array.from({ length: count }, () => {
      const y = Math.pow(rng(), 1.4) * skyHeight; // plus dense en haut
      return {
        x: rng() * size.w,
        y,
        r: rng() < 0.08 ? 1.2 + rng() * 0.8 : 0.35 + rng() * 0.75,
        base: 0.35 + rng() * 0.6,
        speed: 0.6 + rng() * 2.2,
        phase: rng() * Math.PI * 2,
      };
    });
    let meteor: Meteor | null = null;
    let nextMeteor = performance.now() + 4000 + Math.random() * 6000;

    const draw = (time: number) => {
      ctx.clearRect(0, 0, size.w, size.h);
      const t = time / 1000;
      for (const s of stars) {
        const twinkle = animated ? 0.55 + 0.45 * Math.sin(t * s.speed + s.phase) : 1;
        ctx.globalAlpha = s.base * twinkle * (1 - (s.y / skyHeight) * 0.55);
        ctx.fillStyle = s.r > 1.1 ? "#e0f2fe" : "#ffffff";
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (meteor) {
        const tail = 90;
        const gradient = ctx.createLinearGradient(
          meteor.x,
          meteor.y,
          meteor.x - meteor.vx * tail,
          meteor.y - meteor.vy * tail,
        );
        gradient.addColorStop(0, `rgb(255 255 255 / ${Math.min(1, meteor.life)})`);
        gradient.addColorStop(1, "rgb(255 255 255 / 0)");
        ctx.globalAlpha = 1;
        ctx.strokeStyle = gradient;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(meteor.x, meteor.y);
        ctx.lineTo(meteor.x - meteor.vx * tail, meteor.y - meteor.vy * tail);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    if (!animated) {
      draw(0);
      return;
    }

    let frame = 0;
    let last = 0;
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      if (document.hidden || time - last < 33) return; // ~30 i/s suffisent
      last = time;
      if (!meteor && time > nextMeteor) {
        const angle = (Math.PI / 180) * (18 + Math.random() * 20);
        meteor = {
          x: size.w * (0.15 + Math.random() * 0.6),
          y: skyHeight * (0.05 + Math.random() * 0.3),
          vx: Math.cos(angle) * 0.9,
          vy: Math.sin(angle) * 0.9,
          life: 1.4,
        };
      }
      if (meteor) {
        meteor.x += meteor.vx * 16;
        meteor.y += meteor.vy * 16;
        meteor.life -= 0.04;
        if (meteor.life <= 0) {
          meteor = null;
          nextMeteor = time + 7000 + Math.random() * 9000;
        }
      }
      draw(time);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [size, animated, horizon]);

  return (
    <div ref={boxRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}

/**
 * Bancs de nuages illustrés (bord supérieur éclairé par la lune), dessinés une fois sur une bande
 * deux fois plus large que l'écran puis animés en CSS (translation en boucle).
 */
export function CloudBank({ moonX, moonY, band }: { moonX: number; moonY: number; band: [number, number] }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useElementSize(boxRef);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || size.w === 0) return;
    const tile = size.w;
    const ctx = prepareCanvas(canvas, { w: tile * 2, h: size.h, dpr: Math.min(size.dpr, 1.5) });
    if (!ctx) return;
    const rng = mulberry32(7 + Math.round(band[0] * 100));
    const scale = Math.min(Math.max(tile / 1440, 0.6), 1.5);
    const clouds = Array.from({ length: Math.round(7 + tile / 200) }, () => ({
      x: rng() * tile,
      y: size.h * (band[0] + rng() * (band[1] - band[0])),
      w: (90 + rng() * 220) * scale,
      h: (9 + rng() * 16) * scale,
      puffs: 6 + Math.floor(rng() * 8),
      seed: rng() * 1000,
    }));
    for (const offset of [0, tile]) {
      for (const c of clouds) {
        const local = mulberry32(Math.round(c.seed));
        const puffs = Array.from({ length: c.puffs }, (_, i) => {
          const t = c.puffs === 1 ? 0.5 : i / (c.puffs - 1);
          return {
            x: c.x + offset + (t - 0.5) * c.w,
            y: c.y - Math.sin(t * Math.PI) * c.h * (0.6 + local() * 0.6),
            r: (c.w / c.puffs) * (0.55 + Math.sin(t * Math.PI) * 0.75 + local() * 0.3),
          };
        });
        // Proximité de la lune → nuage plus clair.
        const dx = (c.x + offset) / tile - moonX;
        const dy = c.y / size.h - moonY;
        const near = Math.max(0, 1 - Math.hypot(dx, dy * 1.6) / 0.45);
        const rim = `rgb(${Math.round(110 + near * 120)} ${Math.round(165 + near * 70)} ${Math.round(195 + near * 55)})`;
        const body = `rgb(${Math.round(18 + near * 30)} ${Math.round(52 + near * 40)} ${Math.round(78 + near * 40)})`;
        for (const p of puffs) {
          ctx.fillStyle = rim;
          ctx.beginPath();
          ctx.arc(p.x + p.r * 0.08, p.y - p.r * 0.1, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        for (const p of puffs) {
          ctx.fillStyle = body;
          ctx.beginPath();
          ctx.arc(p.x - p.r * 0.06, p.y + p.r * 0.12, p.r * 0.97, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }, [size, moonX, moonY, band]);

  return (
    <div ref={boxRef} className="absolute inset-0 overflow-hidden">
      <canvas ref={canvasRef} className="wp-cloud-canvas" />
    </div>
  );
}
