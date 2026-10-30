import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { useWindowsStore } from "@/store/windows";
import { MENUBAR_HEIGHT } from "../constants";
import type { DesktopArea, MissionRect } from "./Window";
import type { WindowState } from "@/store/windows";

import { WindowChunk as Window } from "./windowChunk";

/** Mission Control : grille de vignettes (fenêtres visibles, ordre d'empilement), échelle ≤ 0,8. */
function missionLayout(windows: WindowState[], area: DesktopArea): Map<string, MissionRect> {
  // Ordre d'ouverture (stable) : un clic qui active une fenêtre ne doit pas déplacer les vignettes sous le pointeur.
  const visible = windows.filter((w) => !w.minimized);
  const layout = new Map<string, MissionRect>();
  if (visible.length === 0 || !area.width) return layout;
  const cols = Math.ceil(Math.sqrt(visible.length));
  const rows = Math.ceil(visible.length / cols);
  const pad = 48;
  const cellW = (area.width - pad * (cols + 1)) / cols;
  const cellH = (area.height - 110 - pad * (rows + 1)) / rows;
  visible.forEach((w, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const scale = Math.min(0.8, cellW / w.w, (cellH - 30) / w.h);
    const x = pad + col * (cellW + pad) + (cellW - w.w * scale) / 2;
    const y = 30 + pad + row * (cellH + pad) + (cellH - 30 - w.h * scale) / 2;
    layout.set(w.id, { x: Math.round(x), y: Math.round(y), scale });
  });
  return layout;
}

/** Zone des fenêtres : sous la barre de menus, jusqu'en bas de l'écran (le Dock passe au-dessus). */
export function WindowManager() {
  const windows = useWindowsStore((s) => s.windows);
  const setBounds = useWindowsStore((s) => s.setBounds);
  const snapPreview = useWindowsStore((s) => s.snapPreview);
  const mission = useWindowsStore((s) => s.missionControl);
  const setMission = useWindowsStore((s) => s.setMissionControl);
  const layerRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<DesktopArea>(() => ({
    width: window.innerWidth,
    height: window.innerHeight - MENUBAR_HEIGHT,
  }));

  useLayoutEffect(() => {
    const element = layerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setArea({ width: Math.round(width), height: Math.round(height) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Garde les fenêtres dans l'écran quand le navigateur est redimensionné.
  useEffect(() => {
    if (!area.width || !area.height) return;
    for (const w of useWindowsStore.getState().windows) {
      const width = Math.min(w.w, area.width);
      const height = Math.min(w.h, area.height);
      const x = Math.min(Math.max(0, w.x), Math.max(0, area.width - width));
      const y = Math.min(Math.max(0, w.y), Math.max(0, area.height - height));
      if (x !== w.x || y !== w.y || width !== w.w || height !== w.h) setBounds(w.id, { x, y, w: width, h: height });
    }
  }, [area, setBounds]);

  // Mission Control : sortie automatique s'il n'y a plus de fenêtre ; focus clavier sur la première vignette.
  useEffect(() => {
    if (mission && !windows.some((w) => !w.minimized)) setMission(false);
  }, [mission, windows, setMission]);
  useEffect(() => {
    if (!mission) return;
    const items = () => [...(layerRef.current?.querySelectorAll<HTMLButtonElement>("[data-mission-item]") ?? [])];
    items()[0]?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setMission(false);
        return;
      }
      if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(event.key)) return;
      const list = items();
      const current = list.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
      event.preventDefault();
      list[(current + step + list.length) % list.length]?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mission, setMission]);

  const missionRects = mission ? missionLayout(windows, area) : null;

  return (
    <div
      ref={layerRef}
      data-testid="window-layer"
      className="pointer-events-none absolute inset-x-0 bottom-0 z-10 [&>*]:pointer-events-auto"
      style={{ top: MENUBAR_HEIGHT }}
    >
      {mission && (
        <div
          role="presentation"
          data-testid="mission-control"
          onClick={() => setMission(false)}
          className="absolute inset-0 bg-black/45 backdrop-blur-[6px]"
          style={{ zIndex: 0 }}
        >
          <p className="sr-only" aria-live="polite">
            Mission Control : flèches pour choisir une fenêtre, Entrée pour l'afficher, Échap pour quitter.
          </p>
        </div>
      )}
      {snapPreview && (
        <div
          aria-hidden="true"
          data-testid="window-snap-preview"
          className="pointer-events-none absolute rounded-[12px] border border-white/40 bg-white/15 shadow-[0_0_0_0.5px_rgb(0_0_0/0.3)] backdrop-blur-sm"
          style={{
            left: snapPreview.x,
            top: snapPreview.y,
            width: snapPreview.w,
            height: snapPreview.h,
            zIndex: 6999,
          }}
        />
      )}
      <Suspense fallback={null}>
        <AnimatePresence>
          {windows.map((win) => (
            <Window key={win.id} win={win} area={area} mission={missionRects?.get(win.id) ?? null} />
          ))}
        </AnimatePresence>
      </Suspense>
    </div>
  );
}
