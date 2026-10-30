export type SceneProps = {
  variant: "desktop" | "mobile";
  /** Faux en `prefers-reduced-motion` : la scène affiche une image fixe. */
  animated: boolean;
};
