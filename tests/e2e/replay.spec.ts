import { expect, request, test, type BrowserContext, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";
import { API_URL, adminApi, loginAdmin } from "./helpers";

/**
 * Q38 (replay + parcours) — API v1.10 §6 duodecies.
 * Les chunks rrweb partent toutes les 15 s : chaque test intercepte les POST /api/replays/<id>/chunks, les décompresse
 * et cherche des textes témoins (jamais présents si le masquage / blocage est correct).
 */

const MOD = process.platform === "darwin" ? "Meta" : "Control";
const FLUSH_MS = 20_000;

const asHuman = (context: BrowserContext) =>
  context.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false, configurable: true }));

/** Capture les chunks (décompressés) et les événements de parcours. */
function capture(page: Page) {
  const chunks: string[] = [];
  const ids = new Set<string>();
  const journey: unknown[] = [];
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (r.method() !== "POST") return;
    const m = /^\/api\/replays\/([0-9a-f-]{36})\/chunks$/.exec(p);
    if (m) {
      chunks.push(m[1]); // corps Blob non exposé par Playwright : contenu relu côté serveur (serverText)
      ids.add(m[1]);
    }
    if (/^\/api\/visits\/[0-9a-f-]{36}\/events$/.test(p)) journey.push(...((r.postDataJSON() as { events: unknown[] })?.events ?? []));
  });
  return { chunks, journey, ids };
}
/** Contenu effectivement stocké par le serveur pour ces sessions (GET admin paginé). */
async function serverText(ids: Iterable<string>) {
  const api = await adminApi();
  const out: string[] = [];
  try {
    for (const id of ids) {
      let from: number | null = 0;
      while (from !== null) {
        const res = await api.get(`/api/replays/${id}?fromSeq=${from}`);
        expect(res.status(), `GET replay ${id}`).toBe(200);
        const j = (await res.json()) as { events: unknown[]; nextSeq: number | null };
        out.push(JSON.stringify(j.events));
        from = j.nextSeq;
      }
    }
  } finally {
    await api.dispose();
  }
  return out.join("\n");
}
const witness = (tag: string) => `TEMOIN${tag}${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
async function startVisit(page: Page) {
  const res = page.waitForResponse((r) => r.url().endsWith("/api/visits") && r.request().method() === "POST", { timeout: 15_000 });
  await page.goto("/");
  await expect(page.getByTestId("desktop")).toBeVisible();
  return ((await (await res).json()) as { visitId: string }).visitId;
}
async function mockSafari(context: BrowserContext, title: string) {
  await context.route("**/api/browser/check**", (route) => {
    const url = new URL(route.request().url()).searchParams.get("url") ?? "";
    return route.fulfill({ json: { url, finalUrl: url, embeddable: true, reason: "ok", status: 200, title } });
  });
  await context.route(/^https:\/\/exemple\.org\//, (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><title>${title}</title><p>CONTENU-TIERS</p>` }));
}

// Isolation : état serveur connu avant chaque test de replay, quel que soit l'ordre des specs
// (analytics et replay actifs, quota par défaut).
test.beforeEach(async () => {
  const api = await adminApi();
  try {
    const r = await api.patch("/api/settings", { data: { analytics: { enabled: true, replayEnabled: true, replayQuotaMb: 1024 } } });
    expect(r.status(), await r.text()).toBe(200);
  } finally {
    await api.dispose();
  }
});

