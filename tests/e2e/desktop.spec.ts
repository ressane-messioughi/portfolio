import { expect, test } from "@playwright/test";
import { adminApi, E2E_ADMIN, trackErrors, unique } from "./helpers";

test.describe("Bureau (desktop)", () => {
  test("Dock : ouvrir, minimiser, restaurer, fermer une fenêtre", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await expect(page.getByTestId("dock")).toBeVisible();

    await page.getByTestId("dock-item-cv").click();
    const win = page.getByTestId("window-cv");
    await expect(win).toBeVisible();
    await expect(win).toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("dock-indicator-cv")).toHaveCSS("opacity", "1");
    await expect(page).toHaveURL(/#\/cv$/);

    await win.getByTestId("window-minimize").click();
    await expect(win).toHaveAttribute("data-minimized", "true");
    await expect(page.getByTestId("dock-indicator-cv")).toHaveCSS("opacity", "1");

    await page.getByTestId("dock-item-cv").click();
    await expect(win).toHaveAttribute("data-minimized", "false");
    await expect(win).toHaveAttribute("data-active", "true");

    await win.getByTestId("window-maximize").click();
    await expect(win).toHaveAttribute("data-maximized", "true");

    await win.getByTestId("window-close").click();
    await expect(page.getByTestId("window-cv")).toHaveCount(0);
    await expect(page.getByTestId("dock-indicator-cv")).toHaveCSS("opacity", "0");
    expect(errors).toEqual([]);
  });

  test("deux fenêtres : le clic met au premier plan", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("dock-item-cv").click();
    await page.getByTestId("dock-item-blog").click();
    await expect(page.getByTestId("window-blog")).toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("window-cv")).toHaveAttribute("data-active", "false");
    await page.getByTestId("window-cv").getByTestId("window-titlebar").click();
    await expect(page.getByTestId("window-cv")).toHaveAttribute("data-active", "true");
  });

  test("Projets : liste chargée depuis l'API (publiés seulement)", async ({ page }) => {
    const api = await adminApi();
    const pub = unique("e2e-pub");
    const draft = unique("e2e-draft");
    expect((await api.post("/api/projects", { data: { title: "Projet E2E publié", slug: pub } })).status()).toBe(201);
    expect((await api.post("/api/projects", { data: { title: "Projet E2E caché", slug: draft, published: false } })).status()).toBe(201);
    await api.dispose();

    const projectsCall = page.waitForResponse((r) => r.url().includes("/api/projects") && r.request().method() === "GET");
    await page.goto("/");
    await page.getByTestId("dock-item-projects").click();
    expect((await projectsCall).status()).toBe(200);
    const win = page.getByTestId("window-projects");
    await expect(win.getByTestId(`project-card-${pub}`)).toBeVisible();
    await expect(win.getByTestId(`project-card-${draft}`)).toHaveCount(0);

    await win.getByTestId(`project-card-${pub}`).click();
    await expect(win.getByTestId("project-detail")).toContainText("Projet E2E publié");
    await expect(page).toHaveURL(new RegExp(`#/projets/${pub}$`));
  });

  test("Blog : liste puis lecture d'un article (Markdown rendu, pas de HTML brut)", async ({ page }) => {
    const api = await adminApi();
    const slug = unique("e2e-article");
    const res = await api.post("/api/blog/posts", {
      data: {
        title: "Article E2E",
        slug,
        content: "## Sous-titre E2E\n\nTexte **gras**.\n\n<img src=x onerror=\"window.__xss=1\">",
        tags: ["e2e"],
        status: "published",
      },
    });
    expect(res.status(), await res.text()).toBe(201);
    await api.dispose();

    await page.goto("/");
    await page.getByTestId("dock-item-blog").click();
    const win = page.getByTestId("window-blog");
    await win.getByTestId(`post-item-${slug}`).click();
    await expect(win.getByTestId("post-title")).toHaveText("Article E2E");
    await expect(win.getByRole("heading", { name: "Sous-titre E2E" })).toBeVisible();
    await expect(win.locator("strong", { hasText: "gras" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await expect(page).toHaveURL(new RegExp(`#/blog/${slug}$`));
  });

  test("Contact : envoi réussi (SMTP désactivé), toast puis fermeture ; message visible côté admin", async ({ page }) => {
    const subject = unique("Sujet E2E");
    await page.goto("/");
    await page.getByTestId("dock-item-contact").click();
    const win = page.getByTestId("window-contact");
    await win.getByLabel(/^Sujet/).fill(subject);
    await win.getByLabel(/^Email/).fill("visiteur@example.com");
    await win.getByLabel(/^Message/).fill("Bonjour, ceci est un message de test e2e.");
    const post = page.waitForResponse((r) => r.url().endsWith("/api/contact") && r.request().method() === "POST");
    await win.getByRole("button", { name: /Envoyer le message/ }).click();
    const res = await post;
    expect(res.status()).toBe(201);
    expect(await res.json()).toEqual({ ok: true, delivered: false });
    expect(res.request().postDataJSON()).toMatchObject({ subject, email: "visiteur@example.com", website: "" });
    await expect(page.getByTestId("toast-success")).toContainText("E-mail envoyé avec succès !");
    await expect(page.getByTestId("window-contact")).toHaveCount(0);

    const api = await adminApi();
    const list = (await (await api.get("/api/contact/messages")).json()) as { items: { subject: string; delivered: boolean }[] };
    expect(list.items.find((m) => m.subject === subject)).toMatchObject({ delivered: false });
    await api.dispose();
  });

  test("Contact : validation FR sans appel réseau", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("dock-item-contact").click();
    const win = page.getByTestId("window-contact");
    let posted = false;
    page.on("request", (r) => {
      if (r.url().endsWith("/api/contact")) posted = true;
    });
    await win.getByRole("button", { name: /Envoyer le message/ }).click();
    await expect(win.getByText("Sujet obligatoire.")).toBeVisible();
    await expect(win.getByText("Email obligatoire.")).toBeVisible();
    await expect(win.getByText("Message obligatoire.")).toBeVisible();
    expect(posted).toBe(false);
  });

  test("Login admin : mauvais mot de passe refusé, puis Admin → création d'un projet visible dans Projets", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/#/admin");
    const login = page.getByTestId("window-login");
    await expect(login).toBeVisible();
    await expect(page.getByTestId("dock-item-admin")).toHaveCount(0);

    await login.getByTestId("login-email").fill(E2E_ADMIN.email);
    await login.getByTestId("login-password").fill("mauvais");
    await login.getByTestId("login-submit").click();
    await expect(login.getByTestId("login-error")).toContainText("Identifiants incorrects.");

    await login.getByTestId("login-password").fill(E2E_ADMIN.password);
    await login.getByTestId("login-submit").click();
    const admin = page.getByTestId("window-admin");
    await expect(admin).toBeVisible();
    await expect(page.getByTestId("window-login")).toHaveCount(0);
    await expect(page.getByTestId("dock-item-admin")).toBeVisible();

    const title = unique("Projet Admin E2E");
    await admin.getByTestId("admin-nav-projets").click();
    await expect(admin.getByTestId("admin-project-list")).toBeVisible();
    const form = admin.getByTestId("admin-project-form");
    // Sans nouvelle tentative : un clic perdu après changement de section (bug 8) doit faire échouer le test.
    await admin.getByTestId("admin-project-new").click();
    await expect(form).toBeVisible();
    await form.getByTestId("project-title").fill(title);
    await form.getByTestId("project-tagline").fill("Créé par le test e2e");
    await form.getByTestId("project-stack").fill("React, Node.js");
    const upload = page.waitForResponse((r) => r.url().endsWith("/api/uploads"));
    await form.getByTestId("project-cover-file").setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      ),
    });
    expect((await upload).status()).toBe(201);
    await expect(form.getByTestId("project-cover-url")).toHaveValue(/^\/uploads\//);
    const save = page.waitForResponse((r) => r.url().endsWith("/api/projects") && r.request().method() === "POST");
    await form.getByTestId("admin-project-save").click();
    expect((await save).status()).toBe(201);
    await expect(admin.getByTestId("admin-project-list")).toContainText(title);

    await page.getByTestId("dock-item-projects").click();
    const projects = page.getByTestId("window-projects");
    await expect(projects.getByText(title)).toBeVisible();
    const cover = projects.locator(`img[src^="/uploads/"]`).first();
    await expect(cover).toBeVisible();

    await admin.getByTestId("window-titlebar").click();
    await admin.getByTestId("admin-logout").click();
    await expect(page.getByTestId("dock-item-admin")).toHaveCount(0);
    expect(errors.filter((e) => !e.includes("401"))).toEqual([]);
  });
});
