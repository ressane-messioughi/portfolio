import { create } from "zustand";
import { getApp, type AppId } from "@/apps/registry";
import { CASCADE_OFFSET, DOCK_RESERVED, MENUBAR_HEIGHT, TILE_GAP, WINDOW_MARGIN } from "@/os/constants";
import { dockInsets } from "@/os/dockGeometry";
import { useAuthStore } from "./auth";

export type Bounds = { x: number; y: number; w: number; h: number };

export type WindowState = Bounds & {
  /** Une app = une fenêtre : l'identifiant de fenêtre est celui de l'app. */
  id: string;
  appId: AppId;
  z: number;
  minimized: boolean;
  maximized: boolean;
  route: string[];
  /** Cadre d'avant la mise en mosaïque (« Revenir à la taille précédente »). */
  restoreBounds?: Bounds | null;
  /** Placement en mosaïque courant (pour l'accessibilité et les tests). */
  tile?: TileLayout | null;
};

/** Placements de fenêtre façon Sequoia (menu du bouton vert, glisser au bord, ⌃⌥ + flèches). */
export type TileLayout =
  "left" | "right" | "top" | "bottom" | "top-left" | "top-right" | "bottom-left" | "bottom-right" | "fill" | "center";

type PendingOpen = { appId: AppId; route: string[] };

type WindowsState = {
  windows: WindowState[];
  nextZ: number;
  /** App à ouvrir après une connexion réussie (ex. #/admin visité sans jeton). */
  pendingAfterLogin: PendingOpen | null;
  open: (appId: AppId, route?: string[]) => void;
  close: (id: string) => void;
  closeApp: (appId: AppId) => void;
  closeAll: () => void;
  focus: (id: string) => void;
  minimize: (id: string) => void;
  restore: (id: string) => void;
  toggleMaximize: (id: string) => void;
  setBounds: (id: string, bounds: Partial<Bounds> & { tile?: TileLayout | null }) => void;
  setRoute: (id: string, route: string[]) => void;
  /** Place la fenêtre en mosaïque (mémorise le cadre précédent). */
  tile: (id: string, layout: TileLayout) => void;
  /** Revient au cadre d'avant la mosaïque. */
  untile: (id: string) => void;
  /** Aperçu d'accrochage affiché pendant un déplacement vers un bord. */
  snapPreview: Bounds | null;
  /** Mission Control (F3) : vue d'ensemble des fenêtres. */
  missionControl: boolean;
  setMissionControl: (on: boolean) => void;
  setSnapPreview: (bounds: Bounds | null) => void;
  completeLogin: () => void;
};

function desktopArea(): { width: number; height: number } {
  if (typeof window === "undefined") return { width: 1280, height: 800 - MENUBAR_HEIGHT };
  return { width: window.innerWidth, height: window.innerHeight - MENUBAR_HEIGHT };
}

/** Zone utile des fenêtres (sous la barre de menus, Dock déduit selon sa position et sa taille). */
export function usableArea(): Bounds {
  const area = desktopArea();
  const inset = dockInsets();
  return {
    x: inset.left,
    y: 0,
    w: Math.max(200, area.width - inset.left - inset.right),
    h: Math.max(150, area.height - inset.bottom),
  };
}

/** Cadre d'un placement en mosaïque, marges comprises. */
export function tileBounds(layout: TileLayout, app: { minSize: { w: number; h: number } }): Bounds {
  const a = usableArea();
  const g = TILE_GAP;
  const halfW = Math.round((a.w - g * 3) / 2);
  const halfH = Math.round((a.h - g * 3) / 2);
  const left = a.x + g;
  const right = a.x + g * 2 + halfW;
  const top = a.y + g;
  const bottom = a.y + g * 2 + halfH;
  const fullW = a.w - g * 2;
  const fullH = a.h - g * 2;
  switch (layout) {
    case "left":
      return { x: left, y: top, w: halfW, h: fullH };
    case "right":
      return { x: right, y: top, w: halfW, h: fullH };
    case "top":
      return { x: left, y: top, w: fullW, h: halfH };
    case "bottom":
      return { x: left, y: bottom, w: fullW, h: halfH };
    case "top-left":
      return { x: left, y: top, w: halfW, h: halfH };
    case "top-right":
      return { x: right, y: top, w: halfW, h: halfH };
    case "bottom-left":
      return { x: left, y: bottom, w: halfW, h: halfH };
    case "bottom-right":
      return { x: right, y: bottom, w: halfW, h: halfH };
    case "fill":
      return { x: left, y: top, w: fullW, h: fullH };
    case "center": {
      const w = Math.min(Math.max(app.minSize.w, Math.round(a.w * 0.6)), fullW);
      const h = Math.min(Math.max(app.minSize.h, Math.round(a.h * 0.7)), fullH);
      return { x: a.x + Math.round((a.w - w) / 2), y: a.y + Math.round((a.h - h) / 2), w, h };
    }
  }
}

