import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cn } from "@/components/ui";
import { useFxStore, type RainState, type SplashState } from "./fxStore";

/** Pluie d'emoji (action `rain` style emoji) : non bloquante ; reduced-motion → quelques emoji en fondu, sans chute. */
function EmojiRain({ rain }: { rain: RainState }) {
  const setRain = useFxStore((s) => s.setRain);
  const reduced = usePrefersReducedMotion();
  // Tirage aléatoire une seule fois (le composant est remonté à chaque nouvelle pluie : key).
  const [drops] = useState(() =>
    Array.from({ length: reduced ? 8 : 48 }, (_, i) => ({
      id: i,
      emoji: rain.emoji[i % rain.emoji.length],
      left: Math.random() * 100,
      top: reduced ? 15 + Math.random() * 70 : -10,
      delay: reduced ? 0 : Math.random() * Math.max(400, rain.durationMs - 1800),
      duration: 1800 + Math.random() * 1600,
      size: 22 + Math.random() * 20,
    })),
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setRain(null), rain.durationMs + (reduced ? 0 : 3400));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRain(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, [rain, reduced, setRain]);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[9998] overflow-hidden"
      data-testid="fx-rain"
      data-reduced={reduced ? "true" : undefined}
    >
      <p className="sr-only" role="status">
        Pluie d'emoji
      </p>
      {drops.map((drop) => (
        <span
          key={drop.id}
          aria-hidden="true"
          className={cn("absolute select-none", reduced ? "fx-fade" : "fx-emoji-fall")}
          style={{
            left: `${drop.left}%`,
            top: `${drop.top}%`,
            fontSize: drop.size,
            animationDelay: `${drop.delay}ms`,
            animationDuration: reduced ? undefined : `${drop.duration}ms`,
          }}
        >
          {drop.emoji}
        </span>
      ))}
    </div>
  );
}

const SPLASH_THEMES: Record<SplashState["theme"], string> = {
  dark: "bg-[#1c1c1e]/95 text-[#fff]",
  light: "bg-[#f5f5f7]/95 text-[#1d1d1f]",
  accent: "bg-mac-accent",
};

/**
 * Message plein écran (action `splash`) : dialogue modal accessible, focus sur « Fermer », fermeture au clic,
 * par Échap ou après la durée ; le focus revient ensuite à l'élément précédent.
 */
function Splash({ splash }: { splash: SplashState }) {
  const setSplash = useFxStore((s) => s.setSplash);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = () => setSplash(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const timer = splash.durationMs === null ? undefined : window.setTimeout(() => setSplash(null), splash.durationMs);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setSplash(null);
      } else if (event.key === "Tab") {
        // Un seul élément focalisable : le focus reste dans le dialogue.
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey, true);
      previous?.focus();
    };
  }, [splash, setSplash]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fx-splash-title"
      aria-describedby={splash.text ? "fx-splash-text" : undefined}
      data-testid="fx-splash"
      data-theme={splash.theme === "light" ? "light" : "dark"}
      onClick={close}
      className={cn(
        "fx-appear fixed inset-0 z-[9997] grid cursor-pointer place-items-center p-8 text-center backdrop-blur-xl",
        SPLASH_THEMES[splash.theme],
      )}
    >
      <div className="flex max-w-[640px] flex-col items-center gap-4">
        <h2 id="fx-splash-title" className="text-[clamp(28px,6vw,56px)] leading-tight font-bold tracking-tight">
          {splash.title}
        </h2>
        {splash.text && (
          <p
            id="fx-splash-text"
            className="text-[clamp(15px,2.4vw,20px)] leading-relaxed whitespace-pre-line opacity-90"
          >
            {splash.text}
          </p>
        )}
        <button
          ref={closeRef}
          type="button"
          onClick={close}
          data-testid="fx-splash-close"
          className="mt-4 h-9 rounded-full bg-black/25 px-5 text-[14px] font-medium outline-none hover:bg-black/35 focus-visible:ring-[3px] focus-visible:ring-current"
        >
          Fermer
        </button>
      </div>
    </div>
  );
}

/** Couche des actions visuelles v1.10 (montée une fois, au-dessus du bureau). */
export function ActionLayer() {
  const rain = useFxStore((s) => s.rain);
  const splash = useFxStore((s) => s.splash);
  return (
    <>
      {rain && <EmojiRain key={rain.key} rain={rain} />}
      {splash && <Splash key={splash.key} splash={splash} />}
    </>
  );
}
