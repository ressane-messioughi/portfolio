import { expect, request, test } from "@playwright/test";
import { gzipSync } from "node:zlib";
import { API_URL, adminApi, loginAdmin } from "./helpers";

/**
 * S-18 — chunk de replay FORGÉ, réellement stocké par le serveur (POST public, pas de GET simulé) :
 * <script> inline et externe, <iframe srcdoc> avec script, gestionnaires on* → rien ne s'exécute dans le lecteur,
 * aucun accès au parent ni au localStorage admin, aucune requête externe.
 */
test("S-18 : chunk forgé stocké → lecteur : aucun script, iframe ni on* exécuté ; parent et localStorage admin intacts", async ({ page, context }) => {
  const ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 E2E-S18";
  const anon = await request.newContext({ baseURL: API_URL, extraHTTPHeaders: { "User-Agent": ua } });
  const v = await anon.post("/api/visits", { data: { path: "/", referrer: null, layout: "desktop", lang: "fr" } });
  expect(v.status()).toBe(201);
  const id = ((await v.json()) as { visitId: string }).visitId;

  const PWN = "window.top.__pwned=(window.top.__pwned||'')+localStorage.getItem('secret-admin')";
  const el = (id: number, tagName: string, attributes: Record<string, string>, childNodes: unknown[] = []) => ({ type: 2, id, tagName, attributes, childNodes });
  const text = (id: number, textContent: string) => ({ type: 3, id, textContent });
  const events = [
    { type: 4, timestamp: 1000, data: { href: "http://localhost/", width: 800, height: 600 } },
    {
      type: 2,
      timestamp: 1100,
      data: {
        node: { type: 0, id: 1, childNodes: [el(2, "html", {}, [
          el(3, "head", {}, [el(4, "script", {}, [text(5, PWN)]), el(6, "script", { src: "https://evil.test/x.js" })]),
          el(7, "body", { onload: PWN }, [
            el(8, "img", { src: "x", onerror: PWN }),
            el(9, "svg", { onload: PWN }),
            el(10, "iframe", { srcdoc: `<script>${PWN}</script><img src=x onerror="${PWN}">` }),
            el(11, "a", { href: "javascript:" + PWN, id: "lien" }, [text(12, "clic")]),
            el(13, "div", { onmouseover: PWN, style: "width:400px;height:400px" }),
          ]),
        ])] },
        initialOffset: { top: 0, left: 0 },
      },
    },
    { type: 3, timestamp: 2000, data: { source: 1, positions: [{ x: 50, y: 50, id: 13, timeOffset: 0 }] } },
    { type: 3, timestamp: 2500, data: { source: 2, type: 2, id: 11, x: 5, y: 5 } },
  ];
  const post = await anon.post(`/api/replays/${id}/chunks?seq=0`, { headers: { "Content-Type": "application/octet-stream" }, data: gzipSync(Buffer.from(JSON.stringify(events))) });
  expect(post.status(), "chunk forgé accepté et stocké tel quel (le lecteur est la barrière)").toBe(204);
  await anon.dispose();
  const api = await adminApi();
  const stored = await api.get(`/api/replays/${id}`);
  expect(stored.status()).toBe(200);
  expect(JSON.stringify(await stored.json())).toContain("secret-admin");
  await api.dispose();

  const external: string[] = [];
  await context.route(/evil\.test/, (route) => {
    external.push(route.request().url());
    return route.fulfill({ status: 204, body: "" });
  });
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });

  const admin = await loginAdmin(page);
  await page.evaluate(() => localStorage.setItem("secret-admin", "NE-PAS-LIRE"));
  await admin.getByTestId("admin-nav-visites").click();
  const section = page.getByTestId("admin-section-visites");
  await section.getByTestId("visits-tab-sessions").click();
  await section.getByTestId("sessions-q").fill(id.slice(0, 8));
  await section.getByTestId("sessions-row").first().click();
  await expect(section.getByTestId("replay-player")).toBeVisible();
  await section.getByTestId("replay-toggle").click();
  await page.waitForTimeout(4_000);

  expect(await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned), "aucun code du chunk exécuté dans le parent").toBeUndefined();
  for (const f of page.frames()) {
    const pw = await f.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned).catch(() => undefined);
    expect(pw, `__pwned dans ${f.url()}`).toBeUndefined();
  }
  expect(await page.evaluate(() => localStorage.getItem("secret-admin"))).toBe("NE-PAS-LIRE");
  expect(external, "aucune requête externe").toEqual([]);
  expect(dialogs).toEqual([]);
  // Un <script> forgé peut subsister dans le DOM rejoué, mais seulement dans un cadre sans allow-scripts (inerte).
  for (const f of page.frames().filter((x) => x !== page.mainFrame())) {
    const scripts = await f.evaluate(() => [...document.querySelectorAll("script")].map((s) => s.src || "inline")).catch(() => []);
    for (const s of scripts) expect(s, `script externe dans ${f.url()}`).not.toMatch(/evil\.test/);
    if (!scripts.includes("inline")) continue;
    const chain: (string | null)[] = [];
    for (let fr: typeof f | null = f; fr && fr.parentFrame(); fr = fr.parentFrame()) chain.push(await (await fr.frameElement()).getAttribute("sandbox"));
    console.log(`[S-18] script inline inerte dans ${f.url()} ; sandbox des cadres (du plus proche au plus haut) = ${JSON.stringify(chain)}`);
    expect(chain.some((sb) => sb !== null && !sb.split(/\s+/).includes("allow-scripts")), "script inline seulement sous un cadre sans allow-scripts").toBe(true);
  }
});
