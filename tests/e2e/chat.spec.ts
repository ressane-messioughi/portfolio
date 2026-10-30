import { expect, test, type Page } from "@playwright/test";
import { SEEN_STATE, adminApi, loginAdmin, unique } from "./helpers";

/**
 * Q10 — Chat direct (API §6 ter, sans bot) avec deux contextes navigateur : visiteur (app Messages) et admin.
 * Polling HTTP : le visiteur reçoit la réponse en ≤ ~4 s (marge 15 s).
 */

async function visitorSends(page: Page, text: string) {
  await page.goto("/#/messages");
  const view = page.getByTestId("chat-view");
  await expect(view).toBeVisible();
  await view.getByTestId("chat-input").fill(text);
  await view.getByTestId("chat-send").click();
  const mine = view.locator('[data-sender="visitor"]', { hasText: text });
  await expect(mine).toBeVisible();
  await expect(view.getByTestId("chat-pending")).toHaveCount(0);
  return view;
}

async function conversationIdFor(text: string): Promise<string> {
  const api = await adminApi();
  let id: string | undefined;
  await expect
    .poll(async () => {
      const inbox = (await (await api.get("/api/chat/inbox")).json()) as { items: Array<{ id: string; lastMessagePreview: string | null }> };
      id = inbox.items.find((c) => (c.lastMessagePreview ?? "").includes(text))?.id;
      return id;
    })
    .toBeTruthy();
  await api.dispose();
  return id!;
}

test.describe("Chat visiteur ↔ admin (2 contextes)", () => {
  test("visiteur écrit (app Messages) → admin répond par l'API → le visiteur reçoit sans recharger", async ({ page }) => {
    const text = unique("Bonjour depuis l'e2e");
    const view = await visitorSends(page, text);
    const id = await conversationIdFor(text);

    const api = await adminApi();
    const reply = unique("Réponse admin");
    const res = await api.post(`/api/chat/inbox/${id}/messages`, { data: { text: reply } });
    expect(res.status(), await res.text()).toBe(201);
    await api.dispose();

    await expect(view.locator('[data-sender="admin"]', { hasText: reply })).toBeVisible({ timeout: 15_000 });
    // La conversation survit au rechargement (jeton visiteur conservé).
    await page.reload();
    await expect(page.getByTestId("chat-view").locator('[data-sender="admin"]', { hasText: reply })).toBeVisible();
  });

  test("visiteur (contexte A) ↔ admin dans Admin > Chat (contexte B)", async ({ page, browser }) => {
    const text = unique("Question visiteur");
    const view = await visitorSends(page, text);
    const id = await conversationIdFor(text);

    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: SEEN_STATE });
    const adminPage = await adminCtx.newPage();
    try {
      const admin = await loginAdmin(adminPage);
      await admin.getByTestId("admin-nav-chat").click();
      await expect(admin.getByTestId("admin-chat")).toBeVisible();
      await admin.getByTestId(`chat-admin-item-${id}`).click();
      const thread = admin.getByTestId("chat-admin-thread");
      await expect(thread.getByTestId("chat-admin-messages")).toContainText(text);

      const reply = unique("Réponse depuis Admin");
      await thread.getByTestId("chat-admin-input").fill(reply);
      await thread.getByTestId("chat-admin-send").click();
      await expect(thread.getByTestId("chat-admin-messages")).toContainText(reply);

      await expect(view.locator('[data-sender="admin"]', { hasText: reply })).toBeVisible({ timeout: 15_000 });

      // Le visiteur répond : l'admin le voit par polling.
      const followUp = unique("Merci");
      await view.getByTestId("chat-input").fill(followUp);
      await view.getByTestId("chat-send").click();
      await expect(thread.getByTestId("chat-admin-messages")).toContainText(followUp, { timeout: 15_000 });
    } finally {
      await adminCtx.close();
    }
  });

  test("conversation fermée par l'admin : le visiteur voit « terminée » et peut en démarrer une nouvelle", async ({ page }) => {
    const text = unique("À fermer");
    const view = await visitorSends(page, text);
    const id = await conversationIdFor(text);
    const api = await adminApi();
    expect((await api.patch(`/api/chat/inbox/${id}`, { data: { status: "closed" } })).status()).toBe(200);
    await api.dispose();
    await expect(view.getByTestId("chat-closed")).toBeVisible({ timeout: 25_000 });
    await view.getByTestId("chat-new").click();
    await expect(view.getByTestId("chat-closed")).toHaveCount(0);
    await expect(view.getByTestId("chat-input")).toBeEnabled();
  });
});
