import { expect, test } from "@playwright/test";
import { adminApi, loginAdmin, parisDay, trackErrors, unique } from "./helpers";

type P = { id: number; slug: string; title: string; order: number };

test.describe("Admin (desktop)", () => {
  test("Projets : réordonner (Monter) puis supprimer avec confirmation", async ({ page }) => {
    const errors = trackErrors(page);
    const api = await adminApi();
    const a = unique("e2e-ord-a");
    const b = unique("e2e-ord-b");
    for (const slug of [a, b]) {
      const r = await api.post("/api/projects", { data: { title: `Ordre ${slug}`, slug } });
      expect(r.status(), await r.text()).toBe(201);
    }
    const ids = async () => ((await (await api.get("/api/projects?status=all")).json()) as { items: P[] }).items.map((p) => p.slug);
    const before = await ids();
    expect(before.indexOf(a)).toBeLessThan(before.indexOf(b));

    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-projets").click();
    const list = admin.getByTestId("admin-project-list");
    await expect(list.getByTestId(`admin-project-row-${b}`)).toBeVisible();

    const put = page.waitForResponse((r) => r.url().endsWith("/api/projects/order") && r.request().method() === "PUT");
    await list.getByTestId(`admin-project-up-${b}`).click();
    expect((await put).status()).toBe(200);
    const after = await ids();
    expect(after.indexOf(b)).toBe(after.indexOf(a) - 1);
    // Ordre visuel cohérent après rechargement de la liste.
    const rows = await list.locator('[data-testid^="admin-project-row-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    expect(rows.indexOf(`admin-project-row-${b}`)).toBe(rows.indexOf(`admin-project-row-${a}`) - 1);

    // Annuler la confirmation ne supprime rien.
    await list.getByTestId(`admin-project-delete-${a}`).click();
    await expect(page.getByTestId("confirm-dialog")).toBeVisible();
    await page.getByTestId("confirm-cancel").click();
    await expect(page.getByTestId("confirm-dialog")).toHaveCount(0);
    expect(await ids()).toContain(a);

    const del = page.waitForResponse((r) => /\/api\/projects\/\d+$/.test(r.url()) && r.request().method() === "DELETE");
    await list.getByTestId(`admin-project-delete-${a}`).click();
    await page.getByTestId("confirm-accept").click();
    expect((await del).status()).toBe(204);
    await expect(list.getByTestId(`admin-project-row-${a}`)).toHaveCount(0);
    await expect(page.getByTestId("toast-success").filter({ hasText: "Projet supprimé" })).toBeVisible();
    const final = await ids();
    expect(final).not.toContain(a);
    expect(final).toContain(b);

    // Côté public : le projet supprimé n'apparaît plus.
    await page.getByTestId("dock-item-projects").click();
    await expect(page.getByTestId("window-projects").getByTestId(`project-card-${b}`)).toBeVisible();
    await expect(page.getByTestId("window-projects").getByTestId(`project-card-${a}`)).toHaveCount(0);
    await api.dispose();
    expect(errors.filter((e) => !e.includes("401"))).toEqual([]);
  });

  test("Prospection : création, changement de statut, relance effectuée", async ({ page }) => {
    const errors = trackErrors(page);
    const api = await adminApi();
    const admin = await loginAdmin(page);
    await admin.getByTestId("admin-nav-prospection").click();
    await expect(admin.getByTestId("admin-prospection")).toBeVisible();

    // 1. Création par le formulaire.
    const name = unique("Prospect E2E");
    await admin.getByTestId("prospect-new").click();
    const form = admin.getByTestId("prospect-form");
    await form.getByTestId("prospect-name").fill(name);
    await form.getByTestId("prospect-company").fill("ACME E2E");
    await form.getByTestId("prospect-email").fill("prospect@example.com");
    await form.getByTestId("prospect-value").fill("2500");
    const post = page.waitForResponse((r) => r.url().endsWith("/api/prospects") && r.request().method() === "POST");
    await form.getByTestId("prospect-save").click();
    const created = await post;
    expect(created.status(), await created.text()).toBe(201);
    const prospect = (await created.json()) as { id: number; status: string; estimatedValue: number | null };
    expect(prospect).toMatchObject({ status: "new", estimatedValue: 2500 });
    await expect(page.getByTestId("toast-success").filter({ hasText: "Prospect ajouté" })).toBeVisible();
    const row = admin.getByTestId(`prospect-row-${prospect.id}`);
    await expect(row).toContainText(name);
    await expect(row).toContainText("Nouveau");

    // 2. Changement de statut.
    const detail = page.waitForResponse((r) => r.url().endsWith(`/api/prospects/${prospect.id}`) && r.request().method() === "GET");
    await row.click();
    expect((await detail).status()).toBe(200);
    const edit = admin.getByTestId("prospect-form");
    await expect(edit.getByTestId("prospect-name")).toHaveValue(name);
    // Sans nouvelle tentative : un statut perdu juste après l'ouverture de la fiche doit faire échouer le test.
    await edit.getByTestId("prospect-status").selectOption("meeting");
    await expect(edit.getByTestId("prospect-status")).toHaveValue("meeting");
    await expect(edit.getByTestId("prospect-save")).toBeEnabled();
    const patch = page.waitForResponse((r) => r.url().endsWith(`/api/prospects/${prospect.id}`) && r.request().method() === "PATCH");
    await edit.getByTestId("prospect-save").click();
    expect((await patch).status()).toBe(200);
    await expect(admin.getByTestId(`prospect-row-${prospect.id}`)).toContainText("RDV");
    expect(((await (await api.get(`/api/prospects/${prospect.id}`)).json()) as { status: string }).status).toBe("meeting");

    // 3. Relance due (créée hier via l'API) → « Fait » dans l'onglet Relances.
    const due = await api.post("/api/prospects", { data: { name: unique("Relance E2E"), nextFollowUp: parisDay(-1) } });
    expect(due.status(), await due.text()).toBe(201);
    const dueId = ((await due.json()) as { id: number }).id;
    await admin.getByRole("radio", { name: "Relances" }).click();
    const item = admin.getByTestId(`followup-${dueId}`);
    await expect(item).toBeVisible();
    const done = page.waitForResponse((r) => r.url().endsWith(`/api/prospects/${dueId}`) && r.request().method() === "PATCH");
    await item.getByTestId(`followup-done-${dueId}`).click();
    expect((await done).status()).toBe(200);
    await expect(admin.getByTestId(`followup-${dueId}`)).toHaveCount(0);
    const after = (await (await api.get(`/api/prospects/${dueId}`)).json()) as Record<string, unknown>;
    expect(after).toMatchObject({ nextFollowUp: null, status: "contacted" });
    expect(after.lastContactedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await api.dispose();
    expect(errors.filter((e) => !e.includes("401"))).toEqual([]);
  });
});
