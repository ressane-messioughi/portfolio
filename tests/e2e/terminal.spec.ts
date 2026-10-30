import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { SEEN_STATE, adminApi, loginAdmin } from "./helpers";

/** Q16 — Terminal (v1.6) : commandes intégrées, commandes du seed, commande créée dans Admin > Terminal. */

const PROMPT = "ressane@portfolio ~ %";
const E2E_PREFIX = "e2e-";

async function cleanup() {
  const api = await adminApi();
  const items = ((await (await api.get("/api/terminal/commands?status=all")).json()) as { items: Array<{ id: number; name: string }> }).items;
  for (const c of items.filter((c) => c.name.startsWith(E2E_PREFIX))) await api.delete(`/api/terminal/commands/${c.id}`);
  await api.dispose();
}

async function createCommand(api: APIRequestContext, data: Record<string, unknown>) {
  const res = await api.post("/api/terminal/commands", { data });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { id: number; name: string };
}

async function openTerminal(page: Page) {
  await page.goto("/#/terminal");
  const app = page.getByTestId("terminal-app");
  await expect(app).toBeVisible();
  return app;
}

async function run(page: Page, command: string) {
  const app = page.getByTestId("terminal-app");
  const before = await app.getByTestId("terminal-entry").count();
  const input = app.getByTestId("terminal-input");
  await input.fill(command);
  await input.press("Enter");
  await expect(app.getByTestId("terminal-entry")).toHaveCount(before + 1);
  return app.getByTestId("terminal-entry").last();
}

