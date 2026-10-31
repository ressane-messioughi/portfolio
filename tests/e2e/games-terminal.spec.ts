import { Chess } from "chess.js";
import { expect, test, type Page } from "@playwright/test";
import { expectNoAxeViolations } from "./a11y-shared";

/**
 * Q20 / Q22 — Jeux (le jeu JOUE vraiment, mesuré sur le canvas / le FEN) et Terminal v1.7 / v1.7.2
 * (more info, games, snake, sudo root, fullscreen, commandes cachées, effets, arguments → Safari, Konami).
 */

const PROMPT = "ressane@portfolio ~ %";
const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

async function openTerminal(page: Page) {
  await page.goto("/#/terminal");
  const app = page.getByTestId("terminal-app");
  await expect(app).toBeVisible();
  return app;
}

async function run(page: Page, command: string) {
  const app = page.getByTestId("terminal-app");
  const before = await app.getByTestId("terminal-entry").count();
  const input = app.getByTestId("terminal-input");
  await input.fill(command);
  await input.press("Enter");
  await expect(app.getByTestId("terminal-entry")).toHaveCount(before + 1);
  return app.getByTestId("terminal-entry").last();
}

test.describe("Jeux (v1.7) : ils jouent vraiment", () => {
  test("dossier Jeux : icône du bureau → arcade → 3 jeux", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("desktop-icon-arcade").dblclick();
    const arcade = page.getByTestId("arcade-app");
    await expect(arcade).toBeVisible();
    for (const g of ["snake", "chess", "tetris"]) await expect(arcade.getByTestId(`arcade-${g}`)).toBeVisible();
    await arcade.getByTestId("arcade-tetris").click();
    await expect(page.getByTestId("game-tetris")).toBeVisible();
  });

  test("Snake (ouvert par la commande « snake ») : démarre au clavier, la tête avance, puis tourne vers le haut", async ({ page }) => {
    await openTerminal(page);
    await run(page, "snake");
    const game = page.getByTestId("game-snake");
    await expect(game).toBeVisible();
    const board = game.getByTestId("snake-board");
    await expect(board).toHaveAttribute("data-status", "ready");
    await game.focus();
    await page.keyboard.press("ArrowRight");
    await expect(board).toHaveAttribute("data-status", "playing");
    await expect(board).toHaveAttribute("data-length", "3");
    const head = async () => ((await board.getAttribute("data-head")) ?? "").split(",").map(Number);
    const [x0, y0] = await head();
    await expect.poll(async () => (await head())[0], { message: "la tête n'avance pas vers la droite" }).toBeGreaterThan(x0);
    expect((await head())[1]).toBe(y0);
    await page.keyboard.press("ArrowUp");
    await expect(board).toHaveAttribute("data-dir", "up");
    const yUp = (await head())[1];
    await expect.poll(async () => (await head())[1], { message: "la tête ne monte pas après ArrowUp" }).toBeLessThan(yUp);
    await page.keyboard.press("p");
    await expect(board).toHaveAttribute("data-status", "paused");
    const frozen = await board.getAttribute("data-head");
    await page.waitForTimeout(400);
    await expect(board).toHaveAttribute("data-head", frozen!);
  });

  test("Tetris (commande « tetris ») : ArrowUp fait tourner la pièce, ArrowLeft la déplace", async ({ page }) => {
    await openTerminal(page);
    await run(page, "tetris");
    const game = page.getByTestId("game-tetris");
    await expect(game).toBeVisible();
    const board = game.getByTestId("tetris-board");
    await game.getByTestId("tetris-overlay").getByRole("button").first().click();
    await expect(board).toHaveAttribute("data-status", "playing");
    // Pièce O : rotation sans objet → nouvelle partie (au plus 6 essais).
    for (let i = 0; i < 6 && (await board.getAttribute("data-piece")) === "O"; i++) {
      await game.getByTestId("tetris-restart").click();
      await expect(board).toHaveAttribute("data-status", "playing");
    }
    await game.focus();
    const rot = async () => Number(await board.getAttribute("data-rotation"));
    const r0 = await rot();
    await page.keyboard.press("ArrowUp");
    await expect.poll(rot, { message: "data-rotation inchangé après ArrowUp" }).toBe((r0 + 1) % 4);
    await page.keyboard.press("c"); // rotation inverse
    await expect.poll(rot).toBe(r0);
    const x = Number(await board.getAttribute("data-x"));
    await page.keyboard.press("ArrowLeft");
    await expect.poll(async () => Number(await board.getAttribute("data-x"))).toBe(x - 1);
    expect(["I", "O", "T", "S", "Z", "J", "L"]).toContain(await board.getAttribute("data-piece"));
  });

  test("Échecs (commande « chess ») : e2-e4 au clavier/clic, l'IA répond par un coup LÉGAL", async ({ page }) => {
    await openTerminal(page);
    await run(page, "chess");
    const game = page.getByTestId("game-chess");
    await expect(game).toBeVisible();
    const board = game.getByTestId("chess-board");
    await expect(board).toHaveAttribute("data-turn", "w");
    const start = (await board.getAttribute("data-fen"))!;
    await game.getByTestId("chess-square-e2").click();
    await expect(game.getByTestId("chess-square-e4")).toHaveAttribute("data-target", "true");
    await game.getByTestId("chess-square-e4").click();
    // Réponse de l'IA : retour au trait des blancs, plus de réflexion.
    await expect(board).toHaveAttribute("data-turn", "w", { timeout: 20_000 });
    await expect(board).not.toHaveAttribute("data-thinking", "true");
    const after = (await board.getAttribute("data-fen"))!;

    const chess = new Chess(start);
    chess.move("e4");
    const legal = chess.moves({ verbose: true }).map((m) => {
      const c = new Chess(chess.fen());
      c.move(m.san);
      return c.fen().split(" ").slice(0, 4).join(" ");
    });
    expect(legal, `FEN après la réponse de l'IA non légal : ${after}`).toContain(after.split(" ").slice(0, 4).join(" "));
    await expect(game.getByTestId("chess-history")).toContainText("e4");
  });

  test("axe : Snake, Tetris, Échecs, dossier Jeux", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [hash, id] of [["jeux", "arcade"], ["snake", "snake"], ["tetris", "tetris"], ["echecs", "chess"]] as const) {
      await page.goto(`/#/${hash}`);
      await expect(page.getByTestId(`window-${id}`)).toBeVisible();
      await expectNoAxeViolations(page, `jeu ${id}`, `[data-testid="window-${id}"]`);
    }
  });
});

