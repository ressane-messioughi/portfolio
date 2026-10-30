import { beforeEach, describe, expect, it } from "vitest";
import { selectActiveWindow, useWindowsStore } from "@/store/windows";
import { useAuthStore } from "@/store/auth";

const store = () => useWindowsStore.getState();
const win = (id: string) => store().windows.find((w) => w.id === id);

beforeEach(() => {
  useWindowsStore.setState({ windows: [], nextZ: 1, pendingAfterLogin: null });
  useAuthStore.setState({ token: null, expiresAt: null, email: null, lastLogoutReason: null });
});

describe("store fenêtres", () => {
  it("open crée une fenêtre par app, au premier plan, dans l'écran", () => {
    store().open("projects");
    store().open("contact");
    expect(store().windows.map((w) => w.appId)).toEqual(["projects", "contact"]);
    const p = win("projects")!;
    const c = win("contact")!;
    expect(c.z).toBeGreaterThan(p.z);
    expect(p.minimized).toBe(false);
    expect(p.maximized).toBe(false);
    for (const w of [p, c]) {
      expect(w.x).toBeGreaterThanOrEqual(0);
      expect(w.y).toBeGreaterThanOrEqual(0);
      expect(w.x + w.w).toBeLessThanOrEqual(window.innerWidth);
    }
    expect(selectActiveWindow(store())?.id).toBe("contact");
  });

  it("open d'une app déjà ouverte ne duplique pas : focus + restauration + route", () => {
    store().open("blog");
    store().open("cv");
    store().minimize("blog");
    store().open("blog", ["mon-article"]);
    expect(store().windows.filter((w) => w.appId === "blog")).toHaveLength(1);
    const b = win("blog")!;
    expect(b.minimized).toBe(false);
    expect(b.route).toEqual(["mon-article"]);
    expect(b.z).toBeGreaterThan(win("cv")!.z);
  });

  it("focus met la fenêtre au premier plan", () => {
    store().open("projects");
    store().open("cv");
    store().focus("projects");
    expect(selectActiveWindow(store())?.id).toBe("projects");
    store().focus("inexistante");
    expect(selectActiveWindow(store())?.id).toBe("projects");
  });

  it("minimize retire la fenêtre active ; restore la ramène devant", () => {
    store().open("projects");
    store().open("cv");
    store().minimize("cv");
    expect(win("cv")!.minimized).toBe(true);
    expect(selectActiveWindow(store())?.id).toBe("projects");
    store().restore("cv");
    expect(win("cv")!.minimized).toBe(false);
    expect(selectActiveWindow(store())?.id).toBe("cv");
  });

  it("toutes les fenêtres réduites → aucune active", () => {
    store().open("projects");
    store().minimize("projects");
    expect(selectActiveWindow(store())).toBeNull();
  });

  it("close / closeAll suppriment les fenêtres", () => {
    store().open("projects");
    store().open("cv");
    store().close("projects");
    expect(win("projects")).toBeUndefined();
    expect(store().windows).toHaveLength(1);
    store().closeAll();
    expect(store().windows).toEqual([]);
  });

  it("toggleMaximize bascule et met au premier plan", () => {
    store().open("projects");
    store().open("cv");
    store().toggleMaximize("projects");
    expect(win("projects")!.maximized).toBe(true);
    expect(selectActiveWindow(store())?.id).toBe("projects");
    store().toggleMaximize("projects");
    expect(win("projects")!.maximized).toBe(false);
  });

  it("setBounds et setRoute mettent à jour la fenêtre ciblée", () => {
    store().open("blog");
    store().setBounds("blog", { x: 10, w: 500 });
    expect(win("blog")).toMatchObject({ x: 10, w: 500 });
    store().setRoute("blog", ["slug"]);
    expect(win("blog")!.route).toEqual(["slug"]);
  });

  it("admin sans jeton → ouvre Connexion et mémorise la cible ; completeLogin ouvre Admin", () => {
    store().open("admin", ["projects"]);
    expect(win("admin")).toBeUndefined();
    expect(win("login")).toBeDefined();
    expect(store().pendingAfterLogin).toEqual({ appId: "admin", route: ["projects"] });

    useAuthStore.getState().setSession({ token: "t", expiresAt: new Date(Date.now() + 3600_000).toISOString(), email: "a@b.fr" });
    store().completeLogin();
    expect(win("login")).toBeUndefined();
    expect(win("admin")?.route).toEqual(["projects"]);
    expect(store().pendingAfterLogin).toBeNull();
  });

  it("admin avec jeton → ouverture directe", () => {
    useAuthStore.getState().setSession({ token: "t", expiresAt: new Date(Date.now() + 3600_000).toISOString(), email: null });
    store().open("admin");
    expect(win("admin")).toBeDefined();
    expect(win("login")).toBeUndefined();
  });
});