test.describe("Terminal — app publique", () => {
  test.beforeEach(cleanup);
  test.afterAll(cleanup);

  test("accès : Dock, invite, champ focalisé, sortie en role=log", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("dock-item-terminal").click();
    const app = page.getByTestId("terminal-app");
    await expect(app).toBeVisible();
    await expect(app).toContainText(PROMPT);
    await expect(app.getByTestId("terminal-input")).toHaveAccessibleName("Commande du terminal");
    await expect(app.getByTestId("terminal-output")).toHaveAttribute("role", "log");
  });

  test("help liste les intégrées et les commandes du seed ; whoami, ls ; commande inconnue", async ({ page }) => {
    await openTerminal(page);
    const help = await run(page, "help");
    for (const name of ["help", "clear", "whoami", "ls", "history", "about", "projets", "cv", "skills", "github", "linkedin", "contact", "blog"]) {
      await expect(help, `help ne mentionne pas « ${name} »`).toContainText(name);
    }
    expect((await (await run(page, "whoami")).innerText()).trim().length).toBeGreaterThan(PROMPT.length + 6);
    expect((await (await run(page, "ls")).innerText()).trim().length).toBeGreaterThan(PROMPT.length + 2);
    await expect(await run(page, "commande-bidon")).toContainText("zsh: command not found: commande-bidon");
  });

  test("clear et Ctrl+L vident la sortie ; Ctrl+C affiche ^C", async ({ page }) => {
    const app = await openTerminal(page);
    await run(page, "whoami");
    await app.getByTestId("terminal-input").fill("clear");
    await app.getByTestId("terminal-input").press("Enter");
    await expect(app.getByTestId("terminal-entry")).toHaveCount(0);
    await run(page, "whoami");
    await app.getByTestId("terminal-input").press("Control+l");
    await expect(app.getByTestId("terminal-entry")).toHaveCount(0);
    await app.getByTestId("terminal-input").fill("abc");
    await app.getByTestId("terminal-input").press("Control+c");
    await expect(app.getByTestId("terminal-output")).toContainText("^C");
  });

  test("historique (↑/↓, history) et complétion Tab", async ({ page }) => {
    const app = await openTerminal(page);
    const input = app.getByTestId("terminal-input");
    await run(page, "whoami");
    await run(page, "ls");
    await input.press("ArrowUp");
    await expect(input).toHaveValue("ls");
    await input.press("ArrowUp");
    await expect(input).toHaveValue("whoami");
    await input.press("ArrowDown");
    await expect(input).toHaveValue("ls");
    await input.fill("");
    const history = await run(page, "history");
    await expect(history).toContainText("whoami");
    await expect(history).toContainText("ls");

    // Un seul candidat → nom complet + espace.
    await input.fill("skil");
    await input.press("Tab");
    await expect(input).toHaveValue("skills ");
    // Plusieurs candidats (projets / alias projects) → pas de complétion arbitraire au-delà du préfixe commun.
    await input.fill("proj");
    await input.press("Tab");
    expect(["proj", "proje"]).toContain(await input.inputValue());
    await expect(input).toBeFocused(); // Tab ne fait pas sortir du champ
  });

  test("open-app (projets) et sequence (contact) ouvrent les fenêtres", async ({ page }) => {
    await openTerminal(page);
    await run(page, "projets");
    await expect(page.getByTestId("window-projects")).toBeVisible();
    await page.goto("/#/terminal");
    const entry = await run(page, "contact");
    await expect(entry).toContainText("Ouverture du formulaire de contact…");
    await expect(page.getByTestId("window-contact")).toBeVisible();
  });

  for (const name of ["github", "linkedin"] as const) {
    test(`open-url ${name} (seed v1.7, inSafari) : ouvre Safari interne, aucun onglet, pas de navigation`, async ({ page, context }) => {
      await page.route("**/api/github/profile", (route) => route.fulfill({ status: 502, contentType: "application/json", body: '{"error":{"code":"UPSTREAM_UNAVAILABLE","message":"x"}}' }));
      await openTerminal(page);
      await run(page, name);
      const safari = page.getByTestId("safari-app");
      await expect(safari).toBeVisible();
      await expect(safari).toHaveAttribute("data-site", name);
      expect(new URL(page.url()).hash).toMatch(/^#\/safari\//);
      expect(context.pages()).toHaveLength(1);
    });
  }

  test("print : couleurs en spans, HTML jamais interprété, espaces conservés ; désactivée = introuvable", async ({ page }) => {
    const api = await adminApi();
    await createCommand(api, {
      name: `${E2E_PREFIX}print`,
      action: { type: "print", lines: ["{green}vert{/} et {bold}gras{/}", '<img src=x onerror="window.__xss=1">', "    indenté", "{inconnu}brut"] },
    });
    await createCommand(api, { name: `${E2E_PREFIX}off`, enabled: false, action: { type: "print", lines: ["caché"] } });
    await api.dispose();

    await openTerminal(page);
    const entry = await run(page, `${E2E_PREFIX}print`);
    await expect(entry.locator("span", { hasText: /^vert$/ })).toHaveCount(1);
    await expect(entry).not.toContainText("{green}");
    await expect(entry).toContainText('<img src=x onerror="window.__xss=1">');
    await expect(entry.locator("img")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    expect(await entry.evaluate((el) => el.textContent ?? "")).toContain("    indenté");
    await expect(entry).toContainText("{inconnu}brut");

    await expect(await run(page, `${E2E_PREFIX}off`)).toContainText(`zsh: command not found: ${E2E_PREFIX}off`);
  });
});

test.describe("Admin > Terminal", () => {
  test.beforeEach(cleanup);
  test.afterAll(cleanup);

  async function openSection(page: Page) {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-terminal").click();
    await expect(admin.getByTestId("admin-section-terminal")).toBeVisible();
    await expect(admin.getByTestId("terminal-command-list")).toBeVisible();
    return admin;
  }

  test("la liste affiche les 8 commandes du seed", async ({ page }) => {
    const admin = await openSection(page);
    for (const name of ["about", "projets", "cv", "skills", "github", "linkedin", "contact", "blog"]) {
      await expect(admin.getByTestId(`terminal-command-row-${name}`)).toBeVisible();
    }
  });

  test("créer une commande print (aperçu, test local), l'exécuter dans le Terminal, la désactiver, la supprimer", async ({ page }) => {
    const admin = await openSection(page);
    const name = `${E2E_PREFIX}salut`;
    await admin.getByTestId("terminal-command-new").click();
    const form = admin.getByTestId("terminal-command-form");
    await expect(form).toBeVisible();
    await form.getByTestId("terminal-command-name").fill(name);
    await form.getByTestId("terminal-command-description").fill("Commande e2e");
    await form.getByTestId("terminal-action-type").selectOption("print");
    await form.getByTestId("terminal-action-lines").fill("{green}Bonjour e2e{/}\n  ligne indentée");
    await expect(form.getByTestId("terminal-action-preview")).toContainText("Bonjour e2e");
    await form.getByTestId("terminal-command-test").click();
    await expect(form.getByTestId("terminal-command-test-output")).toContainText("Bonjour e2e");

    const save = page.waitForResponse((r) => r.url().includes("/api/terminal/commands") && r.request().method() === "POST");
    await form.getByTestId("terminal-command-save").click();
    const saved = await save;
    expect(saved.status(), await saved.text()).toBe(201);
    expect(((await saved.json()) as { action: { lines: string[] } }).action.lines).toEqual(["{green}Bonjour e2e{/}", "  ligne indentée"]);
    await expect(admin.getByTestId(`terminal-command-row-${name}`)).toBeVisible();

    // Exécution côté visiteur (autre contexte).
    const visitor = await page.context().browser()!.newContext({ viewport: { width: 1440, height: 900 }, storageState: SEEN_STATE });
    const vpage = await visitor.newPage();
    await openTerminal(vpage);
    await expect(await run(vpage, name)).toContainText("Bonjour e2e");

    // Désactivation → introuvable pour le visiteur.
    const sw = admin.getByTestId(`terminal-command-enabled-${name}`);
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await vpage.reload();
    await expect(vpage.getByTestId("terminal-app")).toBeVisible();
    await expect(await run(vpage, name)).toContainText(`zsh: command not found: ${name}`);
    await visitor.close();

    // Suppression avec confirmation.
    await admin.getByTestId(`terminal-command-delete-${name}`).click();
    await page.getByTestId("confirm-accept").click();
    await expect(admin.getByTestId(`terminal-command-row-${name}`)).toHaveCount(0);
  });

  test("nom réservé et nom déjà pris : erreur sur le champ, rien n'est créé", async ({ page }) => {
    const admin = await openSection(page);
    await admin.getByTestId("terminal-command-new").click();
    const form = admin.getByTestId("terminal-command-form");
    await form.getByTestId("terminal-action-type").selectOption("print");
    await form.getByTestId("terminal-action-lines").fill("x");

    await form.getByTestId("terminal-command-name").fill("help");
    await form.getByTestId("terminal-command-save").click();
    await expect(form.getByTestId("terminal-command-name-error")).toContainText("réservé");

    await form.getByTestId("terminal-command-name").fill("cv");
    await form.getByTestId("terminal-command-save").click();
    await expect(form.getByTestId("terminal-command-name-error")).toBeVisible();
    await expect(form.getByTestId("terminal-command-name-error")).not.toContainText("réservé");

    const api = await adminApi();
    const items = ((await (await api.get("/api/terminal/commands?status=all")).json()) as { items: Array<{ name: string }> }).items;
    expect(items.filter((c) => c.name.startsWith(E2E_PREFIX))).toHaveLength(0);
    expect(items.map((c) => c.name)).not.toContain("help");
    await api.dispose();
  });

  test("séquence (print + open-app) créée dans l'Admin puis exécutée", async ({ page }) => {
    const admin = await openSection(page);
    const name = `${E2E_PREFIX}seq`;
    await admin.getByTestId("terminal-command-new").click();
    const form = admin.getByTestId("terminal-command-form");
    await form.getByTestId("terminal-command-name").fill(name);
    await form.getByTestId("terminal-action-type").selectOption("sequence");
    await expect(form.getByTestId("terminal-sequence")).toBeVisible();
    if ((await form.getByTestId("terminal-step-0-type").count()) === 0) await form.getByTestId("terminal-step-add").click();
    await form.getByTestId("terminal-step-0-type").selectOption("print");
    await form.getByTestId("terminal-step-0-lines").fill("Séquence e2e");
    await form.getByTestId("terminal-step-add").click();
    await form.getByTestId("terminal-step-1-type").selectOption("open-app");
    await form.getByTestId("terminal-step-1-app").selectOption("blog");
    const save = page.waitForResponse((r) => r.url().includes("/api/terminal/commands") && r.request().method() === "POST");
    await form.getByTestId("terminal-command-save").click();
    expect((await save).status()).toBe(201);

    await openTerminal(page);
    await expect(await run(page, name)).toContainText("Séquence e2e");
    await expect(page.getByTestId("window-blog")).toBeVisible();
  });
});
