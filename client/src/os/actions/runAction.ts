import type { EggStep, TerminalLeafAction, TerminalMusicOp } from "@/api/types";
import { playEffect } from "@/animations/effects/store";
import { apps, type AppId } from "@/apps/registry";
import { assetUrl } from "@/lib/api";
import { openUrl } from "@/lib/openUrl";
import { runSystemOp } from "@/os/systemActions";
import { runMusicOp } from "@/store/music";
import { toast, useToastsStore } from "@/store/toasts";
import { useWindowsStore } from "@/store/windows";
import { nextFxKey, useFxStore } from "./fxStore";
import { fillText, fillUrl, isAllowedFileUrl } from "./tokens";

/**
 * Exécuteur unique des actions (API v1.10, PLAN §1 octies) : Terminal, déclencheurs secrets et easter eggs.
 * Aucune exécution de code : chaque action est une donnée interprétée ici. Textes toujours rendus comme texte.
 */
export type RunOptions = {
  /** Essai depuis l'admin du Terminal : rien n'est ouvert ni exécuté, on décrit seulement l'action. */
  dryRun?: boolean;
  /** Ligne ajoutée plus tard (action asynchrone, ex. `Aucun morceau trouvé : …`). */
  onLine?: (line: string) => void;
  /** Nom affiché dans les messages d'erreur. */
  name?: string;
  args?: string[];
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** Action `music` (v1.8) : lecteur global sans ouvrir Musique ; le résultat arrive après le chargement des pistes. */
async function playMusic(op: TerminalMusicOp, track: string | undefined, onLine?: (line: string) => void) {
  const message = await runMusicOp(op, track);
  if (!message) return;
  if (onLine) onLine(message);
  else toast.error(message);
}

/** Action `sound` : un échec de lecture (pas de geste utilisateur, fichier absent) est ignoré silencieusement. */
async function playSound(url: string, volume: number): Promise<void> {
  try {
    const audio = new Audio(assetUrl(url));
    audio.volume = clamp(volume, 0, 1);
    await audio.play();
  } catch {
    // Lecture refusée par le navigateur : rien à signaler.
  }
}

let wallpaperTimer: number | undefined;

/** Fond temporaire (jamais enregistré) ; vidéo remplacée par rien en reduced-motion (le fond actuel reste). */
function applyWallpaper(action: Extract<TerminalLeafAction, { type: "wallpaper" }>): boolean {
  if (action.mode === "scene" && !action.scene) return false;
  if (action.mode !== "scene" && !isAllowedFileUrl(action.url)) return false;
  if (action.mode === "video" && reducedMotion()) return true;
  const fx = useFxStore.getState();
  window.clearTimeout(wallpaperTimer);
  fx.setWallpaper({ mode: action.mode, scene: action.scene, url: action.url });
  if (action.durationMs !== null) {
    wallpaperTimer = window.setTimeout(
      () => useFxStore.getState().setWallpaper(null),
      clamp(action.durationMs, 1000, 600000),
    );
  }
  return true;
}

export function runAction(action: TerminalLeafAction, options: RunOptions = {}): string[] {
  const name = options.name ?? "action";
  const args = options.args ?? [];
  const dry = options.dryRun === true;
  switch (action.type) {
    case "print":
      return action.lines.map((line) => fillText(line, args));
    case "open-app": {
      const app = apps.find((a) => a.id === action.appId);
      if (!app) return [`${name} : application introuvable`];
      if (!dry) useWindowsStore.getState().open(app.id as AppId);
      return dry ? [`{gray}→ ouvre ${app.title}{/}`] : [];
    }
    case "open-url": {
      const url = fillUrl(action.url, args);
      if (!url) return [`{red}${name} : adresse invalide{/}`];
      if (!dry) openUrl(url, { inSafari: action.inSafari ?? false });
      return [`{gray}Ouverture de ${url} ${action.inSafari ? "dans Safari" : "dans un nouvel onglet"}…{/}`];
    }
    case "open-file": {
      if (!isAllowedFileUrl(action.url)) return [`{red}${name} : fichier invalide{/}`];
      if (!dry) useWindowsStore.getState().open("preview", [encodeURIComponent(action.url)]);
      return [`{gray}Ouverture du fichier dans Aperçu…{/}`];
    }
    case "system":
      return dry ? [`{gray}→ action système : ${action.op}{/}`] : [`{gray}${runSystemOp(action.op)}{/}`];
    case "effect":
      if (!dry) playEffect(action.effect, action.durationMs);
      return dry ? [`{gray}→ effet ${action.effect}{/}`] : [];
    case "music": {
      const track = action.track === undefined ? undefined : fillText(action.track, args).trim() || undefined;
      if (dry) return [`{gray}→ musique : ${action.op}${track ? ` « ${track} »` : ""}{/}`];
      void playMusic(action.op, track, options.onLine);
      return [];
    }
    case "rain": {
      if (dry) return [`{gray}→ pluie de ${action.style === "emoji" ? action.emoji.join(" ") : "confettis"}{/}`];
      const durationMs = clamp(action.durationMs, 500, 15000);
      if (action.style === "confetti" || action.emoji.length === 0) playEffect("confetti", durationMs);
      else useFxStore.getState().setRain({ emoji: action.emoji.slice(0, 10), durationMs, key: nextFxKey() });
      return [];
    }
    case "notify": {
      if (dry) return [`{gray}→ notification « ${action.title} »{/}`];
      useToastsStore.getState().push(
        {
          title: action.title,
          message: action.body || undefined,
          tone: "info",
          iconUrl: isAllowedFileUrl(action.iconUrl) ? action.iconUrl : null,
        },
        clamp(action.durationMs, 2000, 15000),
      );
      return [];
    }
    case "wallpaper":
      if (dry) return [`{gray}→ fond temporaire (${action.mode}){/}`];
      return applyWallpaper(action) ? [] : [`{red}${name} : fond invalide{/}`];
    case "sound":
      if (dry) return ["{gray}→ son{/}"];
      if (!isAllowedFileUrl(action.url)) return [`{red}${name} : son invalide{/}`];
      void playSound(action.url, action.volume);
      return [];
    case "splash":
      if (dry) return [`{gray}→ message « ${action.title} »{/}`];
      useFxStore.getState().setSplash({
        title: action.title,
        text: action.text,
        theme: action.theme,
        durationMs: action.durationMs === null ? null : clamp(action.durationMs, 1000, 30000),
        key: nextFxKey(),
      });
      return [];
    case "hint":
      if (dry) return [`{gray}→ révèle l'indice n°${action.hintId}{/}`];
      void revealHint(action.hintId, options.onLine);
      return [];
  }
}

/**
 * Action `hint` (v1.11) : indice publié révélé dans le Terminal s'il est ouvert (sinon en notification) et marqué
 * trouvé ; indice inconnu ou non publié → ignorée.
 */
async function revealHint(hintId: number, onLine?: (line: string) => void): Promise<void> {
  // Store des indices chargé à la demande (hors du chargement initial).
  const { findHint, hintLine, useHintsStore } = await import("@/os/hints/store");
  const hint = await findHint(hintId);
  if (!hint) return;
  useHintsStore.getState().markFound(hint.id);
  const terminalOpen = useWindowsStore.getState().windows.some((w) => w.appId === "terminal" && !w.minimized);
  if (onLine) onLine(`{yellow}${hintLine(hint)}{/}`);
  else if (terminalOpen) printToTerminal([`{yellow}${hintLine(hint)}{/}`]);
  else
    useToastsStore
      .getState()
      .push({ title: `Indice ${hint.index} · ${hint.value}`, message: hint.text, tone: "info" }, 8000);
}

/** Attente interrompable (Échap). */
function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/** `print` hors Terminal : ouvre le Terminal puis y affiche les lignes. */
export function printToTerminal(lines: string[]): void {
  useFxStore.getState().pushPrint(lines);
  useWindowsStore.getState().open("terminal");
}

/**
 * Étapes d'un easter egg, dans l'ordre, avec leur délai (attente AVANT l'action). Seules les lignes `print` sont
 * affichées (dans le Terminal, ou via `onPrint` quand l'egg est lancé depuis le Terminal).
 */
export async function runSteps(
  steps: EggStep[],
  options: {
    signal?: AbortSignal;
    args?: string[];
    onPrint?: (lines: string[]) => void;
    onLine?: (line: string) => void;
  } = {},
): Promise<void> {
  for (const step of steps) {
    if (step.delayMs > 0) await wait(clamp(step.delayMs, 0, 60000), options.signal);
    if (options.signal?.aborted) return;
    const lines = runAction(step.action, { name: "easter egg", args: options.args, onLine: options.onLine });
    if (step.action.type === "print" && lines.length) (options.onPrint ?? printToTerminal)(lines);
  }
}
