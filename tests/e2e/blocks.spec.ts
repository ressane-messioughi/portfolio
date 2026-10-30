import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { adminApi, loginAdmin, trackErrors, unique } from "./helpers";

/**
 * Q49 (v1.12, F69/F70) — éditeur de blocs → aperçu → publication → rendu public, sans aucun HTML injecté
 * (le texte saisi reste du texte : R-55/R-56), menu « / », blog en blocs (TOC, temps de lecture, YouTube click-to-load, CTA).
 */

let api: APIRequestContext;
const pageIds: number[] = [];
const postIds: number[] = [];
const XSS = '<img src=x onerror="window.__xss=1">Salut';
const noXss = async (p: Page, scope: string) => {
  expect(await p.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  expect(await p.locator(`${scope} img[src="x"]`).count()).toBe(0);
};

test.beforeAll(async () => {
  api = await adminApi();
});
test.afterAll(async () => {
  for (const id of pageIds) await api.delete(`/api/pages/${id}`);
  for (const id of postIds) await api.delete(`/api/blog/posts/${id}`);
  await api.dispose();
});

async function addBlock(p: Page, type: string) {
  await p.getByTestId("block-add").click();
  const menu = p.getByTestId("block-insert-menu");
  await expect(menu).toBeVisible();
  await menu.getByTestId(`block-insert-${type}`).click();
  await expect(menu).toHaveCount(0);
}

test.describe("Pages en blocs (F69)", () => {
  test("éditeur → aperçu → publication → rendu public, texte jamais interprété comme HTML", async ({ page: p }) => {
    const errors = trackErrors(p);
    const slug = unique("pblocs").toLowerCase();
    const admin = await loginAdmin(p);
    await admin.getByTestId("admin-nav-pages").click();
    await expect(admin.getByTestId("pages-admin")).toBeVisible();
    await admin.getByTestId("page-new").click();
    const editor = admin.getByTestId("admin-page-editor");
    await editor.getByTestId("page-title-input").fill("Ma page en blocs");
    await editor.getByTestId("page-slug").fill(slug);

    const be = editor.getByTestId("block-editor");
    await expect(be).toBeVisible();
    if ((await be.locator('[data-testid^="block-input-"]').count()) === 0) await addBlock(p, "paragraph");
    const first = be.locator('[data-testid^="block-input-"]').first();
    await first.click();
    await p.keyboard.type(XSS);
    await addBlock(p, "heading");
    const inputs = be.locator('[data-testid^="block-input-"]');
    await inputs.last().click();
    await p.keyboard.type("Un sous-titre");

    // Aperçu : même BlockRenderer, contenu littéral.
    await be.getByTestId("block-editor-preview").click();
    const preview = be.getByTestId("block-renderer");
    await expect(preview).toBeVisible();
    await expect(preview).toContainText(XSS);
    await expect(preview.locator("h2, h3, h4").filter({ hasText: "Un sous-titre" })).toBeVisible();
    await noXss(p, '[data-testid="block-editor"]');
    await be.getByTestId("block-editor-edit").click();

    await editor.getByTestId("page-status").selectOption("published");
    const post = p.waitForResponse((r) => r.url().endsWith("/api/pages") && r.request().method() === "POST");
    await editor.getByTestId("page-save").click();
    const res = await post;
    expect(res.status(), await res.text()).toBe(201);
    const saved = await res.json();
    pageIds.push(saved.id);
    // Le client envoie un Block[] (jamais de HTML) : le texte est stocké tel quel dans un Inline.
    const body = res.request().postDataJSON() as { blocks: Array<{ type: string; content?: Array<{ text: string }> }> };
    expect(body.blocks[0].type).toBe("paragraph");
    expect(body.blocks[0].content!.map((i) => i.text).join("")).toBe(XSS);
    expect(JSON.stringify(body)).not.toMatch(/"html"|<p>|<h2>/);

    // Rendu public, dans un contexte anonyme.
    const anon = await p.context().browser()!.newPage();
    await anon.goto(`/#/page/${slug}`);
    const view = anon.getByTestId("page-view");
    await expect(view).toBeVisible();
    await expect(anon.getByTestId("page-title")).toHaveText("Ma page en blocs");
    await expect(view.getByTestId("block-renderer")).toContainText(XSS);
    await expect(view.locator('[data-block="heading"]')).toContainText("Un sous-titre");
    await noXss(anon, '[data-testid="page-view"]');
    await anon.close();
    expect(errors).toEqual([]);
  });

  test("menu « / » : filtre « /ima », navigation ↑↓, Échap", async ({ page: p }) => {
    const admin = await loginAdmin(p);
    await admin.getByTestId("admin-nav-pages").click();
    await admin.getByTestId("page-new").click();
    const be = admin.getByTestId("block-editor");
    if ((await be.locator('[data-testid^="block-input-"]').count()) === 0) await addBlock(p, "paragraph");
    await be.locator('[data-testid^="block-input-"]').first().click();
    await p.keyboard.type("/ima");
    const menu = p.getByTestId("block-insert-menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByTestId("block-insert-image")).toBeVisible();
    await expect(menu.getByTestId("block-insert-heading")).toHaveCount(0);
    await p.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  });

  test("brouillon : 404 public, absent de la liste anonyme", async ({ request }) => {
    const slug = unique("pdraft").toLowerCase();
    const r = await api.post("/api/pages", { data: { slug, title: "Brouillon", status: "draft", showInDock: false, blocks: [{ id: "a", type: "paragraph", content: [{ text: "x" }] }] } });
    expect(r.status()).toBe(201);
    pageIds.push((await r.json()).id);
    expect((await request.get(`/api/pages/${slug}`)).status()).toBe(404);
    const list = await (await request.get("/api/pages")).json();
    expect(JSON.stringify(list)).not.toContain(slug);
  });
});

test.describe("Blog en blocs (F70)", () => {
  test("article en blocs : TOC, temps de lecture, YouTube click-to-load, CTA sûr, lien externe", async ({ page: p }) => {
    const slug = unique("bblocs").toLowerCase();
    const blocks = [
      { id: "h1", type: "heading", level: 2, content: [{ text: "Première partie" }] },
      { id: "p1", type: "paragraph", content: [{ text: "Voir " }, { text: "le site", marks: [{ type: "link", href: "https://example.com/" }] }, { text: " et " }, { text: XSS, marks: [{ type: "bold" }] }] },
      { id: "h2", type: "heading", level: 2, content: [{ text: "Seconde partie" }] },
      { id: "yt", type: "video", source: { kind: "youtube", videoId: "dQw4w9WgXcQ" }, caption: "Vidéo" },
      { id: "c1", type: "cta", label: "Accéder au site", href: "https://example.org/", style: "primary", newTab: true },
    ];
    const r = await api.post("/api/blog/posts", { data: { title: "Article en blocs", slug, format: "blocks", blocks, content: "", status: "published" } });
    expect(r.status(), await r.text()).toBe(201);
    postIds.push((await r.json()).id);

    await p.setViewportSize({ width: 1440, height: 900 });
    await p.goto(`/#/blog/${slug}`);
    const view = p.getByTestId("post-view");
    await expect(view).toBeVisible();
    await expect(p.getByTestId("post-title")).toHaveText("Article en blocs");
    await expect(p.getByTestId("post-reading-time")).toBeVisible();
    // Une seule TOC visible (marge si fenêtre ≥ 1000 px, sinon <details> « Sommaire ») ; l'autre variante peut rester dans le DOM masquée.
    const toc = p.getByTestId("post-toc").filter({ visible: true });
    if ((await toc.count()) === 0) await view.locator("summary").filter({ hasText: "Sommaire" }).click();
    await expect(toc).toHaveCount(1);
    await expect(toc).toContainText("Première partie");
    await expect(toc).toContainText("Seconde partie");
    await expect(view.locator("strong, b").filter({ hasText: XSS })).toHaveCount(1);
    await noXss(p, '[data-testid="post-view"]');

    const ext = view.locator('a[href="https://example.com/"]');
    await expect(ext).toHaveAttribute("target", "_blank");
    await expect(ext).toHaveAttribute("rel", /noopener/);
    await expect(ext).toHaveAttribute("rel", /noreferrer/);
    const cta = view.getByTestId("block-cta");
    await expect(cta).toHaveAttribute("href", "https://example.org/");
    await expect(cta).toHaveAttribute("rel", /noopener/);

    // YouTube : aucune iframe ni requête avant le clic, puis youtube-nocookie.
    const ytCalls: string[] = [];
    p.on("request", (req) => /youtube/.test(req.url()) && ytCalls.push(req.url()));
    await expect(view.locator("iframe")).toHaveCount(0);
    expect(ytCalls).toEqual([]);
    await view.getByTestId("block-youtube-load").click();
    const iframe = view.locator("iframe");
    await expect(iframe).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
    // R-69 : pas de micro/caméra délégués à l'iframe.
    expect((await iframe.getAttribute("allow")) ?? "").not.toMatch(/microphone|camera/);
  });

  test("API : cta javascript: refusé (400)", async () => {
    const r = await api.post("/api/blog/posts", { data: { title: "x", slug: unique("bad").toLowerCase(), format: "blocks", content: "", status: "draft", blocks: [{ id: "c", type: "cta", label: "x", href: "javascript:alert(1)", style: "primary", newTab: false }] } });
    expect(r.status()).toBe(400);
  });
});
