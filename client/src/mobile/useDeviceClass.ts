import { useSyncExternalStore } from "react";

export type DeviceClass = "phone" | "tablet" | "desktop";

/** Largeur sous laquelle on affiche l'interface iPhone (iPad mini portrait = 744 px). */
export const PHONE_MAX_WIDTH = 743;
/** Hauteur sous laquelle un écran tactile large est un iPhone en paysage, pas une tablette. */
const LANDSCAPE_PHONE_MAX_HEIGHT = 500;

/** iPad, y compris iPadOS 13+ qui se présente comme un Mac (« MacIntel ») mais avec plusieurs points de contact. */
export function isIpad(): boolean {
  if (typeof navigator === "undefined") return false;
  if (/iPad/.test(navigator.userAgent)) return true;
  return /Macintosh|MacIntel/.test(navigator.userAgent + navigator.platform) && navigator.maxTouchPoints > 1;
}

/** Vrai téléphone ou tablette (et non une fenêtre étroite sur ordinateur) : l'appareil a déjà sa barre d'état. */
export function isNativeMobile(): boolean {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  return isIpad() || (/iPhone|iPod|Android/.test(navigator.userAgent) && window.matchMedia("(pointer: coarse)").matches);
}

/**
 * - phone : largeur < 744 px (ou iPhone en paysage : écran tactile de moins de 500 px de haut) ;
 * - tablet : pointeur grossier et largeur ≥ 744 px, ou iPad détecté ;
 * - desktop : sinon.
 */
export function computeDeviceClass(): DeviceClass {
  if (typeof window === "undefined") return "desktop";
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (width <= PHONE_MAX_WIDTH) return "phone";
  const ipad = isIpad();
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  if (coarse && !ipad && height < LANDSCAPE_PHONE_MAX_HEIGHT) return "phone";
  if (ipad || coarse) return "tablet";
  return "desktop";
}

function subscribe(onChange: () => void): () => void {
  const coarse = window.matchMedia("(pointer: coarse)");
  window.addEventListener("resize", onChange);
  coarse.addEventListener("change", onChange);
  return () => {
    window.removeEventListener("resize", onChange);
    coarse.removeEventListener("change", onChange);
  };
}

/** Classe d'appareil courante, recalculée au redimensionnement et à la rotation. */
export function useDeviceClass(): DeviceClass {
  return useSyncExternalStore(subscribe, computeDeviceClass, () => "desktop");
}
