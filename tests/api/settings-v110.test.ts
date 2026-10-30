import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { bearer, buildApp, detailPaths, expectApiError, login } from "./helpers.js";
import { NOTICE_V111 } from "./v111.js";

/** Q33 (réglages) — API v1.10 §6 bis : accentColor, cvButton, visitorWidget, analytics (défauts, fusion par champ, 400). */

// v1.11 (CONTENT §11) : nouveau défaut ; base neuve → noticeVersion 1 (API v1.11 révisée).
const NOTICE = NOTICE_V111;
const ACCENTS = ["orange", "blue", "purple", "pink", "red", "yellow", "green", "graphite"];
let ctx: ReturnType<typeof buildApp>;
let auth: { Authorization: string };
afterEach(() => ctx?.cleanup());
async function setup() {
  ctx = buildApp();
  auth = bearer(await login(ctx.app));
}
const patch = (b: unknown) => request(ctx.app).patch("/api/settings").set(auth).send(b as object);
const get = async () => (await request(ctx.app).get("/api/settings")).body;

describe("défauts v1.10 (GET public)", () => {
  it("accentColor orange ; cvButton ; visitorWidget ; analytics", async () => {
    await setup();
    const s = await get();
    expect(s.accentColor).toBe("orange");
    expect(s.cvButton).toEqual({ enabled: true, label: "Télécharger le CV (PDF)", desktopPlacement: "headline", ios: true });
    expect(s.visitorWidget).toEqual({ enabled: true, ios: true, showToday: true });
    expect(s.analytics).toEqual({ enabled: true, retentionMonths: 13, historyRetentionDays: 90, replayEnabled: true, replayRetentionDays: 30, replayQuotaMb: 1024 });
    expect(s.privacy).toEqual({ noticeText: NOTICE, noticeVersion: 1, controllerName: "Ressane Messioughi", contactEmail: null });
  });
});

