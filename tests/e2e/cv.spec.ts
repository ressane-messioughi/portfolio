import { expect, test } from "@playwright/test";
import { patchSettings } from "./a11y-shared";
import { adminApi, loginAdmin } from "./helpers";

/** Q16 — CV PDF ouvert dans Aperçu (v1.6) + remplacement du PDF depuis Admin > Apparence. */

const CV_DEFAULT = "/assets/CV-MESSIOUGHI-RESSANE.pdf";
const CV_NAME = "CV-MESSIOUGHI-RESSANE.pdf";

async function resetCv() {
  const api = await adminApi();
  await patchSettings(api, { cvUrl: CV_DEFAULT });
  await api.dispose();
}

/** PDF minimal valide (signature %PDF-). */
const PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

test.describe("CV dans Aperçu (v1.6)", () => {
  test.beforeEach(resetCv);
  test.afterAll(resetCv);

  test("ouvre la vue PDF par défaut : iframe même origine sur cvUrl, téléchargement, titre de fenêtre", async ({ page }) => {
    await page.goto("/#/cv");
    const app = page.getByTestId("cv-app");
    await expect(app).toHaveAttribute("data-view", "pdf");
    await expect(page.getByTestId("window-cv")).toHaveAccessibleName(CV_NAME);
    const frame = app.getByTestId("cv-pdf-frame");
    await expect(frame).toBeVisible();
    const src = (await frame.getAttribute("src")) ?? "";
    expect(src.split("#")[0]).toMatch(new RegExp(`${CV_DEFAULT.replace(/\./g, "\\.")}$`));
    await expect(app.getByTestId("cv-pdf-external")).toHaveCount(0);

    // Le PDF est réellement servi (application/pdf, inline).
    const res = await page.request.get(src.split("#")[0]);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toMatch(/application\/pdf/);

    const download = app.getByTestId("cv-download");
    await expect(download).toBeVisible();
    await expect(download).toHaveAttribute("href", new RegExp(`${CV_DEFAULT.replace(/\./g, "\\.")}$`));
    await expect(download).toHaveAttribute("download", CV_NAME);
  });

  test("bascule PDF ↔ texte (route #/cv/texte), plan et zoom", async ({ page }) => {
    await page.goto("/#/cv");
    const app = page.getByTestId("cv-app");
    await app.getByTestId("cv-view-text").click();
    await expect(app).toHaveAttribute("data-view", "texte");
    // La route #/cv/texte ouvre directement la vue texte.
    await page.goto("/#/cv/texte");
    await expect(page.getByTestId("cv-app")).toHaveAttribute("data-view", "texte");
    await expect(app.getByTestId("cv-title")).toHaveText("Développeur Web Junior · Lyon");
    for (const s of ["profil", "experiences", "formation", "competences", "langues", "projets", "interets"]) {
      await expect(app.getByTestId(`cv-outline-${s}`), `entrée de plan ${s}`).toBeVisible();
    }
    await expect(app.getByTestId("cv-domains")).toHaveCount(0);

    await page.getByTestId("cv-view-pdf").click();
    await expect(page.getByTestId("cv-app")).toHaveAttribute("data-view", "pdf");

    const level = page.getByTestId("cv-zoom-level");
    await expect(level).toHaveText("Ajusté");
    await page.getByTestId("cv-zoom-in").click();
    await expect(level).not.toHaveText("Ajusté");
    await level.click();
    await expect(level).toHaveText("Ajusté");
  });

  test("menu Fichier et Spotlight ouvrent l'app CV (pas de téléchargement)", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("menubar-menu-file").click();
    const item = page.getByTestId("menu-item-download-cv");
    await expect(item).toContainText(`Ouvrir ${CV_NAME}`);
    await expect(item).not.toHaveAttribute("aria-disabled", "true");
    await item.click();
    await expect(page.getByTestId("window-cv")).toBeVisible();
    await page.getByTestId("window-cv").getByTestId("window-close").click();

    await page.getByTestId("menubar-search").click();
    await page.getByTestId("spotlight-input").fill("cv pdf");
    await page.getByTestId("spotlight-result-link-cv").click();
    await expect(page.getByTestId("window-cv")).toBeVisible();
  });

  test("Admin > Apparence > CV : téléverser un PDF → Aperçu l'affiche sans rechargement, puis Rétablir", async ({ page }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-apparence").click();
    const field = admin.getByTestId("appearance-cv");
    await expect(field).toBeVisible();
    await expect(admin.getByTestId("appearance-cv-input")).toHaveAttribute("accept", /application\/pdf/);

    const upload = page.waitForResponse((r) => r.url().endsWith("/api/uploads"));
    await admin.getByTestId("appearance-cv-input").setInputFiles({ name: "mon-cv.pdf", mimeType: "application/pdf", buffer: PDF });
    const up = await upload;
    expect(up.status(), await up.text()).toBe(201);
    const { url, kind } = (await up.json()) as { url: string; kind: string };
    expect(kind).toBe("pdf");
    await expect(admin.getByTestId("appearance-cv-error")).toHaveCount(0);

    const api = await adminApi();
    await expect.poll(async () => (await (await api.get("/api/settings")).json()).cvUrl).toBe(url);
    await api.dispose();

    await page.getByTestId("menubar-menu-file").click();
    await page.getByTestId("menu-item-download-cv").click();
    const frame = page.getByTestId("cv-pdf-frame");
    await expect(frame).toHaveAttribute("src", new RegExp(`${url.replace(/[.]/g, "\\.")}(#|$)`));
    await expect(page.getByTestId("cv-download")).toHaveAttribute("href", new RegExp(`${url.replace(/[.]/g, "\\.")}$`));

    await page.goto("/#/admin/apparence");
    await page.getByTestId("appearance-cv-reset").click();
    const api2 = await adminApi();
    await expect.poll(async () => (await (await api2.get("/api/settings")).json()).cvUrl).toBe(CV_DEFAULT);
    await api2.dispose();
  });

  test("Admin > Apparence > CV : un fichier non PDF est refusé avec un message", async ({ page }) => {
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-apparence").click();
    await admin
      .getByTestId("appearance-cv-input")
      .setInputFiles({ name: "faux.pdf", mimeType: "application/pdf", buffer: Buffer.from("pas un pdf") });
    await expect(admin.getByTestId("appearance-cv-error")).toBeVisible();
    const api = await adminApi();
    expect((await (await api.get("/api/settings")).json()).cvUrl).toBe(CV_DEFAULT);
    await api.dispose();
  });
});
