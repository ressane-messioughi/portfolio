/** Fond statique (prefers-reduced-motion, mobile, pas de WebGL, ou pendant le chargement de la scène 3D). */
export function StaticWallpaper() {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-night-900" data-testid="wallpaper-static">
      <div
        className="absolute inset-0"
        style={{
          background: [
            "radial-gradient(60% 55% at 18% 78%, rgb(37 99 235 / 0.55) 0%, transparent 70%)",
            "radial-gradient(50% 50% at 82% 22%, rgb(124 58 237 / 0.42) 0%, transparent 70%)",
            "radial-gradient(40% 40% at 70% 85%, rgb(255 0 94 / 0.22) 0%, transparent 70%)",
            "radial-gradient(45% 45% at 35% 25%, rgb(96 165 250 / 0.25) 0%, transparent 70%)",
            "linear-gradient(160deg, #0f172a 0%, #0b1220 55%, #070c17 100%)",
          ].join(", "),
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.07] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