test.describe("Terminal v1.7 / v1.7.2", () => {
  test("more info : profil complet, sans téléphone ni e-mail ; games liste les 3 jeux", async ({ page }) => {
    await openTerminal(page);
    const info = await run(page, "more info");
    await expect(info).toContainText("Ressane Messioughi");
    await expect(info).toContainText("Profil");
    const text = await info.innerText();
    expect(text).not.toMatch(/\+33|\b0[67](?:[ .]?\d{2}){4}\b/);
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
    const games = await run(page, "games");
    for (const g of ["snake", "chess", "tetris"]) await expect(games).toContainText(g);
  });

  test("sudo root ouvre la connexion admin ; fullscreen bascule le plein écran", async ({ page }) => {
    await openTerminal(page);
    await run(page, "sudo root");
    await expect(page.getByTestId("window-login")).toBeVisible();
    await openTerminal(page);
    await run(page, "fullscreen");
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null), { message: "pas de plein écran" }).toBe(true);
    await page.evaluate(() => document.exitFullscreen().catch(() => undefined));
  });

  test("commandes cachées : absentes de help, ls et Tab, mais exécutables (sudo → texte + effet shake)", async ({ page }) => {
    await openTerminal(page);
    const help = await run(page, "help");
    for (const hidden of ["sudo", "matrix", "konami"]) await expect(help).not.toContainText(hidden);
    await expect(help).toContainText("google");
    const ls = await run(page, "ls");
    await expect(ls).not.toContainText("konami");
    const input = page.getByTestId("terminal-input");
    await input.fill("sud");
    await input.press("Tab");
    await expect(input).toHaveValue("sud");
    await input.fill("matri");
    await input.press("Tab");
    await expect(input).toHaveValue("matri");

    const sudo = await run(page, "sudo");
    await expect(sudo).toContainText("Bien essayé");
    const overlay = page.getByTestId("effect-overlay");
    await expect(overlay).toHaveAttribute("data-effect", "shake");
    await expect(overlay).toHaveCount(0, { timeout: 5_000 }); // 800 ms
  });

  test("matrix : effet plein écran, Échap l'arrête ; reduced-motion → data-reduced", async ({ page }) => {
    await openTerminal(page);
    await run(page, "matrix");
    const overlay = page.getByTestId("effect-overlay");
    await expect(overlay).toHaveAttribute("data-effect", "matrix");
    await page.keyboard.press("Escape");
    await expect(overlay).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await run(page, "matrix");
    await expect(overlay).toHaveAttribute("data-reduced", "true");
  });

  test("« google chats » → Safari (v1.9 : check, refus → page dédiée) ; « google » seul → usage", async ({ page, context }) => {
    await context.route(/^https:\/\/([a-z0-9-]+\.)*google\.com\//, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>simulé</p>" }));
    await context.route("**/api/browser/check**", (r) => { const u = new URL(r.request().url()).searchParams.get("url") ?? ""; return r.fulfill({ json: { url: u, finalUrl: u, embeddable: false, reason: "x-frame-options", status: 200, title: null } }); });
    await openTerminal(page);
    const usage = await run(page, "google");
    await expect(usage).toContainText("usage : google <argument>");
    await run(page, "google chats");
    const safari = page.getByTestId("safari-app");
    await expect(safari).toBeVisible();
    await expect(page.getByTestId("safari-address")).toHaveValue(/google\.com\/search\?q=chats/);
    await expect(page.getByTestId("safari-refused")).toContainText("Ce site refuse l'affichage intégré");
    const open = page.getByTestId("safari-refused").getByRole("link", { name: /Ouvrir dans un nouvel onglet/ });
    await expect(open).toContainText("Ouvrir dans un nouvel onglet");
    await expect(open).toHaveAttribute("href", "https://www.google.com/search?q=chats");
    expect(context.pages()).toHaveLength(1);
  });

  test("commande inconnue : suggestion « Vouliez-vous dire » ; man est intégrée", async ({ page }) => {
    await openTerminal(page);
    const out = await run(page, "projetz");
    await expect(out).toContainText("zsh: command not found: projetz");
    await expect(out).toContainText("Vouliez-vous dire projets ?");
    const man = await run(page, "man cv");
    await expect(man).not.toContainText("command not found");
    await expect(page.getByTestId("terminal-app")).toContainText(PROMPT);
  });

  test("R-27 : avertissement au démarrage du Terminal (commandes enregistrées)", async ({ page }) => {
    await openTerminal(page);
    const notice = page.getByTestId("terminal-recording-notice");
    await expect(notice).toContainText("Les commandes tapées sont enregistrées — n'y saisissez pas d'informations personnelles.");
    const input = page.getByTestId("terminal-input");
    await input.fill("clear");
    await input.press("Enter");
    await expect(page.getByTestId("terminal-entry")).toHaveCount(0);
    await expect(notice, "conservé après clear").toBeVisible();
  });

  test("Konami sur le bureau (v1.10 : egg seed « Code Konami ») → confetti + notification, sans ouvrir le Terminal ; ignoré si le focus est dans un champ", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("desktop")).toBeVisible();
    await page.waitForLoadState("networkidle"); // v1.10 : eggs chargés en différé
    await page.getByTestId("desktop").click({ position: { x: 700, y: 450 } });
    for (const k of KONAMI) await page.keyboard.press(k);
    const overlay = page.getByTestId("effect-overlay");
    await expect(overlay).toHaveAttribute("data-effect", "confetti");
    await expect(page.getByTestId("toast-info").filter({ hasText: "Code Konami" })).toBeVisible();
    await expect(page.getByTestId("terminal-app")).toHaveCount(0);
    await expect(overlay).toHaveCount(0, { timeout: 8_000 });

    await page.goto("/#/contact");
    const field = page.getByTestId("window-contact").locator("input, textarea").first();
    await field.click();
    for (const k of KONAMI) await page.keyboard.press(k);
    await page.waitForTimeout(400);
    await expect(overlay).toHaveCount(0);
  });
});
