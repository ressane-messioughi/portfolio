import { expect, test } from "@playwright/test";
import { adminApi, trackErrors, unique } from "./helpers";

test.describe("Mobile (Pixel 7)", () => {
  test("écran d'accueil iOS, ouverture d'une app et retour", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("mobile-home")).toBeVisible();
    await expect(page.getByTestId("desktop")).toHaveCount(0);
    await expect(page.getByTestId("mobile-app-admin")).toHaveCount(0);
    await page.getByTestId("mobile-app-cv").click();
    await expect(page.getByTestId("mobile-screen-cv")).toBeVisible();
    await page.getByTestId("mobile-back").click();
    await expect(page.getByTestId("mobile-screen-cv")).toHaveCount(0);
    await expect(page.getByTestId("mobile-grid")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test("Projets chargés depuis l'API", async ({ page }) => {
    const api = await adminApi();
    const slug = unique("e2e-mobile");
    expect((await api.post("/api/projects", { data: { title: "Projet mobile E2E", slug } })).status()).toBe(201);
    await api.dispose();
    await page.goto("/");
    await page.getByTestId("mobile-app-projects").click();
    await expect(page.getByTestId(`project-card-${slug}`)).toBeVisible();
  });

  test("Contact : envoi → toast et retour à l'accueil", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("mobile-app-contact").click();
    const screen = page.getByTestId("mobile-screen-contact");
    await screen.getByLabel(/^Sujet/).fill("Sujet mobile");
    await screen.getByLabel(/^Email/).fill("mobile@example.com");
    await screen.getByLabel(/^Message/).fill("Message envoyé depuis le mobile e2e.");
    const post = page.waitForResponse((r) => r.url().endsWith("/api/contact"));
    await screen.getByRole("button", { name: /Envoyer le message/ }).click();
    expect((await post).status()).toBe(201);
    await expect(page.getByTestId("toast-success")).toContainText("E-mail envoyé avec succès !");
    await expect(page.getByTestId("mobile-screen-contact")).toHaveCount(0);
    await expect(page.getByTestId("mobile-grid")).toBeVisible();
  });

  test("Blog : lecture d'un article", async ({ page }) => {
    const api = await adminApi();
    const slug = unique("e2e-mob-article");
    expect(
      (await api.post("/api/blog/posts", { data: { title: "Article mobile", slug, content: "Bonjour **mobile**.", status: "published" } })).status(),
    ).toBe(201);
    await api.dispose();
    await page.goto("/");
    await page.getByTestId("mobile-app-blog").click();
    await page.getByTestId(`post-item-${slug}`).click();
    await expect(page.getByTestId("post-title")).toHaveText("Article mobile");
  });
});
