import { expect, test, type APIRequestContext } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { adminApi, loginAdmin, trackErrors, unique } from "./helpers";

/**
 * Q49 (v1.12, F73) — Corbeille Finder : lecture seule publique (vues icônes/liste/colonnes, Coup d'œil, navigation
 * clavier, `hidden` invisible, texte brut), Admin (nouveau dossier, 409 NAME_TAKEN → toast).
 */

let api: APIRequestContext;
const ids: number[] = [];
const FOLDER = unique("Dossier");
const NOTE = unique("note") + ".txt";
const HIDDEN = unique("secret");
const XSS = '<img src=x onerror="window.__xss=1">texte';

async function node(data: Record<string, unknown>) {
  const r = await api.post("/api/trash", { data });
  expect(r.status(), await r.text()).toBe(201);
  const n = await r.json();
  ids.push(n.id);
  return n as { id: number };
}

test.beforeAll(async () => {
  api = await adminApi();
  const folder = await node({ parentId: null, kind: "folder", name: FOLDER });
  await node({ parentId: folder.id, kind: "text", name: NOTE, content: XSS });
  await node({ parentId: null, kind: "text", name: HIDDEN, content: "caché", hidden: true });
});
test.afterAll(async () => {
  for (const id of ids.reverse()) await api.delete(`/api/trash/${id}`);
  await api.dispose();
});

test.describe("Corbeille (public, lecture seule)", () => {
  test("vues, navigation clavier, Coup d'œil, texte brut, hidden absent, axe", async ({ page }) => {
    const errors = trackErrors(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/#/corbeille");
    const app = page.getByTestId("trash-app");
    await expect(app).toBeVisible();
    const content = page.getByTestId("trash-content"); // barre d'outils dans le chrome de la fenêtre
    await expect(content).toHaveAttribute("role", "listbox");
    const folder = content.getByRole("option", { name: new RegExp(FOLDER) });
    await expect(folder).toBeVisible();
    await expect(content.getByRole("option", { name: new RegExp(HIDDEN) })).toHaveCount(0);
    for (const b of ["trash-new-folder", "trash-delete", "trash-upload"]) await expect(page.getByTestId(b)).toHaveCount(0);

    for (const v of ["list", "columns", "icons"]) {
      await page.getByTestId(`trash-view-${v}`).click();
      await expect(content).toHaveAttribute("data-view", v);
      await expect(page.getByTestId(`trash-view-${v}`)).toHaveAttribute("aria-checked", "true");
    }

    await folder.click();
    await expect(folder).toHaveAttribute("aria-selected", "true");
    await folder.dblclick();
    await expect(page.getByTestId("trash-title")).toContainText(FOLDER);
    await expect(page.getByTestId("trash-pathbar")).toContainText(FOLDER);
    const note = content.getByRole("option", { name: new RegExp(NOTE.replace(".", "\\.")) });
    await note.click();
    await page.keyboard.press("Space");
    const ql = page.getByTestId("trash-quicklook");
    await expect(ql).toBeVisible();
    await expect(ql).toContainText(XSS);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    expect(await ql.locator('img[src="x"]').count()).toBe(0);
    await expectNoAxeViolations(page, "Corbeille : Coup d'œil", '[data-testid="trash-app"]');
    await page.keyboard.press("Escape");
    await expect(ql).toHaveCount(0);

    // ⌘↑ (Ctrl↑ hors macOS) → dossier parent ; Précédent/Suivant.
    await content.focus();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowUp" : "Control+ArrowUp");
    await expect(content.getByRole("option", { name: new RegExp(FOLDER) })).toBeVisible();
    // Comme le Finder : ⌘↑ est une navigation (historique) → Précédent revient au dossier, Suivant ressort.
    await expect(page.getByTestId("trash-forward")).toBeDisabled();
    await page.getByTestId("trash-back").click();
    await expect(page.getByTestId("trash-title")).toContainText(FOLDER);
    await page.getByTestId("trash-forward").click();
    await expect(content.getByRole("option", { name: new RegExp(FOLDER) })).toBeVisible();
    await expectNoAxeViolations(page, "Corbeille", '[data-testid="trash-app"]');
    expect(errors).toEqual([]);
  });
});

test.describe("Corbeille (Admin)", () => {
  test("nouveau dossier, renommage en doublon → 409 + toast", async ({ page }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-corbeille").click();
    const ta = admin.getByTestId("trash-admin");
    await expect(ta).toBeVisible();
    const post = page.waitForResponse((r) => r.url().endsWith("/api/trash") && r.request().method() === "POST");
    await ta.getByTestId("trash-new-folder").click();
    const res = await post;
    expect(res.status(), await res.text()).toBe(201);
    const created = await res.json();
    ids.push(created.id);
    // Le nouveau dossier passe en renommage (ou Entrée l'y met) : nom déjà pris → 409 NAME_TAKEN.
    const input = ta.getByTestId("trash-rename-input");
    if ((await input.count()) === 0) {
      await ta.getByTestId(`trash-item-${created.id}`).click();
      await page.keyboard.press("Enter");
    }
    await input.fill(FOLDER.toUpperCase()); // insensible à la casse
    const patch = page.waitForResponse((r) => r.url().endsWith(`/api/trash/${created.id}`) && r.request().method() === "PATCH");
    await input.press("Enter");
    expect((await patch).status()).toBe(409);
    await expect(page.getByText("Un élément porte déjà ce nom dans ce dossier.")).toBeVisible();
  });
});
