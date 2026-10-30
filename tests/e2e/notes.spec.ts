import { expect, request, test, type BrowserContext } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { API_URL, adminApi, unique } from "./helpers";

/**
 * Q45 (partie Notes) — app « Notes » / recommandations (API v1.11 §6 quattuordecies, A6, F67) :
 * envoi → message du serveur, case de consentement non pré-cochée, pot de miel invisible, modération Admin → affichage public,
 * formulaire bloqué dans le replay (data-rr-block).
 */

const TEXT = "Ressane a été un stagiaire remarquable : autonome, rigoureux et toujours de bonne humeur. Je le recommande vivement.";
const MSG = "Merci ! Votre recommandation sera visible après validation par Ressane.";
const asHuman = (context: BrowserContext) =>
  context.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }));

test.describe("Notes : recommandations", () => {
  test("formulaire : consentement non coché, pot de miel invisible, compteur 50..2000, envoi → message serveur ; axe", async ({ page }) => {
    const name = unique("Alice");
    await page.goto("/#/notes");
    await page.getByRole("button", { name: /Recommander Ressane/ }).click();
    const form = page.getByTestId("notes-form");
    await expect(form).toBeVisible();
    await expect(form).toHaveAttribute("data-rr-block", /.*/);
    await expect(page.getByTestId("notes-consent")).not.toBeChecked();
    const honeypot = page.locator("#notes-website");
    await expect(honeypot).toHaveAttribute("tabindex", "-1");
    await expect(honeypot, "pot de miel hors de la vue").not.toBeInViewport();
    await page.getByTestId("notes-name").fill(name);
    await page.getByTestId("notes-role").fill("Tutrice de stage, Exemple SA");
    await page.getByTestId("notes-relation").selectOption("trainer");
    await page.getByTestId("notes-text").fill("Trop court");
    await expect(page.getByTestId("notes-counter")).toContainText("10");
    await page.getByTestId("notes-text").fill(TEXT);
    await expect(page.getByTestId("notes-counter")).toContainText(String(TEXT.length));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Notes : formulaire", '[data-testid="notes-form"]');
    // Sans consentement : pas d'envoi accepté.
    const posts: number[] = [];
    page.on("response", (r) => {
      if (new URL(r.url()).pathname === "/api/recommendations" && r.request().method() === "POST") posts.push(r.status());
    });
    await page.getByTestId("notes-submit").click();
    await page.waitForTimeout(500);
    expect(posts.filter((s) => s === 201)).toEqual([]);
    await page.getByTestId("notes-consent").check();
    const sent = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/recommendations" && r.request().method() === "POST");
    await page.getByTestId("notes-submit").click();
    const res = await sent;
    expect(res.status()).toBe(201);
    const body = JSON.parse(res.request().postData() ?? "{}");
    expect(body).toMatchObject({ name, publishConsent: true, website: "" });
    await expect(page.getByTestId("notes-sent")).toContainText(MSG);
  });

  test("modération : en attente → invisible ; approuvée (puis mise en avant) → affichée dans Notes, sans e-mail", async ({ page }) => {
    const name = unique("Bruno");
    const anon = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Origin: `http://localhost:${process.env.E2E_WEB_PORT ?? "5181"}`, "Sec-Fetch-Site": "same-origin" } });
    const r = await anon.post("/api/recommendations", {
      data: { name, role: "Client, Boulangerie Test", relation: "client", text: TEXT, email: "bruno@exemple.org", publishConsent: true, website: "" },
    });
    expect(r.status(), await r.text()).toBe(201);
    await anon.dispose();
    const api = await adminApi();
    try {
      await page.goto("/#/notes");
      await page.waitForLoadState("networkidle");
      await expect(page.getByText(name)).toHaveCount(0);
      const items = (await (await api.get("/api/recommendations?status=pending")).json()).items as Array<{ id: number; name: string }>;
      const mine = items.find((x) => x.name === name)!;
      expect((await api.patch(`/api/recommendations/${mine.id}`, { data: { status: "approved", featured: true } })).status()).toBe(200);
      const listed = page.waitForResponse((x) => new URL(x.url()).pathname === "/api/recommendations" && x.request().method() === "GET");
      await page.reload();
      const pub = await (await listed).text();
      expect(pub).not.toContain("bruno@exemple.org");
      await expect(page.getByText(name).first()).toBeVisible();
      await expect(page.locator("body")).not.toContainText("bruno@exemple.org");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await expectNoAxeViolations(page, "Notes : liste", '[data-testid="window-notes"]');
      await api.delete(`/api/recommendations/${mine.id}`);
    } finally {
      await api.dispose();
    }
  });

  test("lien LinkedIn affiché avec rel noopener noreferrer nofollow ugc", async ({ page }) => {
    const name = unique("Chloe");
    const api = await adminApi();
    const anon = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { Origin: `http://localhost:${process.env.E2E_WEB_PORT ?? "5181"}`, "Sec-Fetch-Site": "same-origin" } });
    try {
      await anon.post("/api/recommendations", { data: { name, role: "Collègue", relation: "colleague", text: TEXT, linkedinUrl: "https://www.linkedin.com/in/chloe-test", publishConsent: true, website: "" } });
      const mine = ((await (await api.get("/api/recommendations?status=pending")).json()).items as Array<{ id: number; name: string }>).find((x) => x.name === name)!;
      await api.patch(`/api/recommendations/${mine.id}`, { data: { status: "approved" } });
      await page.goto("/#/notes");
      await page.getByText(name).first().click();
      const link = page.locator('a[href="https://www.linkedin.com/in/chloe-test"]').first();
      await expect(link).toBeVisible();
      for (const v of ["noopener", "noreferrer", "nofollow", "ugc"]) await expect(link).toHaveAttribute("rel", new RegExp(`\\b${v}\\b`));
      await api.delete(`/api/recommendations/${mine.id}`);
    } finally {
      await anon.dispose();
      await api.dispose();
    }
  });

  test("replay : saisie du formulaire de recommandation absente des chunks stockés", async ({ page, context }) => {
    test.setTimeout(90_000);
    await asHuman(context);
    const W = `TEMOINNOTES${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const ids = new Set<string>();
    page.on("request", (r) => {
      const m = /\/api\/replays\/([0-9a-f-]{36})\/chunks/.exec(r.url());
      if (m && r.method() === "POST") ids.add(m[1]);
    });
    await page.goto("/#/notes");
    await page.getByRole("button", { name: /Recommander Ressane/ }).click();
    await page.getByTestId("notes-name").fill(W);
    await page.getByTestId("notes-text").fill(`${W} ${TEXT}`);
    await page.waitForTimeout(20_000);
    await expect.poll(() => ids.size, { timeout: 30_000 }).toBeGreaterThan(0);
    const api = await adminApi();
    try {
      for (const id of ids) {
        let from: number | null = 0;
        while (from !== null) {
          const res = await api.get(`/api/replays/${id}?fromSeq=${from}`);
          const j = (await res.json()) as { events: unknown[]; nextSeq: number | null };
          expect(JSON.stringify(j.events)).not.toContain(W);
          from = j.nextSeq;
        }
      }
    } finally {
      await api.dispose();
    }
  });
});
