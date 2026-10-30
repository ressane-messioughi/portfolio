import { useEffect, useRef } from "react";

/** Contexte de dessin d'une image : dimensions en pixels du canvas, temps écoulé (s, figé si onglet masqué). */
export type SceneFrame = { ctx: CanvasRenderingContext2D; width: number; height: number; time: number; delta: number };

type CanvasSceneProps = {
  /** Dessine une image. Appelé une seule fois (temps `stillTime`) si `animated` est faux. */
  draw: (frame: SceneFrame) => void;
  /** Prépare l'état dépendant de la taille (particules…), appelé à chaque redimensionnement. */
  setup?: (width: number, height: number) => void;
  animated: boolean;
  /**
   * Résolution relative du canvas (1 = pleine, 0.25 = un quart). Une scène floue (aurore, dégradés) se rend
   * en basse résolution : l'agrandissement CSS la lisse gratuitement et le coût par image s'effondre.
   */
  resolution?: number;
  /** Images par seconde maximum (30 suffisent pour des mouvements lents). */
  fps?: number;
  /** Instant figé utilisé en `prefers-reduced-motion`. */
  stillTime?: number;
  className?: string;
};

/**
 * Canvas plein cadre pour les fonds animés : densité de pixels plafonnée, boucle limitée en i/s, arrêt complet
 * quand l'onglet est masqué (aucune image calculée), image fixe si l'animation est désactivée.
 */
export function CanvasScene({
  draw,
  setup,
  animated,
  resolution = 1,
  fps = 30,
  stillTime = 12,
  className = "",
}: CanvasSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  const setupRef = useRef(setup);
  useEffect(() => {
    drawRef.current = draw;
    setupRef.current = setup;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !ctx) return;
    let frameId = 0;
    let time = stillTime;
    let last = 0;
    const interval = 1000 / fps;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr * resolution));
      const height = Math.max(1, Math.round(canvas.clientHeight * dpr * resolution));
      if (width === canvas.width && height === canvas.height) return;
      canvas.width = width;
      canvas.height = height;
      setupRef.current?.(width, height);
      if (!animated) drawRef.current({ ctx, width, height, time: stillTime, delta: 0 });
    };

    const loop = (now: number) => {
      frameId = requestAnimationFrame(loop);
      if (now - last < interval - 1) return;
      const delta = last === 0 ? 0 : Math.min(0.1, (now - last) / 1000);
      last = now;
      time += delta;
      drawRef.current({ ctx, width: canvas.width, height: canvas.height, time, delta });
    };

    const start = () => {
      if (!animated || frameId || document.hidden) return;
      last = 0;
      frameId = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(frameId);
      frameId = 0;
    };
    const onVisibility = () => (document.hidden ? stop() : start());

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [animated, fps, resolution, stillTime]);

  return <canvas ref={canvasRef} aria-hidden="true" className={`absolute inset-0 h-full w-full ${className}`} />;
}
