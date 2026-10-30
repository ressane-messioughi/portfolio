import { expect, test, type APIRequestContext } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { adminApi, loginAdmin, unique } from "./helpers";

/**
 * Q49 (Livre) — API v1.12 §6 quindecies, A7 : bibliothèque d'albums (publiés seulement) → lecteur page par page
 * (boutons, clavier ←/→, indicateur, double page en paysage ≥ 860 px), bulles en texte brut (aucun HTML injecté),
 * aucune requête /api/comics avant l'ouverture, route #/livre/<slug>.
 */

let api: APIRequestContext;
const ids: number[] = [];
const slug = unique("album").toLowerCase();
const draftSlug = unique("brouillon").toLowerCase();
const TITLE = unique("Mon album");
const XSS = '<img src=x onerror="window.__xss=1">Bonjour';
const page = (id: string, text: string) => ({
  id,
  aspect: "portrait",
  template: null,
  panels: [{ id: "c1", x: 0, y: 0, w: 100, h: 100, imageUrl: null, fit: "cover", focalX: 50, focalY: 50, background: "paper", bubbles: [{ id: "b1", kind: "speech", x: 10, y: 10, w: 60, h: 20, text, tail: "bottom-left", fontSize: "md" }] }],
});

test.beforeAll(async () => {
  api = await adminApi();
  for (const [s, title, status] of [[slug, TITLE, "published"], [draftSlug, "Brouillon caché", "draft"]] as const) {
    const r = await api.post("/api/comics", { data: { slug: s, title, status, readingDirection: "ltr", pages: [page("p1", XSS), page("p2", "Deuxième planche"), page("p3", "Troisième planche")] } });
    expect(r.status(), await r.text()).toBe(201);
    ids.push((await r.json()).id);
  }
});
test.afterAll(async () => {
  for (const id of ids) await api.delete(`/api/comics/${id}`);
  await api.dispose();
});

