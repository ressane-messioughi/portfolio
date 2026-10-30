import { expect, request, test, type APIRequestContext, type Page } from "@playwright/test";
import { API_URL, adminApi, loginAdmin } from "./helpers";

/** Q34 (easter eggs) — API v1.10 §6 decies, CONTENT §13 : Konami, mot, clics, terminal caché, once, Tester sans compteur. */

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const letters = (n = 6) => Array.from({ length: n }, () => "abcdefghijklmnopqrstuvwxyz"[Math.floor(Math.random() * 26)]).join("");
const HITS = /\/api\/easter-eggs\/\d+\/hits$/;

let api: APIRequestContext;
const created: number[] = [];
test.beforeAll(async () => {
  api = await adminApi();
});
test.afterAll(async () => {
  for (const id of created) await api.delete(`/api/easter-eggs/${id}`);
  await api.dispose();
});
async function createEgg(body: Record<string, unknown>) {
  const r = await api.post("/api/easter-eggs", { data: body });
  expect(r.status(), await r.text()).toBe(201);
  const egg = await r.json();
  created.push(egg.id);
  return egg as { id: number; name: string };
}
/** Compte les POST …/hits émis par la page. */
function hitLog(page: Page) {
  const hits: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && HITS.test(new URL(r.url()).pathname)) hits.push(r.url());
  });
  return hits;
}
async function onDesktop(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("desktop")).toBeVisible();
  await page.waitForLoadState("networkidle"); // gestionnaire d'eggs chargé en différé
  await page.getByTestId("desktop").click({ position: { x: 700, y: 450 } });
}

test.describe("Easter eggs publics", () => {
  test("Konami (egg seed) → confettis + notification « Code Konami », POST hits", async ({ page }) => {
    const hits = hitLog(page);
    await onDesktop(page);
    for (const k of KONAMI) await page.keyboard.press(k);
    await expect(page.getByTestId("effect-overlay")).toHaveAttribute("data-effect", "confetti");
    await expect(page.getByTestId("toast-info").filter({ hasText: "Code Konami" })).toBeVisible();
    await expect.poll(() => hits.length).toBe(1);
  });

  test("mot tapé n'importe où sur le bureau (« ressane », insensible à la casse) → pluie d'emoji ; ignoré dans un champ", async ({ page }) => {
    await onDesktop(page);
    await page.keyboard.type("RESSANE");
    await expect(page.getByTestId("fx-rain")).toBeVisible();
    await expect(page.getByTestId("fx-rain")).toHaveCount(0, { timeout: 8_000 });
    await page.goto("/#/contact");
    const field = page.getByTestId("window-contact").locator("input, textarea").first();
    await field.click();
    await page.keyboard.type("ressane");
    await page.waitForTimeout(500);
    await expect(page.getByTestId("fx-rain")).toHaveCount(0);
  });

  test("5 clics sur le logo de la barre de menus en moins de 3 s → effet rainbow ; 4 clics → rien", async ({ page }) => {
    await onDesktop(page);
    const logo = page.locator('[data-egg-target="menubar:logo"]');
    await expect(logo).toBeVisible();
    for (let i = 0; i < 4; i++) await logo.click();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(3_200);
    await expect(page.getByTestId("effect-overlay")).toHaveCount(0);
    for (let i = 0; i < 5; i++) await logo.click();
    await expect(page.getByTestId("effect-overlay")).toHaveAttribute("data-effect", "rainbow");
  });

  test("egg `terminal` caché : exécuté par le Terminal, absent de help / ls", async ({ page }) => {
    const command = `oeuf-${letters()}`;
    await createEgg({ name: `Caché ${command}`, trigger: { type: "terminal", command, hidden: true }, steps: [{ action: { type: "print", lines: ["Œuf trouvé !"] }, delayMs: 0 }] });
    const hits = hitLog(page);
    await page.goto("/#/terminal");
    const app = page.getByTestId("terminal-app");
    const input = app.getByTestId("terminal-input");
    const run = async (c: string) => {
      const n = await app.getByTestId("terminal-entry").count();
      await input.fill(c);
      await input.press("Enter");
      await expect.poll(() => app.getByTestId("terminal-entry").count()).toBeGreaterThan(n);
      await page.waitForTimeout(300);
      return (await app.getByTestId("terminal-entry").allInnerTexts()).slice(n).join("\n");
    };
    expect(await run(command)).toContain("Œuf trouvé !");
    await expect.poll(() => hits.length).toBe(1);
    expect(await run("help")).not.toContain(command);
    expect(await run("ls")).not.toContain(command);
  });

  test("frequency once : une seule fois par visiteur (localStorage egg_seen, même après rechargement)", async ({ page }) => {
    const word = `une${letters(5)}`;
    const title = `Une fois ${word}`;
    await createEgg({ name: title, frequency: "once", trigger: { type: "word", word }, steps: [{ action: { type: "notify", title, body: "", iconUrl: null, durationMs: 2000 }, delayMs: 0 }] });
    const hits = hitLog(page);
    await onDesktop(page);
    const toast = page.getByTestId("toast-info").filter({ hasText: title });
    await page.keyboard.type(word);
    await expect(toast).toBeVisible();
    await expect(toast).toHaveCount(0, { timeout: 8_000 });
    await page.keyboard.type(word);
    await page.waitForTimeout(800);
    await expect(toast).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("egg_seen"))).toBeTruthy();
    await onDesktop(page);
    await page.keyboard.type(word);
    await page.waitForTimeout(800);
    await expect(toast).toHaveCount(0);
    expect(hits).toHaveLength(1);
  });

  test("étapes chaînées avec délai : splash après notify ; Échap ferme le splash et interrompt les étapes restantes", async ({ page }) => {
    const word = `suite${letters(5)}`;
    await createEgg({
      name: `Suite ${word}`,
      trigger: { type: "word", word },
      steps: [
        { action: { type: "notify", title: `Etape 1 ${word}`, body: "", iconUrl: null, durationMs: 2000 }, delayMs: 0 },
        { action: { type: "splash", title: `Splash ${word}`, text: "<b>texte brut</b>", theme: "accent", durationMs: null }, delayMs: 600 },
        { action: { type: "notify", title: `Etape 3 ${word}`, body: "", iconUrl: null, durationMs: 2000 }, delayMs: 3000 },
      ],
    });
    await onDesktop(page);
    await page.keyboard.type(word);
    await expect(page.getByTestId("toast-info").filter({ hasText: `Etape 1 ${word}` })).toBeVisible();
    const splash = page.getByTestId("fx-splash");
    await expect(splash).toBeVisible();
    await expect(splash).toHaveAttribute("role", "dialog");
    await expect(splash).toContainText("<b>texte brut</b>"); // rendu en texte, jamais en HTML
    await expect(splash.locator("b")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(splash).toHaveCount(0);
    await page.waitForTimeout(3_500);
    await expect(page.getByTestId("toast-info").filter({ hasText: `Etape 3 ${word}` })).toHaveCount(0);
  });

  test("session admin active : egg déclenché mais aucun POST hits", async ({ page }) => {
    await loginAdmin(page);
    const hits = hitLog(page);
    await onDesktop(page);
    for (const k of KONAMI) await page.keyboard.press(k);
    await expect(page.getByTestId("toast-info").filter({ hasText: "Code Konami" })).toBeVisible();
    await page.waitForTimeout(800);
    expect(hits).toEqual([]);
  });
});

