// SEUL endroit où vivent les paramètres d'animation (PLAN §7.4).
// Changer d'animation = éditer uniquement ce fichier. Les composants consomment par nom via useMotionPreset().
import type { MotionProps, TargetAndTransition, Transition, UseInViewOptions } from "framer-motion";
import { cssEase, durations, easings, transitions } from "./transitions";

export type MotionPreset = Pick<MotionProps, "initial" | "animate" | "exit" | "transition" | "whileHover" | "whileTap">;

/** Décalage (px) entre le centre de la fenêtre et l'icône du Dock, passé via `custom`. */
export type MinimizeTarget = { x: number; y: number };

const windowOpen: MotionPreset = {
  initial: { opacity: 0, scale: 0.97, y: 10 },
  animate: { opacity: 1, scale: 1, y: 0, x: 0 },
  exit: { opacity: 0, scale: 0.97, transition: transitions.fadeFast },
  // Durée fixe (220 ms) comme macOS : un ressort laisse une traîne d'échelle (≈ 0,98) au-delà de 400 ms.
  transition: transitions.fade,
};

const windowClose: MotionPreset = {
  exit: { opacity: 0, scale: 0.96, transition: transitions.fadeFast },
};

const windowMinimize: {
  minimized: (target: MinimizeTarget) => TargetAndTransition;
} = {
  minimized: (target: MinimizeTarget): TargetAndTransition => ({
    opacity: 0,
    scale: 0.18,
    x: target.x,
    y: target.y,
    transition: transitions.emphasized,
  }),
};

/**
 * Agrandissement façon macOS (FLIP) : la fenêtre prend aussitôt sa taille finale, puis part de l'ancien cadre
 * en `transform` (translate + scale) jusqu'au nouveau ; aucune propriété de layout animée.
 */
const windowMaximize: { durationMs: number; easing: string } = {
  durationMs: durations.slow * 1000,
  easing: cssEase(easings.emphasized),
};

/** Fond d'écran : un seul fondu (transition CSS d'opacité) quand l'image affichée change. */
const wallpaperFade: { durationMs: number; easing: string } = {
  durationMs: 250,
  easing: cssEase(easings.standard),
};

/**
 * Grossissement du Dock, piloté par MotionValues (aucun rendu React au survol, transform uniquement) :
 * la position du curseur et la « présence » (0 = hors du Dock, 1 = dessus) sont lissées par des ressorts doux,
 * puis chaque icône en déduit son échelle et son décalage ; le fond s'élargit d'autant.
 */
const dockMagnify: {
  maxScale: number;
  /** Distance (px) d'influence du curseur, de part et d'autre du centre d'une icône. */
  range: number;
  /** Ressort de suivi du curseur. */
  pointerSpring: { stiffness: number; damping: number; mass: number };
  /** Ressort d'entrée / sortie du Dock (montée et retombée des icônes). */
  presenceSpring: { stiffness: number; damping: number; mass: number };
} = {
  maxScale: 1.7,
  range: 150,
  pointerSpring: { stiffness: 380, damping: 30, mass: 0.6 },
  presenceSpring: { stiffness: 320, damping: 28, mass: 0.8 },
};

/** Rebond de lancement d'une app (deux rebonds amortis, comme sous macOS). */
const dockBounce: { animate: TargetAndTransition; transition: Transition } = {
  animate: { y: [0, -22, 0, -10, 0, -3, 0] },
  transition: {
    duration: 1.05,
    times: [0, 0.2, 0.42, 0.6, 0.78, 0.89, 1],
    ease: ["easeOut", "easeIn", "easeOut", "easeIn", "easeOut", "easeIn"],
  },
};

const dockItemAppear: MotionPreset = {
  initial: { opacity: 0, scale: 0.4 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.4 },
  transition: transitions.springSoft,
};

/** Ouverture d'app iOS : zoom depuis l'icône touchée (transformOrigin posé par mobile/). */
const appLaunchMobile: MotionPreset = {
  initial: { opacity: 0, scale: 0.12 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.12, transition: transitions.fadeFast },
  transition: transitions.springSoft,
};

/** (v1.12) iOS : alias explicite du lancement d'app (zoom depuis l'icône). */
const appLaunch: MotionPreset = appLaunchMobile;

/** (v1.12) iOS : page poussée depuis la droite (navigation dans une app, Bibliothèque d'apps). */
const iosPage: MotionPreset = {
  initial: { x: "100%" },
  animate: { x: 0 },
  exit: { x: "100%", transition: { duration: durations.base, ease: easings.exit } },
  transition: { type: "spring", stiffness: 380, damping: 40, mass: 1 },
};

/** (v1.12) iOS : feuille (sheet) montant du bas, ressort amorti comme UIKit. */
const iosSheet: MotionPreset = {
  initial: { y: "100%" },
  animate: { y: 0 },
  exit: { y: "100%", transition: { duration: durations.base, ease: easings.exit } },
  transition: { type: "spring", stiffness: 420, damping: 42, mass: 0.9 },
};