describe("PATCH v1.10", () => {
  it.each(ACCENTS)("accentColor %s accepté et persistant", async (a) => {
    await setup();
    const r = await patch({ accentColor: a });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.accentColor).toBe(a);
    expect((await get()).accentColor).toBe(a);
  });

  it("fusion par champ : cvButton, visitorWidget, analytics (les autres champs restent)", async () => {
    await setup();
    let r = await patch({ cvButton: { label: "Mon CV" } });
    expect(r.status).toBe(200);
    expect(r.body.cvButton).toEqual({ enabled: true, label: "Mon CV", desktopPlacement: "headline", ios: true });
    r = await patch({ cvButton: { desktopPlacement: "widget", ios: false } });
    expect(r.body.cvButton).toEqual({ enabled: true, label: "Mon CV", desktopPlacement: "widget", ios: false });
    r = await patch({ visitorWidget: { showToday: false } });
    expect(r.body.visitorWidget).toEqual({ enabled: true, ios: true, showToday: false });
    r = await patch({ analytics: { retentionMonths: 6 } });
    expect(r.body.analytics).toEqual({ enabled: true, retentionMonths: 6, historyRetentionDays: 90, replayEnabled: true, replayRetentionDays: 30, replayQuotaMb: 1024 });
    r = await patch({ analytics: { enabled: false, replayEnabled: false, historyRetentionDays: 7, replayRetentionDays: 90 } });
    expect(r.body.analytics).toEqual({ enabled: false, retentionMonths: 6, historyRetentionDays: 7, replayEnabled: false, replayRetentionDays: 90, replayQuotaMb: 1024 });
    expect(r.body.cvButton.label, "autres objets inchangés").toBe("Mon CV");
    const s = await get();
    expect(s.visitorWidget.showToday).toBe(false);
    expect(s.analytics.retentionMonths).toBe(6);
    expect(s.analytics.replayEnabled).toBe(false);
  });

  it.each([
    ["accentColor hors liste", { accentColor: "cyan" }, "accentColor"],
    ["accentColor hex", { accentColor: "#ff9500" }, "accentColor"],
    ["accentColor null", { accentColor: null }, "accentColor"],
    ["cvButton.label vide", { cvButton: { label: "" } }, "cvButton.label"],
    ["cvButton.label > 40", { cvButton: { label: "l".repeat(41) } }, "cvButton.label"],
    ["cvButton.desktopPlacement inconnu", { cvButton: { desktopPlacement: "dock" } }, "cvButton.desktopPlacement"],
    ["cvButton.enabled non booléen", { cvButton: { enabled: "oui" } }, "cvButton.enabled"],
    ["cvButton.ios non booléen", { cvButton: { ios: 1 } }, "cvButton.ios"],
    ["cvButton null", { cvButton: null }, "cvButton"],
    ["cvButton vide", { cvButton: {} }, "cvButton"],
    ["visitorWidget.showToday non booléen", { visitorWidget: { showToday: "non" } }, "visitorWidget.showToday"],
    ["visitorWidget vide", { visitorWidget: {} }, "visitorWidget"],
    ["analytics.retentionMonths 0", { analytics: { retentionMonths: 0 } }, "analytics.retentionMonths"],
    ["analytics.retentionMonths 14", { analytics: { retentionMonths: 14 } }, "analytics.retentionMonths"],
    ["analytics.retentionMonths 2.5", { analytics: { retentionMonths: 2.5 } }, "analytics.retentionMonths"],
    ["analytics.enabled non booléen", { analytics: { enabled: "false" } }, "analytics.enabled"],
    ["analytics null", { analytics: null }, "analytics"],
    ["analytics.historyRetentionDays 6", { analytics: { historyRetentionDays: 6 } }, "analytics.historyRetentionDays"],
    ["analytics.historyRetentionDays 91", { analytics: { historyRetentionDays: 91 } }, "analytics.historyRetentionDays"],
    ["analytics.replayRetentionDays 6", { analytics: { replayRetentionDays: 6 } }, "analytics.replayRetentionDays"],
    ["analytics.replayRetentionDays 91", { analytics: { replayRetentionDays: 91 } }, "analytics.replayRetentionDays"],
    ["analytics.replayQuotaMb 99", { analytics: { replayQuotaMb: 99 } }, "analytics.replayQuotaMb"],
    ["analytics.replayQuotaMb 10001", { analytics: { replayQuotaMb: 10001 } }, "analytics.replayQuotaMb"],
    ["analytics.replayEnabled non booléen", { analytics: { replayEnabled: 1 } }, "analytics.replayEnabled"],
    ["privacy.noticeText vide", { privacy: { noticeText: "" } }, "privacy.noticeText"],
    ["privacy.noticeText > 400", { privacy: { noticeText: "n".repeat(401) } }, "privacy.noticeText"],
    ["privacy.controllerName vide", { privacy: { controllerName: "" } }, "privacy.controllerName"],
    ["privacy.controllerName > 100", { privacy: { controllerName: "c".repeat(101) } }, "privacy.controllerName"],
    ["privacy.contactEmail invalide", { privacy: { contactEmail: "pas-un-mail" } }, "privacy.contactEmail"],
    ["privacy null", { privacy: null }, "privacy"],
  ])("%s → 400 (%s)", async (_l, b, p) => {
    await setup();
    const before = await get();
    const r = await patch(b);
    expectApiError(r, 400, "VALIDATION_ERROR");
    expect(detailPaths(r)).toContain(p);
    const after = await get();
    for (const k of ["accentColor", "cvButton", "visitorWidget", "analytics", "privacy"]) expect(after[k]).toEqual(before[k]);
  });

  it("privacy : fusion par champ ; noticeVersion +1 à chaque changement de noticeText, ignoré en PATCH, inchangé si texte identique", async () => {
    await setup();
    const v0 = (await get()).privacy.noticeVersion as number;
    let r = await patch({ privacy: { contactEmail: "rgpd@ressane.test" } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.privacy).toEqual({ noticeText: NOTICE, noticeVersion: v0, controllerName: "Ressane Messioughi", contactEmail: "rgpd@ressane.test" });
    r = await patch({ privacy: { noticeText: "Nouveau texte." } });
    expect(r.body.privacy).toMatchObject({ noticeText: "Nouveau texte.", noticeVersion: v0 + 1, contactEmail: "rgpd@ressane.test" });
    r = await patch({ privacy: { noticeText: "Nouveau texte." } });
    expect(r.body.privacy.noticeVersion, "texte identique : pas d'incrément").toBe(v0 + 1);
    r = await patch({ privacy: { noticeVersion: 99, controllerName: "R. M." } });
    expect(r.status).toBe(200);
    expect(r.body.privacy).toMatchObject({ noticeVersion: v0 + 1, controllerName: "R. M." });
    r = await patch({ privacy: { noticeText: "Encore." } });
    expect(r.body.privacy.noticeVersion).toBe(v0 + 2);
    r = await patch({ privacy: { contactEmail: null } });
    expect(r.body.privacy.contactEmail).toBeNull();
    expect((await get()).privacy.noticeVersion).toBe(v0 + 2);
  });

  it("anonyme → 401", async () => {
    await setup();
    expectApiError(await request(ctx.app).patch("/api/settings").send({ accentColor: "blue" }), 401, "UNAUTHORIZED");
  });
});