test.describe("Livre", () => {
  test("aucune requête /api/comics au chargement du bureau", async ({ page: p }) => {
    const calls: string[] = [];
    p.on("request", (r) => r.url().includes("/api/comics") && calls.push(r.url()));
    await p.goto("/");
    await expect(p.getByTestId("desktop")).toBeVisible();
    await p.waitForLoadState("networkidle");
    expect(calls).toEqual([]);
  });

  test("bibliothèque : albums publiés seulement ; lecteur : boutons, clavier, indicateur ; bulle en texte brut ; axe", async ({ page: p }) => {
    await p.setViewportSize({ width: 800, height: 900 }); // < 860 px : page simple
    await p.goto("/#/livre");
    const lib = p.getByTestId("book-library");
    await expect(lib).toBeVisible();
    await expect(p.locator(`[data-testid="book-album"][data-slug="${slug}"]`)).toBeVisible();
    await expect(p.locator(`[data-testid="book-album"][data-slug="${draftSlug}"]`)).toHaveCount(0);
    await p.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(p, "Livre : bibliothèque", '[data-testid="book-library"]');
    await p.locator(`[data-testid="book-album"][data-slug="${slug}"]`).click();
    const reader = p.getByTestId("book-reader");
    await expect(reader).toBeVisible();
    const ind = p.getByTestId("book-indicator");
    await expect(ind).toHaveText(/Page 1 sur 3/);
    await expect(reader).toContainText('<img src=x onerror="window.__xss=1">Bonjour');
    expect(await p.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    expect(await reader.locator('img[src="x"]').count()).toBe(0);
    await p.getByTestId("book-next").click();
    await expect(ind).toHaveText(/Page 2 sur 3/);
    await p.keyboard.press("ArrowRight");
    await expect(ind).toHaveText(/Page 3 sur 3/);
    await p.keyboard.press("ArrowLeft");
    await expect(ind).toHaveText(/Page 2 sur 3/);
    await p.getByTestId("book-prev").click();
    await expect(ind).toHaveText(/Page 1 sur 3/);
    await expectNoAxeViolations(p, "Livre : lecteur", '[data-testid="book-reader"]');
  });

  test("lien profond #/livre/<slug> ; brouillon inaccessible ; double page (couverture seule puis paire 2–3) ; Home / End", async ({ page: p }) => {
    await p.goto(`/#/livre/${slug}`);
    const reader = p.getByTestId("book-reader");
    await expect(reader).toBeVisible();
    await expect(reader).toBeFocused();
    await expect(reader).toHaveAttribute("data-direction", "ltr");
    await expect(p.getByTestId("book-prev")).toBeDisabled();
    // Fenêtre agrandie (1440 × 900) : scène ≥ 860 px et ratio > 1,25 → double page.
    await p.getByTestId("window-book").getByTestId("window-titlebar").dblclick({ position: { x: 200, y: 10 } });
    await expect(reader).toHaveAttribute("data-spread", "true");
    const ind = p.getByTestId("book-indicator");
    await expect(ind).toHaveText(/Page 1 sur 3/);
    await reader.focus();
    await p.keyboard.press("ArrowRight");
    await expect(ind).toHaveText(/Pages 2–3 sur 3/);
    await expect(reader).toHaveAttribute("data-page", "2");
    await expect(p.getByTestId("book-next")).toBeDisabled();
    await p.keyboard.press("Home");
    await expect(reader).toHaveAttribute("data-page", "1");
    await p.keyboard.press("End");
    await expect(ind).toHaveText(/Pages 2–3 sur 3/);
    await p.goto(`/#/livre/${draftSlug}`);
    await expect(p.getByTestId("book-reader")).toHaveCount(0);
    await expect(p.locator("body")).not.toContainText("Brouillon caché");
  });

  test("lecture rtl : ← = suivant, → = précédent, book-next à gauche", async ({ page: p }) => {
    const rtl = unique("manga").toLowerCase();
    const r = await api.post("/api/comics", { data: { slug: rtl, title: "Manga", status: "published", readingDirection: "rtl", pages: [page("p1", "Un"), page("p2", "Deux"), page("p3", "Trois")] } });
    expect(r.status(), await r.text()).toBe(201);
    ids.push((await r.json()).id);
    await p.setViewportSize({ width: 800, height: 900 });
    await p.goto(`/#/livre/${rtl}`);
    const reader = p.getByTestId("book-reader");
    await expect(reader).toHaveAttribute("data-direction", "rtl");
    const ind = p.getByTestId("book-indicator");
    await expect(ind).toHaveText(/Page 1 sur 3/);
    await reader.focus();
    await p.keyboard.press("ArrowLeft");
    await expect(ind).toHaveText(/Page 2 sur 3/);
    await p.keyboard.press("ArrowRight");
    await expect(ind).toHaveText(/Page 1 sur 3/);
    const next = (await p.getByTestId("book-next").boundingBox())!;
    const prev = (await p.getByTestId("book-prev").boundingBox())!;
    expect(next.x, "book-next à gauche en rtl").toBeLessThan(prev.x);
  });
});

test.describe("Livre (tactile, balayage)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("balayage (pointer touch) vers la gauche → suivant, vers la droite → précédent ; < 50 px ou souris → rien", async ({ page: p }) => {
    await p.goto(`/#/livre/${slug}`);
    const reader = p.getByTestId("book-reader");
    await expect(reader).toBeVisible();
    const ind = p.getByTestId("book-indicator");
    await expect(ind).toHaveText(/Page 1 sur 3/);
    const b = (await reader.boundingBox())!;
    const swipe = (from: number, to: number, pointerType = "touch") =>
      reader.evaluate(
        (el, { from, to, y, pointerType }) => {
          const ev = (type: string, x: number) =>
            new PointerEvent(type, { pointerId: 7, pointerType, isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true, buttons: type === "pointerup" ? 0 : 1 });
          el.dispatchEvent(ev("pointerdown", from));
          el.dispatchEvent(ev("pointermove", (from + to) / 2));
          el.dispatchEvent(ev("pointermove", to));
          el.dispatchEvent(ev("pointerup", to));
        },
        { from, to, y: b.y + b.height / 2, pointerType },
      );
    const mid = b.x + b.width / 2;
    await swipe(mid + 120, mid - 120);
    await expect(ind).toHaveText(/Page 2 sur 3/);
    await swipe(mid - 120, mid + 120);
    await expect(ind).toHaveText(/Page 1 sur 3/);
    await swipe(mid + 20, mid - 20);
    await swipe(mid + 120, mid - 120, "mouse");
    await p.waitForTimeout(400);
    await expect(ind).toHaveText(/Page 1 sur 3/);
  });
});

test.describe("Éditeur de planches (Admin)", () => {
  test("case au clavier : flèches 1 %, Maj 5 %, Alt redimensionne, bornée (x + w ≤ 100) ; aperçu ; axe", async ({ page: p }) => {
    const admin = await loginAdmin(p);
    await admin.getByTestId("admin-nav-livre").click();
    await admin.getByTestId("book-admin-list").getByRole("button", { name: `Modifier ${TITLE}` }).click();
    await expect(admin.getByTestId("book-admin-editor")).toBeVisible();
    const editor = p.getByTestId("comic-editor");
    await expect(editor).toBeVisible();
    const panel = editor.getByTestId("comic-editor-panel").first();
    await panel.focus();
    await p.keyboard.press("Enter");
    await expect(panel).toHaveAttribute("aria-pressed", "true");
    const x = editor.getByTestId("comic-editor-panel-x");
    const w = editor.getByTestId("comic-editor-panel-w");
    expect(Number(await x.inputValue())).toBe(0);
    await panel.focus();
    await p.keyboard.press("ArrowRight");
    await expect.poll(async () => Number(await x.inputValue())).toBe(0); // x + w = 100 déjà : borné
    await p.keyboard.press("Alt+ArrowLeft");
    await expect.poll(async () => Number(await w.inputValue())).toBe(99);
    await p.keyboard.press("Shift+ArrowRight");
    await expect.poll(async () => Number(await x.inputValue())).toBe(1);
    await p.keyboard.press("Escape");
    await expect(panel).toHaveAttribute("aria-pressed", "false");
    await p.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(p, "Livre : éditeur", '[data-testid="comic-editor"]');
    await editor.getByTestId("comic-editor-preview-button").click();
    await expect(p.getByTestId("comic-editor-preview")).toBeVisible();
  });
});
