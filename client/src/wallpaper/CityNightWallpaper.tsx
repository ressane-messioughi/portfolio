import "./wallpaper.css";
import type { ReactNode } from "react";
import { m, useTransform, type MotionValue } from "framer-motion";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { CloudBank, SkylineLayer, StarField } from "./canvasLayers";
import { useParallax } from "./useParallax";

/** Amplitude maximale de la parallaxe (px) pour une profondeur de 1. */
const SHIFT_X = 22;
const SHIFT_Y = 9;

function Depth({
  depth,
  px,
  py,
  className = "",
  children,
}: {
  depth: number;
  px: MotionValue<number>;
  py: MotionValue<number>;
  className?: string;
  children: ReactNode;
}) {
  // La scène bouge à l'opposé du pointeur : les plans proches se déplacent davantage.
  const x = useTransform(px, (v) => -v * SHIFT_X * depth);
  const y = useTransform(py, (v) => -v * SHIFT_Y * depth);
  return (
    <m.div aria-hidden="true" style={{ x, y }} className={`absolute inset-y-[-2%] -inset-x-[3%] ${className}`}>
      {children}
    </m.div>
  );
}

/**
 * Fond d'écran « Vue depuis la tour » : nuit étoilée, lune, baie, gratte-ciel aux fenêtres vivantes,
 * baie vitrée d'un grand immeuble (sans personnage : la photo de profil est dans le widget Photo).
 * Canvas 2D + CSS (pas de WebGL) : fluide sur ordinateur, tablette et téléphone.
 */
export function CityNightWallpaper({ variant = "desktop" }: { variant?: "desktop" | "mobile" }) {
  const reduced = usePrefersReducedMotion();
  const portrait = useMediaQuery("(orientation: portrait)");
  const animated = !reduced;
  const { x: px, y: py } = useParallax(animated);
  const moonX = portrait ? 0.74 : 0.7;

  return (
    <div
      aria-hidden="true"
      data-testid="wallpaper-scene"
      data-animated={animated ? "true" : "false"}
      data-variant={variant}
      className={`wp-scene absolute inset-0 overflow-hidden ${animated ? "" : "wp-static"}`}
    >
      {/* Ciel */}
      <div className="wp-sky absolute inset-0" />

      <Depth depth={0.12} px={px} py={py}>
        <StarField animated={animated} horizon={0.62} />
      </Depth>

      {/* Lune et halo */}
      <Depth depth={0.18} px={px} py={py}>
        <div className="wp-moon-halo" style={{ left: `${moonX * 100}%`, top: portrait ? "16%" : "21%" }} />
        <div className="wp-moon" style={{ left: `${moonX * 100}%`, top: portrait ? "16%" : "21%" }} />
      </Depth>

      {/* Nuages illustrés qui dérivent lentement */}
      <Depth depth={0.24} px={px} py={py}>
        <div className="wp-clouds wp-clouds-a" />
        <div className="wp-cloud-drift">
          <CloudBank moonX={moonX} moonY={portrait ? 0.16 : 0.21} band={[0.1, 0.5]} />
        </div>
      </Depth>

      {/* Ville lointaine + baie avec le reflet de la lune */}
      <Depth depth={0.34} px={px} py={py}>
        <div className="wp-bay" />
        <div className="wp-moon-reflection" style={{ left: `${moonX * 100}%` }} />
        <SkylineLayer layerKey="far" moonX={moonX} animated={animated} />
        <div className="wp-haze-far" />
      </Depth>

      <Depth depth={0.55} px={px} py={py}>
        <SkylineLayer layerKey="mid" moonX={moonX} animated={animated} />
        <div className="wp-street-glow" />
      </Depth>

      <Depth depth={0.82} px={px} py={py}>
        <SkylineLayer layerKey="near" moonX={moonX} animated={animated} />
      </Depth>

      {/* Vitre : reflets + baie vitrée de la tour */}
      <div className="wp-glass absolute inset-0" />
      <Depth depth={1.05} px={px} py={py}>
        <div className={`wp-frame ${portrait ? "wp-frame-portrait" : ""}`}>
          <span className="wp-mullion wp-mullion-edge" style={{ left: "0%" }} />
          {(portrait ? [50] : [25, 50, 75]).map((left) => (
            <span key={left} className="wp-mullion" style={{ left: `${left}%` }} />
          ))}
          <span className="wp-mullion wp-mullion-edge" style={{ left: "100%" }} />
          <span className="wp-transom" />
        </div>
        <div className="wp-floor" />
      </Depth>

      {/* Intérieur : lampe chaude (le portrait vit désormais dans le widget Photo du bureau) */}
      <div className="wp-room-light absolute inset-0" />
      <div className="wp-vignette absolute inset-0" />
    </div>
  );
}