test.describe("Admin > Easter eggs", () => {
  test("liste avec compteur ; « Tester » exécute sans POST hits ni incrément ; remise à zéro", async ({ page }) => {
    const word = `test${letters(5)}`;
    const egg = await createEgg({ name: `Testable ${word}`, trigger: { type: "word", word }, steps: [{ action: { type: "notify", title: `Testé ${word}`, body: "", iconUrl: null, durationMs: 3000 }, delayMs: 0 }] });
    const anon = await request.newContext({ baseURL: API_URL });
    expect((await anon.post(`/api/easter-eggs/${egg.id}/hits`)).status()).toBe(204);
    await anon.dispose();
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-eggs").click();
    const section = page.getByTestId("admin-section-eggs");
    await expect(section).toBeVisible();
    const row = section.getByTestId("egg-row").filter({ hasText: egg.name });
    await expect(row).toBeVisible();
    await expect(row.getByTestId("egg-hits")).toContainText("1");
    const hits = hitLog(page);
    await row.getByRole("button", { name: `Tester ${egg.name}` }).click();
    await expect(page.getByTestId("toast-info").filter({ hasText: `Testé ${word}` })).toBeVisible();
    await page.waitForTimeout(800);
    expect(hits, "Tester : jamais de compteur").toEqual([]);
    const after = ((await (await api.get("/api/easter-eggs?status=all")).json()).items as Array<{ id: number; hitCount: number }>).find((e) => e.id === egg.id)!;
    expect(after.hitCount).toBe(1);
    await row.getByRole("button", { name: `Remettre à zéro le compteur de ${egg.name}` }).click();
    await expect(row.getByTestId("egg-hits")).toContainText("0");
  });

  test("éditeur : préréglage Konami → 409 TRIGGER_TAKEN affiché (séquence du seed déjà prise)", async ({ page }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-eggs").click();
    await page.getByTestId("egg-new").click();
    const editor = page.getByTestId("egg-editor");
    await editor.getByTestId("egg-name").fill(`Konami bis ${letters()}`);
    await editor.getByTestId("egg-trigger-type").selectOption("keys");
    await editor.getByTestId("egg-konami").click();
    await editor.getByTestId("egg-save").click();
    await expect(editor.getByTestId("egg-trigger-error")).toBeVisible();
  });
});