/** (v1.12) iOS : Centre de contrôle (fond flouté qui apparaît, modules qui descendent légèrement). */
const controlCenter: MotionPreset = {
  initial: { opacity: 0, y: -24, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -24, scale: 0.97, transition: { duration: durations.fast, ease: easings.exit } },
  transition: { type: "spring", stiffness: 460, damping: 36 },
};

const menuDropdown: MotionPreset = {
  initial: { opacity: 0, y: -4, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, transition: { duration: durations.fast } },
  transition: transitions.fadeFast,
};

const listItem: MotionPreset & { stagger: number; maxDelay: number } = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0 },
  transition: transitions.fade,
  /** Délai supplémentaire par index (stagger). */
  stagger: 0.03,
  maxDelay: 0.3,
};

const toast: MotionPreset = {
  initial: { opacity: 0, y: -12, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, x: 24, transition: transitions.fadeFast },
  transition: transitions.springSoft,
};

const modal: MotionPreset = {
  initial: { opacity: 0, scale: 0.96 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.97, transition: transitions.fadeFast },
  transition: transitions.springSnappy,
};

const fade: MotionPreset = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: transitions.fade,
};

/** Apparition au défilement dans les fenêtres (sections, cartes) : une seule fois, sobre. */
const scrollReveal: {
  initial: TargetAndTransition;
  whileInView: TargetAndTransition;
  viewport: { once: boolean; amount: UseInViewOptions["amount"]; margin?: UseInViewOptions["margin"] };
  transition: Transition;
  /** Délai supplémentaire par index (grilles). */
  stagger: number;
  maxDelay: number;
} = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.15, margin: "0px 0px -40px 0px" },
  transition: { duration: 0.45, ease: easings.standard },
  stagger: 0.05,
  maxDelay: 0.25,
};

export const presets = {
  scrollReveal,
  windowOpen,
  windowClose,
  windowMinimize,
  windowMaximize,
  wallpaperFade,
  dockMagnify,
  dockBounce,
  dockItemAppear,
  appLaunchMobile,
  appLaunch,
  iosPage,
  iosSheet,
  controlCenter,
  menuDropdown,
  listItem,
  toast,
  modal,
  fade,
};

export type Presets = typeof presets;
export type PresetName = keyof Presets;

/**
 * Variantes utilisées quand l'utilisateur demande moins d'animations (prefers-reduced-motion) :
 * fondus courts, aucun déplacement ni grossissement.
 */
export const reducedPresets: { [K in PresetName]?: Presets[K] } = {
  scrollReveal: {
    ...scrollReveal,
    initial: { opacity: 1, y: 0 },
    whileInView: { opacity: 1, y: 0 },
    transition: transitions.instant,
    stagger: 0,
    maxDelay: 0,
  },
  windowOpen: {
    initial: { opacity: 0, scale: 1, y: 0 },
    animate: { opacity: 1, scale: 1, y: 0, x: 0 },
    exit: { opacity: 0, scale: 1, transition: transitions.instant },
    transition: transitions.fadeFast,
  },
  windowClose: { exit: { opacity: 0, scale: 1, transition: transitions.instant } },
  windowMinimize: {
    minimized: () => ({ opacity: 0, scale: 1, x: 0, y: 0, transition: transitions.fadeFast }),
  },
  windowMaximize: { durationMs: 0, easing: "linear" },
  wallpaperFade: { durationMs: 0, easing: "linear" },
  dockMagnify: { ...dockMagnify, maxScale: 1 },
  dockBounce: { animate: { y: [0] }, transition: { duration: 0, ease: "linear" } },
  dockItemAppear: {
    initial: { opacity: 0, scale: 1 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 1 },
    transition: transitions.fadeFast,
  },
  appLaunchMobile: {
    initial: { opacity: 0, scale: 1 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 1, transition: transitions.instant },
    transition: transitions.fadeFast,
  },
  appLaunch: {
    initial: { opacity: 0, scale: 1 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 1, transition: transitions.instant },
    transition: transitions.fadeFast,
  },
  iosPage: {
    initial: { x: 0, opacity: 0 },
    animate: { x: 0, opacity: 1 },
    exit: { x: 0, opacity: 0, transition: transitions.instant },
    transition: transitions.fadeFast,
  },
  iosSheet: {
    initial: { y: 0, opacity: 0 },
    animate: { y: 0, opacity: 1 },
    exit: { y: 0, opacity: 0, transition: transitions.instant },
    transition: transitions.fadeFast,
  },
  controlCenter: {
    initial: { opacity: 0, y: 0, scale: 1 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: 0, scale: 1, transition: transitions.instant },
    transition: transitions.fadeFast,
  },
  menuDropdown: {
    initial: { opacity: 0, y: 0, scale: 1 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, transition: { duration: 0 } },
    transition: transitions.instant,
  },
  listItem: { ...listItem, initial: { opacity: 1, y: 0 }, stagger: 0, maxDelay: 0, transition: transitions.instant },
  toast: {
    initial: { opacity: 0, y: 0, scale: 1 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, x: 0, transition: transitions.instant },
    transition: transitions.fadeFast,
  },
  modal: {
    initial: { opacity: 0, scale: 1 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 1, transition: transitions.instant },
    transition: transitions.fadeFast,
  },
};
