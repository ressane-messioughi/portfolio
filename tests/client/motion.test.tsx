import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { presets, reducedPresets, useMotionPreset } from "@/animations";

function setReducedMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion: reduce"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
  window.matchMedia = globalThis.matchMedia;
}

const original = window.matchMedia;
afterEach(() => {
  window.matchMedia = original;
});

describe("useMotionPreset", () => {
  it("sans préférence : renvoie le preset complet", () => {
    setReducedMotion(false);
    const { result } = renderHook(() => useMotionPreset("windowOpen"));
    expect(result.current).toBe(presets.windowOpen);
  });

  it("prefers-reduced-motion : variante sans déplacement ni échelle", () => {
    setReducedMotion(true);
    const { result } = renderHook(() => useMotionPreset("windowOpen"));
    expect(result.current).toBe(reducedPresets.windowOpen);
    const initial = result.current.initial as Record<string, number>;
    expect(initial.scale ?? 1).toBe(1);
    expect(initial.y ?? 0).toBe(0);
  });

  it("prefers-reduced-motion : Dock sans grossissement, liste sans délai", () => {
    setReducedMotion(true);
    expect(renderHook(() => useMotionPreset("dockMagnify")).result.current.maxScale).toBe(1);
    const list = renderHook(() => useMotionPreset("listItem")).result.current;
    expect(list.stagger).toBe(0);
    expect(list.maxDelay).toBe(0);
  });

  it("presets nommés du PLAN §7.4 présents", () => {
    for (const name of [
      "windowOpen",
      "windowClose",
      "windowMinimize",
      "windowMaximize",
      "dockMagnify",
      "dockBounce",
      "dockItemAppear",
      "appLaunchMobile",
      "menuDropdown",
      "listItem",
    ]) {
      expect(presets, name).toHaveProperty(name);
    }
    // PLAN §7.4 : valeurs non figées (réglage esthétique, choisi par l'utilisateur) → forme + bornes plausibles.
    const { maxScale, range } = presets.dockMagnify;
    expect(typeof maxScale).toBe("number");
    expect(typeof range).toBe("number");
    expect(maxScale).toBeGreaterThanOrEqual(1.2);
    expect(maxScale).toBeLessThanOrEqual(2);
    expect(range).toBeGreaterThanOrEqual(60);
    expect(range).toBeLessThanOrEqual(240);
  });
});