test.describe("Replay : masquage et blocage (texte témoin absent des chunks)", () => {
  test.setTimeout(120_000);

  test("v1.11 « tout voir » : saisies Terminal, Safari (query), titre d'onglet et Spotlight VISIBLES ; mot de passe, chat, Contact, connexion ABSENTS ; iframes non capturées", async ({ page, context }) => {
    await asHuman(context);
    const SEEN = { field: witness("CHAMP"), query: witness("QUERY"), title: witness("TITRE"), spot: witness("SPOT"), text: witness("TEXTE") };
    const HIDDEN = { password: witness("MDP"), chat: witness("CHAT"), contact: witness("CONTACT"), login: witness("LOGIN") };
    await mockSafari(context, SEEN.title);
    await context.route("**/api/chat/**", (r) => (r.request().method() === "GET" ? r.continue() : r.fulfill({ status: 503, json: { error: { code: "X", message: "simulé" } } })));
    await context.route("**/api/auth/login", (r) => r.fulfill({ status: 401, json: { error: { code: "INVALID_CREDENTIALS", message: "Identifiants incorrects." } } }));
    const cap = capture(page);
    await startVisit(page);

    // maskInputOptions.password : un champ mot de passe hors zone bloquée reste masqué, un champ texte voisin est visible.
    await page.evaluate(() => {
      const box = document.createElement("div");
      box.innerHTML = '<input data-testid="qa-text" type="text" aria-label="texte"><input data-testid="qa-pwd" type="password" aria-label="mot de passe">';
      box.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:99999";
      document.body.appendChild(box);
    });
    await page.getByTestId("qa-text").fill(SEEN.text);
    await page.getByTestId("qa-pwd").fill(HIDDEN.password);

    // Spotlight
    await page.getByTestId("desktop").click({ position: { x: 700, y: 450 } });
    await page.keyboard.press(`${MOD}+k`);
    await page.getByTestId("spotlight-input").fill(SEEN.spot);
    await page.waitForTimeout(300);
    await page.keyboard.press("Escape");

    // Terminal : commande + champ en cours de saisie
    await page.goto("/#/terminal");
    await page.getByTestId("terminal-input").fill("whoami");
    await page.getByTestId("terminal-input").press("Enter");
    await page.getByTestId("terminal-input").fill(SEEN.field);

    // Safari : recherche avec query + titre d'onglet
    await page.goto("/#/safari");
    const address = page.getByTestId("safari-address");
    await address.fill(`https://exemple.org/page?q=${SEEN.query}`);
    await address.press("Enter");
    await page.getByTestId("safari-new-tab").click(); // la barre d'onglets n'apparaît qu'à partir de 2 onglets
    await expect(page.getByTestId("safari-tab").first()).toContainText(SEEN.title);

    // Zones bloquées : Messages, Contact, connexion
    await page.goto("/#/messages");
    await page.getByTestId("chat-input").fill(HIDDEN.chat);
    await page.goto("/#/contact");
    await page.getByTestId("contact-message").fill(HIDDEN.contact);
    await page.getByTestId("contact-subject").fill(HIDDEN.contact);
    await page.goto("/#/admin");
    await page.getByTestId("login-email").fill(`${HIDDEN.login}@exemple.org`);

    // CV : PDF (iframe de même origine) bloqué
    await page.goto("/#/cv");
    await page.waitForTimeout(FLUSH_MS);
    await expect.poll(() => cap.chunks.length, { timeout: 30_000 }).toBeGreaterThan(0);
    const all = await serverText(cap.ids);
    expect(all.length).toBeGreaterThan(100);
    for (const [k, v] of Object.entries(SEEN)) expect(all.includes(v), `témoin ${k} attendu dans le replay (v1.11)`).toBe(true);
    for (const [k, v] of Object.entries(HIDDEN)) expect(all.includes(v), `témoin ${k} présent dans le replay`).toBe(false);
    expect(all, "contenu des pages tierces jamais capturé").not.toContain("CONTENU-TIERS");
    expect(all, "aucune iframe sérialisée avec un src (Safari, YouTube, badge, PDF, Aperçu)").not.toMatch(/"tagName":"iframe","attributes":\{[^}]*"src"/);
    expect(all, "zones bloquées présentes en placeholder").toMatch(/rr_width|rr-block|data-rr-block/);
    expect(all, "sortie du Terminal visible (whoami)").toMatch(/ressane/i);
    // Événements personnalisés v1.11 (type 5 = Custom) : wallpaper au démarrage, frame à l'affichage de l'iframe Safari.
    const events = all.split("\n").flatMap((l) => JSON.parse(l) as Array<{ type: number; data?: { tag?: string; payload?: Record<string, unknown> } }>);
    const custom = events.filter((e) => e.type === 5);
    const wall = custom.find((e) => e.data?.tag === "wallpaper");
    expect(wall, "événement wallpaper").toBeTruthy();
    expect(Object.keys(wall!.data!.payload ?? {}).sort()).toEqual(["mode", "scene", "url"]);
    const url = wall!.data!.payload!.url as string | null;
    if (url !== null) expect(url).toMatch(/^\/(uploads|assets)\//);
    const frame = custom.find((e) => e.data?.tag === "frame");
    expect(frame, "événement frame (iframe Safari)").toBeTruthy();
    expect(frame!.data!.payload).toMatchObject({ url: `https://exemple.org/page?q=${SEEN.query}`, title: SEEN.title });
    expect((frame!.data!.payload!.url as string).length).toBeLessThanOrEqual(2000);
    // Parcours (inchangé) : URL Safari sans query
    expect(JSON.stringify(cap.journey)).not.toContain(SEEN.query);
  });

  test("frame.url (R-29) : sans identifiants ni paramètres secrets (query et fragment k=v), le reste visible ; titre ≤ 200", async ({ page, context }) => {
    await asHuman(context);
    await mockSafari(context, "T".repeat(260));
    const cap = capture(page);
    await startVisit(page);
    await page.goto("/#/safari");
    const address = page.getByTestId("safari-address");
    const SECRETS = ["SECRETTOKEN1", "SECRETCODE2", "SECRETPWD3", "SECRETSESS4", "SECRETKEY5", "SECRETAUTH6", "SECRETSEC7", "SECRETSIG8", "SECRETJWT9", "SECRETFRAG10"];
    const url =
      "https://alice:motdepasse@exemple.org/compte/profil?page=2&access_token=SECRETTOKEN1&Code=SECRETCODE2&user_password=SECRETPWD3&SESSIONID=SECRETSESS4" +
      "&apiKey=SECRETKEY5&oauth=SECRETAUTH6&client_secret=SECRETSEC7&X-Amz-Signature=SECRETSIG8&jwt=SECRETJWT9&q=visible#id_token=SECRETFRAG10&onglet=infos";
    await address.fill(url);
    await address.press("Enter");
    await page.waitForTimeout(FLUSH_MS);
    await expect.poll(() => cap.chunks.length, { timeout: 30_000 }).toBeGreaterThan(0);
    const all = await serverText(cap.ids);
    // Barre d'adresse rejouée (correctif frontend R-29) : ni user:pass@ ni valeur secrète dans AUCUN événement stocké ; le reste visible.
    expect(all, "identifiants dans le replay").not.toContain("alice:motdepasse");
    for (const sec of SECRETS) expect(all, `secret ${sec} présent dans le replay`).not.toContain(sec);
    expect(all).toContain("[masqué]");
    expect(all).toContain("exemple.org/compte/profil?page=2");
    const frames = all
      .split("\n")
      .flatMap((l) => JSON.parse(l) as Array<{ type: number; data?: { tag?: string; payload?: { url: string; title: string } } }>)
      .filter((e) => e.type === 5 && e.data?.tag === "frame");
    expect(frames.length, "événement frame").toBeGreaterThan(0);
    const framesText = JSON.stringify(frames);
    expect(framesText).not.toContain("alice:motdepasse");
    for (const sec of SECRETS) expect(framesText, `secret ${sec} présent dans frame.url`).not.toContain(sec);
    for (const f of frames) {
      const u = new URL(f.data!.payload!.url);
      expect(u.username + u.password).toBe("");
      expect(u.pathname).toBe("/compte/profil");
      expect(u.searchParams.get("page")).toBe("2");
      expect(u.searchParams.get("q")).toBe("visible");
      expect(u.hash).toContain("onglet=infos");
      expect(f.data!.payload!.title.length).toBeLessThanOrEqual(200);
    }
  });

  test("R-30 : champs autocomplete sensibles et data-sensitive masqués, champ ordinaire visible", async ({ page, context }) => {
    await asHuman(context);
    const cap = capture(page);
    await startVisit(page);
    const W = { otp: witness("OTP"), card: witness("CARTE"), np: witness("NEWPWD"), sens: witness("SENSIBLE"), plain: witness("ORDINAIRE") };
    await page.evaluate(() => {
      const box = document.createElement("div");
      box.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:99999";
      box.innerHTML = [
        '<input data-testid="f-otp" autocomplete="one-time-code" aria-label="code">',
        '<input data-testid="f-card" autocomplete="cc-number" aria-label="carte">',
        '<input data-testid="f-np" type="text" autocomplete="new-password" aria-label="nouveau">',
        '<input data-testid="f-sens" type="text" data-sensitive aria-label="sensible">',
        '<input data-testid="f-plain" type="text" aria-label="ordinaire">',
      ].join("");
      document.body.appendChild(box);
    });
    await page.getByTestId("f-otp").fill(W.otp);
    await page.getByTestId("f-card").fill(W.card);
    await page.getByTestId("f-np").fill(W.np);
    await page.getByTestId("f-sens").fill(W.sens);
    await page.getByTestId("f-plain").fill(W.plain);
    await page.waitForTimeout(FLUSH_MS);
    await expect.poll(() => cap.chunks.length, { timeout: 30_000 }).toBeGreaterThan(0);
    const all = await serverText(cap.ids);
    for (const k of ["otp", "card", "np", "sens"] as const) expect(all, `champ ${k} non masqué`).not.toContain(W[k]);
    expect(all, "champ ordinaire visible (v1.11)").toContain(W.plain);
  });

  test("session admin : aucun chunk ni événement de parcours ; connexion en cours de visite → arrêt immédiat", async ({ page, context }) => {
    await asHuman(context);
    const cap = capture(page);
    await startVisit(page);
    await loginAdmin(page);
    const n = { chunks: cap.chunks.length, journey: cap.journey.length };
    await page.goto("/#/projets");
    await page.waitForTimeout(FLUSH_MS);
    expect(cap.chunks.length, "aucun nouveau chunk après la connexion admin").toBe(n.chunks);
    expect(cap.journey.length).toBe(n.journey);
    await page.reload();
    await page.waitForTimeout(FLUSH_MS);
    expect(cap.chunks.length, "jeton présent : jamais d'enregistrement").toBe(n.chunks);
  });

  test("Sec-GPC n'est pas une opposition : replay enregistré", async ({ page, context }) => {
    await asHuman(context);
    await context.setExtraHTTPHeaders({ "Sec-GPC": "1", DNT: "1" });
    const cap = capture(page);
    await startVisit(page);
    await page.waitForTimeout(FLUSH_MS);
    await expect.poll(() => cap.chunks.length, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(await context.cookies()).toEqual([]);
  });
});

test.describe("S-21 : profondeur ≤ 64 sur un vrai FullSnapshot du portfolio", () => {
  test("bureau + fenêtres ouvertes : tous les chunks acceptés (204), FullSnapshot stocké, profondeur mesurée < 64", async ({ page, context }) => {
    test.setTimeout(120_000);
    await asHuman(context);
    const statuses: number[] = [];
    const ids = new Set<string>();
    page.on("response", (r) => {
      const m = /\/api\/replays\/([0-9a-f-]{36})\/chunks/.exec(r.url());
      if (m && r.request().method() === "POST") {
        statuses.push(r.status());
        ids.add(m[1]);
      }
    });
    await startVisit(page);
    for (const app of ["projets", "terminal", "safari", "admin"]) {
      await page.evaluate((h) => (location.hash = h), `#/${app}`);
      await page.waitForTimeout(800);
    }
    await page.waitForTimeout(FLUSH_MS);
    await expect.poll(() => statuses.length, { timeout: 20_000 }).toBeGreaterThan(0);
    expect(statuses.filter((x) => x !== 204), "chunks refusés").toEqual([]);
    const events = (await serverText(ids)).split("\n").flatMap((l) => JSON.parse(l) as Array<{ type: number; data?: { node?: unknown } }>);
    const full = events.filter((e) => e.type === 2);
    expect(full.length, "FullSnapshot présent").toBeGreaterThan(0);
    const depth = (v: unknown): number => (v && typeof v === "object" ? 1 + Math.max(0, ...Object.values(v as object).map(depth)) : 0);
    const d = Math.max(...full.map((e) => depth(e)));
    console.log(`[S-21] FullSnapshot réel : ${full.length} snapshot(s), profondeur JSON max = ${d}, ${statuses.length} chunk(s) tous 204`);
    expect(d).toBeLessThanOrEqual(64);
  });
});

test.describe("Admin > Visites", () => {
  test("stats (totaux, courbe + tableau équivalent, jour/semaine), historique filtrable, CSV ; axe (Q35)", async ({ page, context }) => {
    await asHuman(context);
    await startVisit(page);
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-visites").click();
    const section = page.getByTestId("admin-section-visites");
    await expect(section).toBeVisible();
    await section.getByTestId("visits-tab-stats").click();
    await expect(section.getByTestId("visits-total-visits")).toContainText(/\d/);
    await expect(section.getByTestId("visits-chart")).toBeVisible();
    await expect(section.getByTestId("visits-chart-table").locator("tr").first()).toBeAttached();
    const weekly = page.waitForResponse((r) => r.url().includes("/api/visits/stats") && r.url().includes("granularity=week"));
    await section.getByTestId("visits-granularity-week").click();
    expect((await weekly).status()).toBe(200);
    for (const t of ["visits-top-pages", "visits-top-referrers", "visits-layouts", "visits-browsers"]) await expect(section.getByTestId(t), t).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Admin > Visites (stats)", '[data-testid="admin-section-visites"]');

    await section.getByTestId("visits-tab-history").click();
    await expect(section.getByTestId("visits-row").first()).toBeVisible();
    const filtered = page.waitForResponse((r) => r.url().includes("/api/visits?") && r.url().includes("layout=iphone"));
    await section.getByTestId("visits-layout").selectOption("iphone");
    expect((await filtered).status()).toBe(200);
    const [csv] = await Promise.all([page.waitForEvent("download"), section.getByTestId("visits-export").click()]);
    expect(csv.suggestedFilename()).toBe("visites.csv");
    await expectNoAxeViolations(page, "Admin > Visites (historique)", '[data-testid="admin-section-visites"]');
  });

  test("Parcours : liste, détail chronologique (pages, apps, commandes), export ; axe", async ({ page, context }) => {
    await asHuman(context);
    const id = await startVisit(page);
    await page.goto("/#/terminal");
    await page.getByTestId("terminal-input").fill("whoami");
    await page.getByTestId("terminal-input").press("Enter");
    await page.waitForTimeout(FLUSH_MS);
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-visites").click();
    const section = page.getByTestId("admin-section-visites");
    await section.getByTestId("visits-tab-sessions").click();
    await section.getByTestId("sessions-q").fill(id.slice(0, 8));
    const row = section.getByTestId("sessions-row").first();
    await expect(row).toBeVisible();
    await row.click();
    const detail = section.getByTestId("session-detail");
    await expect(detail.getByTestId("session-id")).toContainText(id);
    await expect(detail.locator('[data-testid="session-event"][data-type="command"]')).toContainText("whoami");
    await expect(detail.locator('[data-testid="session-event"][data-type="page"]').first()).toBeVisible();
    const [exp] = await Promise.all([page.waitForEvent("download"), detail.getByTestId("session-export").click()]);
    expect(exp.suggestedFilename()).toBe(`session-${id}.json`);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectNoAxeViolations(page, "Admin > Visites > Parcours", '[data-testid="admin-section-visites"]', ['[data-testid="replay-frame"]', "iframe"]);
  });
});

test.describe("Lecteur de replay isolé", () => {
  test.setTimeout(120_000);

  test("v1.11 : panneau « Site visité » (CSS #rr-host-overlay) avec URL filtrée, sans requête vers le site ; wallpaper.url externe ignorée", async ({ page, context }) => {
    const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 E2E-site";
    const anon = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { "User-Agent": ua } });
    const v = await anon.post("/api/visits", { data: { path: "/", referrer: null, layout: "desktop", lang: "fr" } });
    const id = ((await v.json()) as { visitId: string }).visitId;
    const { gzipSync } = await import("node:zlib");
    const meta = { type: 4, timestamp: 1000, data: { href: "http://localhost/", width: 800, height: 600 } };
    expect((await anon.post(`/api/replays/${id}/chunks?seq=0`, { headers: { "Content-Type": "application/octet-stream" }, data: gzipSync(Buffer.from(JSON.stringify([meta]))) })).status()).toBe(204);
    await anon.dispose();
    const node = (tag: string, attributes: Record<string, string>, nid: number, childNodes: unknown[] = []) => ({ type: 2, id: nid, tagName: tag, attributes, childNodes });
    const events = [
      meta,
      {
        type: 2,
        timestamp: 1100,
        data: {
          node: { type: 0, id: 1, childNodes: [node("html", {}, 2, [node("head", {}, 3), node("body", {}, 4, [node("div", { "data-testid": "safari-frame-host", style: "width:400px;height:300px" }, 5)])])] },
          initialOffset: { top: 0, left: 0 },
        },
      },
      { type: 5, timestamp: 1200, data: { tag: "wallpaper", payload: { mode: "image", url: "https://evil.test/fond.jpg", scene: null } } },
      { type: 5, timestamp: 1300, data: { tag: "frame", payload: { url: "https://exemple.org/page?q=visible&access_token=SECRETTOK", title: "Exemple" } } },
      { type: 3, timestamp: 3000, data: { source: 1, positions: [{ x: 1, y: 1, id: 5, timeOffset: 0 }] } },
    ];
    await context.route(`**/api/replays/${id}*`, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      await route.fulfill({ json: { sessionId: id, startedAt: new Date().toISOString(), durationMs: 2000, sizeBytes: 100, events, nextSeq: null } });
    });
    const external: string[] = [];
    await context.route(/exemple\.org|evil\.test/, (route) => {
      external.push(route.request().url());
      return route.fulfill({ status: 204, body: "" });
    });
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-visites").click();
    const section = page.getByTestId("admin-section-visites");
    await section.getByTestId("visits-tab-sessions").click();
    await section.getByTestId("sessions-q").fill(id.slice(0, 8));
    await section.getByTestId("sessions-row").first().click();
    await expect(section.getByTestId("replay-player")).toBeVisible();
    await section.getByTestId("replay-toggle").click();
    await page.waitForTimeout(3_000);
    const css = await (async () => {
      for (const f of page.frames()) {
        const t = await f.evaluate(() => document.getElementById("rr-host-overlay")?.textContent ?? null).catch(() => null);
        if (t) return t;
      }
      return null;
    })();
    expect(css, "#rr-host-overlay injecté dans l'iframe de rejeu").not.toBeNull();
    expect(css).toContain("Site visité");
    expect(css).toContain("exemple.org/page");
    expect(css).toContain("q=visible");
    expect(css).not.toContain("SECRETTOK");
    expect(external, "aucune requête vers le site visité ni vers un fond externe").toEqual([]);
  });

  test("option A : iframe srcdoc allow-scripts allow-same-origin + CSP <meta> stricte ; chunk forgé (<img https>, meta refresh, onerror, script) → aucune requête externe, aucun code exécuté, localStorage admin intact", async ({ page, context }) => {
    // Replay réel minimal via l'API (même UA que la visite), puis réponse GET falsifiée pour y injecter le contenu hostile.
    const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 E2E-forge";
    const anon = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { "User-Agent": ua } });
    const v = await anon.post("/api/visits", { data: { path: "/", referrer: null, layout: "desktop", lang: "fr" } });
    expect(v.status()).toBe(201);
    const id = ((await v.json()) as { visitId: string }).visitId;
    const { gzipSync } = await import("node:zlib");
    const benign = [{ type: 4, timestamp: 1000, data: { href: "http://localhost/", width: 800, height: 600 } }];
    expect((await anon.post(`/api/replays/${id}/chunks?seq=0`, { headers: { "Content-Type": "application/octet-stream" }, data: gzipSync(Buffer.from(JSON.stringify(benign))) })).status()).toBe(204);
    await anon.dispose();

    const html = (tag: string, attributes: Record<string, string>, id: number) => ({ type: 2, id, tagName: tag, attributes, childNodes: [] });
    const forged = [
      ...benign,
      {
        type: 2,
        timestamp: 1100,
        data: {
          node: { type: 0, id: 1, childNodes: [{ type: 2, id: 2, tagName: "html", attributes: {}, childNodes: [
            { type: 2, id: 3, tagName: "head", attributes: {}, childNodes: [html("meta", { "http-equiv": "refresh", content: "0;url=https://evil.test/refresh" }, 4), html("link", { rel: "stylesheet", href: "https://evil.test/x.css" }, 5)] },
            { type: 2, id: 6, tagName: "body", attributes: {}, childNodes: [html("img", { src: "https://evil.test/pixel.png", onerror: "window.top.__pwned=localStorage.getItem('secret-admin')" }, 7), html("img", { src: "x", onerror: "window.top.__pwned=1" }, 9), html("script", { src: "https://evil.test/x.js" }, 8)] },
          ] }] },
          initialOffset: { top: 0, left: 0 },
        },
      },
      { type: 3, timestamp: 3000, data: { source: 1, positions: [{ x: 1, y: 1, id: 7, timeOffset: 0 }] } },
    ];
    await context.route(`**/api/replays/${id}*`, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      await route.fulfill({ json: { sessionId: id, startedAt: new Date().toISOString(), durationMs: 2000, sizeBytes: 100, events: forged, nextSeq: null } });
    });
    const external: string[] = []; // requêtes réellement sorties du navigateur (atteignent le routeur réseau)
    const attempts: string[] = [];
    context.on("request", (r) => {
      if (/evil\.test/.test(r.url())) attempts.push(r.url());
    });
    const failures: string[] = [];
    context.on("requestfailed", (r) => {
      if (/evil\.test/.test(r.url())) failures.push(`${r.url()} ${r.failure()?.errorText}`);
    });
    await context.route(/evil\.test/, (route) => {
      external.push(route.request().url());
      return route.fulfill({ status: 204, body: "" });
    });

    const admin = await loginAdmin(page);
    await page.evaluate(() => localStorage.setItem("secret-admin", "NE-PAS-LIRE"));
    await admin.getByTestId("admin-nav-visites").click();
    const section = page.getByTestId("admin-section-visites");
    await section.getByTestId("visits-tab-sessions").click();
    await section.getByTestId("sessions-q").fill(id.slice(0, 8));
    await section.getByTestId("sessions-row").first().click();
    const player = section.getByTestId("replay-player");
    await expect(player).toBeVisible();
    const frame = section.getByTestId("replay-frame");
    const el = await frame.evaluateHandle((e) => (e.tagName === "IFRAME" ? e : e.querySelector("iframe")) as HTMLIFrameElement);
    const attrs = await el.evaluate((f) => ({ sandbox: f.getAttribute("sandbox") ?? "", srcdoc: f.getAttribute("srcdoc") ?? "", src: f.getAttribute("src") }));
    // R-69 (v1.12) : micro, caméra et géolocalisation refusés à l'iframe de rejeu.
    const allow = (await el.evaluate((f) => f.getAttribute("allow") ?? "")).replace(/\s+/g, " ");
    for (const feat of ["microphone", "camera", "geolocation"]) expect(allow, `allow ${feat}`).toMatch(new RegExp(`${feat} 'none'`));
    expect(attrs.sandbox.split(/\s+/).filter(Boolean).sort(), "option A (API §6 duodecies révisé)").toEqual(["allow-same-origin", "allow-scripts"]);
    expect(attrs.sandbox).not.toMatch(/allow-top-navigation|allow-forms|allow-popups/);
    expect(attrs.src).toBeNull();
    expect(attrs.srcdoc).toMatch(/http-equiv=["']?Content-Security-Policy/i);
    expect(attrs.srcdoc).toMatch(/default-src 'none'/);
    expect(attrs.srcdoc).toMatch(/connect-src 'none'/);
    expect(attrs.srcdoc, "aucun script inline dans le srcdoc").not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>/i);
    expect(attrs.srcdoc).toContain("/replay/player-2.1.7.js");
    await section.getByTestId("replay-toggle").click();
    await page.waitForTimeout(4_000);
    console.log(`[chunk forgé] tentatives=${JSON.stringify(attempts)} échecs=${JSON.stringify(failures)} sorties=${JSON.stringify(external)}`);
    expect(external, "aucune requête externe sortie du lecteur").toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned), "aucun gestionnaire inline exécuté").toBeUndefined();
    expect(await page.evaluate(() => localStorage.getItem("secret-admin"))).toBe("NE-PAS-LIRE");
    // L'iframe de rejeu (about:blank) n'a jamais allow-scripts.
    const inner = await el.evaluate((f) => {
      const r = f.contentDocument?.querySelector("iframe");
      return r ? r.getAttribute("sandbox") ?? "" : null;
    });
    if (inner !== null) expect(inner).not.toContain("allow-scripts");
    for (const f of page.frames().filter((x) => x !== page.mainFrame())) {
      const scripts = await f.evaluate(() => [...document.querySelectorAll("script")].map((x) => x.src || "inline")).catch(() => []);
      for (const src of scripts) expect(src, `script dans ${f.url()}`).not.toMatch(/evil\.test|^inline$/);
    }
    for (const t of ["replay-speed-1", "replay-speed-2", "replay-speed-4", "replay-skip", "replay-timeline"]) await expect(section.getByTestId(t), t).toBeVisible();
    await expectNoAxeViolations(page, "lecteur de replay", '[data-testid="admin-section-visites"]', ['[data-testid="replay-frame"]', "iframe"]);
  });
});