function initialBounds(appId: AppId, openCount: number): Bounds {
  const app = getApp(appId);
  const area = desktopArea();
  const w = Math.max(Math.min(app.defaultSize.w, area.width - WINDOW_MARGIN * 2), Math.min(app.minSize.w, area.width));
  const h = Math.max(
    Math.min(app.defaultSize.h, area.height - DOCK_RESERVED - WINDOW_MARGIN),
    Math.min(app.minSize.h, area.height),
  );
  const offset = (openCount % 6) * CASCADE_OFFSET;
  const maxX = Math.max(0, area.width - w);
  const maxY = Math.max(0, area.height - h);
  const x = Math.min(Math.max(0, Math.round((area.width - w) / 2) + offset), maxX);
  const y = Math.min(Math.max(0, Math.round((area.height - DOCK_RESERVED - h) / 2) + offset), maxY);
  return { x, y, w, h };
}

const sameRoute = (a: string[], b: string[]) => a.length === b.length && a.every((part, i) => part === b[i]);

export const useWindowsStore = create<WindowsState>()((set, get) => ({
  windows: [],
  nextZ: 1,
  pendingAfterLogin: null,

  open: (appId, route) => {
    const app = getApp(appId);
    if (app.requiresAuth && !useAuthStore.getState().token) {
      set({ pendingAfterLogin: { appId, route: route ?? [] } });
      get().open("login");
      return;
    }
    const { windows, nextZ } = get();
    const existing = windows.find((w) => w.appId === appId);
    if (existing) {
      set({
        nextZ: nextZ + 1,
        windows: windows.map((w) =>
          w.id === existing.id
            ? {
                ...w,
                z: nextZ,
                minimized: false,
                route: route && !sameRoute(route, w.route) ? route : w.route,
              }
            : w,
        ),
      });
      return;
    }
    const bounds = initialBounds(appId, windows.length);
    set({
      nextZ: nextZ + 1,
      windows: [
        ...windows,
        { id: appId, appId, ...bounds, z: nextZ, minimized: false, maximized: false, route: route ?? [] },
      ],
    });
  },

  close: (id) => set({ windows: get().windows.filter((w) => w.id !== id) }),

  closeApp: (appId) => set({ windows: get().windows.filter((w) => w.appId !== appId) }),

  closeAll: () => set({ windows: [] }),

  focus: (id) => {
    const { windows, nextZ } = get();
    const target = windows.find((w) => w.id === id);
    if (!target) return;
    const top = Math.max(...windows.map((w) => w.z));
    if (target.z === top && !target.minimized) return;
    set({ nextZ: nextZ + 1, windows: windows.map((w) => (w.id === id ? { ...w, z: nextZ, minimized: false } : w)) });
  },

  minimize: (id) => set({ windows: get().windows.map((w) => (w.id === id ? { ...w, minimized: true } : w)) }),

  restore: (id) => get().focus(id),

  toggleMaximize: (id) => {
    const { windows, nextZ } = get();
    set({
      nextZ: nextZ + 1,
      windows: windows.map((w) => (w.id === id ? { ...w, maximized: !w.maximized, z: nextZ, minimized: false } : w)),
    });
  },

  setBounds: (id, bounds) => set({ windows: get().windows.map((w) => (w.id === id ? { ...w, ...bounds } : w)) }),

  setRoute: (id, route) =>
    set({ windows: get().windows.map((w) => (w.id === id && !sameRoute(w.route, route) ? { ...w, route } : w)) }),

  tile: (id, layout) => {
    const { windows, nextZ } = get();
    set({
      nextZ: nextZ + 1,
      snapPreview: null,
      windows: windows.map((w) => {
        if (w.id !== id) return w;
        const previous = w.tile ? (w.restoreBounds ?? null) : { x: w.x, y: w.y, w: w.w, h: w.h };
        const target = tileBounds(layout, getApp(w.appId));
        return { ...w, ...target, z: nextZ, minimized: false, maximized: false, tile: layout, restoreBounds: previous };
      }),
    });
  },

  untile: (id) =>
    set({
      windows: get().windows.map((w) =>
        w.id === id && w.restoreBounds
          ? { ...w, ...w.restoreBounds, maximized: false, tile: null, restoreBounds: null }
          : w,
      ),
    }),

  missionControl: false,
  setMissionControl: (on) => set({ missionControl: on && get().windows.some((w) => !w.minimized) }),

  snapPreview: null,
  setSnapPreview: (bounds) => {
    const current = get().snapPreview;
    if (current === bounds) return;
    if (
      current &&
      bounds &&
      ["x", "y", "w", "h"].every((k) => current[k as keyof Bounds] === bounds[k as keyof Bounds])
    )
      return;
    set({ snapPreview: bounds });
  },

  completeLogin: () => {
    const pending = get().pendingAfterLogin ?? { appId: "admin" as const, route: [] };
    set({ pendingAfterLogin: null });
    get().closeApp("login");
    get().open(pending.appId, pending.route);
  },
}));

/** Fenêtre au premier plan (non réduite), ou null. */
export function selectActiveWindow(state: Pick<WindowsState, "windows">): WindowState | null {
  let active: WindowState | null = null;
  for (const w of state.windows) {
    if (w.minimized) continue;
    if (!active || w.z > active.z) active = w;
  }
  return active;
}

export const useActiveWindow = () => useWindowsStore(selectActiveWindow);
