import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Keyboard, Play, Sparkles, Upload } from "lucide-react";
import type {
  TerminalAction,
  TerminalActionType,
  TerminalEffect,
  TerminalLeafAction,
  TerminalMusicOp,
  TerminalSystemOp,
} from "@/api/types";
import { TERMINAL_EFFECTS } from "@/api/types";
import { DEFAULT_EFFECT_MS, playEffect } from "@/animations/effects/store";
import { apps } from "@/apps/registry";
import { Button, Input, Select, Textarea, cn } from "@/components/ui";
import { runAction } from "@/os/actions/runAction";
import { isAllowedFileUrl } from "@/os/actions/tokens";
import { triggerKey } from "@/os/eggs/keys";
import { WALLPAPER_SCENES } from "@/wallpaper/scenes";
import type { ItemsResponse } from "@/api/types";
import { HINTS_PATH, type Hint } from "@/api/v111";
import { useFetch } from "@/hooks/useFetch";
import { TerminalLine } from "../../terminal/TerminalLine";
import { acceptFor, useFileUpload } from "../useImageUpload";

/**
 * Éditeur d'une action (API §6 quater, partagé avec les easter eggs §6 decies) : formulaires dédiés à chaque type,
 * téléversement des fichiers (image, vidéo, audio) et bouton « Essayer » pour les actions visuelles.
 */
export const TYPE_LABELS: Record<TerminalActionType, string> = {
  print: "Afficher du texte",
  "open-app": "Ouvrir une application",
  "open-url": "Ouvrir un lien",
  "open-file": "Ouvrir un fichier (Aperçu)",
  system: "Action système",
  effect: "Effet visuel",
  music: "Musique",
  rain: "Pluie (confettis ou emoji)",
  notify: "Notification",
  wallpaper: "Fond d'écran temporaire",
  sound: "Son",
  splash: "Message plein écran",
  hint: "Révéler un indice",
  sequence: "Séquence d'actions",
};
export const LEAF_TYPES: TerminalLeafAction["type"][] = [
  "print",
  "open-app",
  "open-url",
  "open-file",
  "system",
  "effect",
  "music",
  "rain",
  "notify",
  "wallpaper",
  "sound",
  "splash",
  "hint",
];
export const MUSIC_OPS: { value: TerminalMusicOp; label: string }[] = [
  { value: "play", label: "Lire (un morceau ou reprendre)" },
  { value: "pause", label: "Pause" },
  { value: "toggle", label: "Lecture / pause" },
  { value: "next", label: "Morceau suivant" },
  { value: "prev", label: "Morceau précédent" },
  { value: "stop", label: "Arrêter" },
];
export const EFFECT_LABELS: Record<TerminalEffect, string> = {
  confetti: "Confettis",
  matrix: "Pluie de code",
  shake: "Secousse",
  invert: "Couleurs inversées",
  rainbow: "Arc-en-ciel",
  crt: "Écran cathodique",
  party: "Fête (confettis + arc-en-ciel)",
};
const KEY_LABELS: Record<string, string> = { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
export const keyLabel = (key: string) => KEY_LABELS[key] ?? key.toUpperCase();
export const SYSTEM_OPS: { value: TerminalSystemOp; label: string }[] = [
  { value: "fullscreen", label: "Basculer le plein écran" },
  { value: "login", label: "Ouvrir la connexion" },
  { value: "logout", label: "Se déconnecter" },
  { value: "theme-toggle", label: "Basculer clair / sombre" },
  { value: "lock", label: "Verrouiller l'écran" },
];

export type LeafDraft = {
  type: TerminalLeafAction["type"];
  lines: string;
  appId: string;
  url: string;
  inSafari: boolean;
  op: TerminalSystemOp;
  effect: TerminalEffect;
  durationMs: number;
  musicOp: TerminalMusicOp;
  track: string;
  // v1.10
  rainStyle: "confetti" | "emoji";
  emoji: string;
  rainMs: number;
  title: string;
  body: string;
  iconUrl: string;
  notifyMs: number;
  wpMode: "scene" | "image" | "video";
  wpScene: string;
  wpUrl: string;
  wpMs: string;
  soundUrl: string;
  fileUrl: string;
  volume: number;
  splashText: string;
  splashTheme: "dark" | "light" | "accent";
  splashMs: string;
  hintId: number;
};

export const emptyLeaf = (type: LeafDraft["type"] = "print"): LeafDraft => ({
  type,
  lines: "",
  appId: "projects",
  url: "https://",
  inSafari: false,
  op: "fullscreen",
  effect: "confetti",
  durationMs: DEFAULT_EFFECT_MS,
  musicOp: "play",
  track: "",
  rainStyle: "confetti",
  emoji: "🎉 ✨",
  rainMs: 3000,
  title: "",
  body: "",
  iconUrl: "",
  notifyMs: 5000,
  wpMode: "scene",
  wpScene: WALLPAPER_SCENES[0]?.id ?? "city-night",
  wpUrl: "",
  wpMs: "10000",
  soundUrl: "",
  fileUrl: "",
  volume: 1,
  splashText: "",
  splashTheme: "accent",
  splashMs: "",
  hintId: 0,
});

export function leafToDraft(action: TerminalLeafAction): LeafDraft {
  const leaf = emptyLeaf(action.type);
  if (action.type === "print") leaf.lines = action.lines.join("\n");
  if (action.type === "open-app") leaf.appId = action.appId;
  if (action.type === "open-url") {
    leaf.url = action.url;
    leaf.inSafari = action.inSafari ?? false;
  }
  if (action.type === "system") leaf.op = action.op;
  if (action.type === "effect") {
    leaf.effect = action.effect;
    leaf.durationMs = action.durationMs ?? DEFAULT_EFFECT_MS;
  }
  if (action.type === "music") {
    leaf.musicOp = action.op;
    leaf.track = action.track ?? "";
  }
  if (action.type === "rain") {
    leaf.rainStyle = action.style;
    leaf.emoji = action.emoji.join(" ");
    leaf.rainMs = action.durationMs;
  }
  if (action.type === "notify") {
    leaf.title = action.title;
    leaf.body = action.body;
    leaf.iconUrl = action.iconUrl ?? "";
    leaf.notifyMs = action.durationMs;
  }
  if (action.type === "wallpaper") {
    leaf.wpMode = action.mode;
    leaf.wpScene = action.scene ?? leaf.wpScene;
    leaf.wpUrl = action.url ?? "";
    leaf.wpMs = action.durationMs === null ? "" : String(action.durationMs);
  }
  if (action.type === "sound") {
    leaf.soundUrl = action.url;
    leaf.volume = action.volume;
  }
  if (action.type === "splash") {
    leaf.title = action.title;
    leaf.splashText = action.text;
    leaf.splashTheme = action.theme;
    leaf.splashMs = action.durationMs === null ? "" : String(action.durationMs);
  }
  if (action.type === "hint") leaf.hintId = action.hintId;
  if (action.type === "open-file") leaf.fileUrl = action.url;
  return leaf;
}

/** Les lignes ne sont jamais trim() (v1.6.1) : indentation et alignement conservés. */
export function leafToAction(leaf: LeafDraft): TerminalLeafAction {
  if (leaf.type === "print") return { type: "print", lines: leaf.lines.replace(/\r/g, "").split("\n") };
  if (leaf.type === "open-app") return { type: "open-app", appId: leaf.appId };
  if (leaf.type === "system") return { type: "system", op: leaf.op };
  if (leaf.type === "effect") return { type: "effect", effect: leaf.effect, durationMs: leaf.durationMs };
  if (leaf.type === "music") {
    const track = leaf.musicOp === "play" ? leaf.track.trim() : "";
    return track ? { type: "music", op: leaf.musicOp, track } : { type: "music", op: leaf.musicOp };
  }
  const optionalMs = (value: string) => (value.trim() === "" ? null : Number(value));
  if (leaf.type === "rain") {
    const emoji = leaf.rainStyle === "emoji" ? leaf.emoji.split(/\s+/).filter(Boolean) : [];
    return { type: "rain", style: leaf.rainStyle, emoji, durationMs: leaf.rainMs };
  }
  if (leaf.type === "notify") {
    const iconUrl = leaf.iconUrl.trim() || null;
    return { type: "notify", title: leaf.title.trim(), body: leaf.body.trim(), iconUrl, durationMs: leaf.notifyMs };
  }
  if (leaf.type === "wallpaper") {
    const scene = leaf.wpMode === "scene" ? leaf.wpScene : null;
    const url = leaf.wpMode === "scene" ? null : leaf.wpUrl.trim() || null;
    return { type: "wallpaper", mode: leaf.wpMode, scene, url, durationMs: optionalMs(leaf.wpMs) };
  }
  if (leaf.type === "sound") return { type: "sound", url: leaf.soundUrl.trim(), volume: leaf.volume };
  if (leaf.type === "hint") return { type: "hint", hintId: leaf.hintId };
  if (leaf.type === "open-file") return { type: "open-file", url: leaf.fileUrl.trim() };
  if (leaf.type === "splash") {
    return {
      type: "splash",
      title: leaf.title.trim(),
      text: leaf.splashText.trim(),
      theme: leaf.splashTheme,
      durationMs: optionalMs(leaf.splashMs),
    };
  }
  return { type: "open-url", url: leaf.url.trim(), inSafari: leaf.inSafari };
}

/** Contrôles locaux d'une action (mêmes bornes que le serveur) ; erreurs ajoutées sous `prefix`. */
export function checkLeaf(leaf: TerminalLeafAction, prefix: string, errors: Record<string, string>): void {
  const range = (value: number | null, min: number, max: number) =>
    value !== null && Number.isInteger(value) && value >= min && value <= max;
  if (leaf.type === "hint" && !(Number.isInteger(leaf.hintId) && leaf.hintId > 0))
    errors[`${prefix}hintId`] = "Choisissez un indice.";
  if (leaf.type === "rain") {
    if (!range(leaf.durationMs, 500, 15000)) errors[`${prefix}durationMs`] = "Durée entre 500 et 15 000 ms.";
    if (leaf.style === "emoji" && (leaf.emoji.length < 1 || leaf.emoji.length > 10))
      errors[`${prefix}emoji`] = "De 1 à 10 emoji, séparés par des espaces.";
    if (leaf.emoji.some((e) => [...e].length > 8)) errors[`${prefix}emoji`] = "8 caractères maximum par emoji.";
  }
  if (leaf.type === "notify") {
    if (leaf.title.length < 1 || leaf.title.length > 60) errors[`${prefix}title`] = "Titre de 1 à 60 caractères.";
    if (leaf.body.length > 200) errors[`${prefix}body`] = "200 caractères maximum.";
    if (leaf.iconUrl !== null && !isAllowedFileUrl(leaf.iconUrl))
      errors[`${prefix}iconUrl`] = "Icône : fichier téléversé ou https://.";
    if (!range(leaf.durationMs, 2000, 15000)) errors[`${prefix}durationMs`] = "Durée entre 2 000 et 15 000 ms.";
  }
  if (leaf.type === "wallpaper") {
    if (leaf.mode === "scene" && !leaf.scene) errors[`${prefix}scene`] = "Choisissez une scène.";
    if (leaf.mode !== "scene" && !isAllowedFileUrl(leaf.url))
      errors[`${prefix}url`] = "Fichier téléversé ou https:// requis.";
    if (leaf.durationMs !== null && !range(leaf.durationMs, 1000, 600000))
      errors[`${prefix}durationMs`] = "Durée entre 1 000 et 600 000 ms (vide = jusqu'au rechargement).";
  }
  if (leaf.type === "open-file" && !(leaf.url.startsWith("/uploads/") || leaf.url.startsWith("/assets/")))
    errors[`${prefix}url`] = "Fichier téléversé (PDF ou image) requis.";
  if (leaf.type === "sound") {
    if (!isAllowedFileUrl(leaf.url)) errors[`${prefix}url`] = "Fichier audio téléversé ou https:// requis.";
    if (!(leaf.volume >= 0 && leaf.volume <= 1)) errors[`${prefix}volume`] = "Volume entre 0 et 1.";
  }
  if (leaf.type === "splash") {
    if (leaf.title.length < 1 || leaf.title.length > 80) errors[`${prefix}title`] = "Titre de 1 à 80 caractères.";
    if (leaf.text.length > 500) errors[`${prefix}text`] = "500 caractères maximum.";
    if (leaf.durationMs !== null && !range(leaf.durationMs, 1000, 30000))
      errors[`${prefix}durationMs`] = "Durée entre 1 000 et 30 000 ms (vide = fermeture au clic).";
  }
  if (leaf.type === "print") {
    if (leaf.lines.length > 200) errors[`${prefix}lines`] = "200 lignes maximum.";
    leaf.lines.forEach((line, i) => {
      if (line.length > 500) errors[`${prefix}lines.${i}`] = `Ligne ${i + 1} : 500 caractères maximum.`;
    });
  }
  if (leaf.type === "open-url" && !/^https:\/\/\S+$/.test(leaf.url.replace(/\{(args|1|2)\}/g, "x")))
    errors[`${prefix}url`] = "Adresse https:// requise.";
  if (leaf.type === "effect" && (leaf.durationMs === undefined || leaf.durationMs < 500 || leaf.durationMs > 15000))
    errors[`${prefix}durationMs`] = "Durée entre 500 et 15 000 ms.";
  if (leaf.type === "music" && leaf.track !== undefined && leaf.track.length > 120)
    errors[`${prefix}track`] = "120 caractères maximum.";
}

/** Premier message d'erreur dont le chemin commence par `prefix`. */
export const errorFor = (errors: Record<string, string>, prefix: string) =>
  Object.entries(errors).find(([path]) => path === prefix || path.startsWith(`${prefix}.`))?.[1];

export function FieldError({ message, testId }: { message?: string; testId?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1 text-[12px] text-[#ff8a84]" data-testid={testId}>
      {message}
    </p>
  );
}

export function LeafEditor({
  leaf,
  onChange,
  errors,
  prefix,
  testPrefix,
  allowTypeChange,
  types = LEAF_TYPES,
}: {
  leaf: LeafDraft;
  onChange: (leaf: LeafDraft) => void;
  errors: Record<string, string>;
  prefix: string;
  testPrefix: string;
  allowTypeChange: boolean;
  /** Types proposés (R-05 : pas d'`open-url` pour les eggs `date` et `visits`). */
  types?: TerminalLeafAction["type"][];
}) {
  return (
    <div className="grid gap-2.5">
      {allowTypeChange && (
        <Select
          aria-label="Type d'action de l'étape"
          value={leaf.type}
          onChange={(event) => onChange({ ...leaf, type: event.target.value as LeafDraft["type"] })}
          data-testid={`${testPrefix}-type`}
        >
          {types.map((type) => (
            <option key={type} value={type}>
              {TYPE_LABELS[type]}
            </option>
          ))}
        </Select>
      )}
      {leaf.type === "print" && (
        <>
          <Textarea
            aria-label="Lignes à afficher (une par ligne)"
            value={leaf.lines}
            onChange={(event) => onChange({ ...leaf, lines: event.target.value })}
            spellCheck={false}
            className="min-h-28 font-mono text-[12.5px] whitespace-pre"
            placeholder={"{green}Bonjour{/} !\n  ligne indentée"}
            data-testid={`${testPrefix}-lines`}
          />
          <p className="text-[11.5px] text-white/60">
            Couleurs : {"{green}…{/}"}, red, yellow, blue, magenta, cyan, white, gray, bold. Espaces conservés.
            Arguments : {"{args}"} (tous), {"{1}"}, {"{2}"}.
          </p>
          <div
            className="max-h-40 overflow-auto rounded-[7px] bg-[#1e1e1e] px-2.5 py-2 font-mono text-[12px] leading-[1.35] text-[#e5e5ea] [font-family:ui-monospace,Menlo,Monaco,monospace]"
            aria-label="Aperçu"
            role="group"
            data-testid={`${testPrefix}-preview`}
          >
            {leaf.lines.split("\n").map((line, i) => (
              <TerminalLine key={i} line={line} />
            ))}
          </div>
          <FieldError message={errorFor(errors, `${prefix}lines`)} />
        </>
      )}
      {leaf.type === "open-app" && (
        <Select
          aria-label="Application à ouvrir"
          value={leaf.appId}
          onChange={(event) => onChange({ ...leaf, appId: event.target.value })}
          data-testid={`${testPrefix}-app`}
        >
          {apps.map((app) => (
            <option key={app.id} value={app.id}>
              {app.title} ({app.id})
            </option>
          ))}
        </Select>
      )}
      {leaf.type === "open-url" && (
        <>
          <Input
            aria-label={
              leaf.inSafari ? "Adresse https à ouvrir dans Safari" : "Adresse https à ouvrir dans un nouvel onglet"
            }
            type="url"
            value={leaf.url}
            onChange={(event) => onChange({ ...leaf, url: event.target.value })}
            data-testid={`${testPrefix}-url`}
          />
          <label className="flex items-center gap-2 text-[12.5px] text-white/80">
            <input
              type="checkbox"
              checked={leaf.inSafari}
              onChange={(event) => onChange({ ...leaf, inSafari: event.target.checked })}
              data-testid={`${testPrefix}-in-safari`}
              className="accent-mac-accent"
            />
            Ouvrir dans Safari (sinon dans un nouvel onglet)
          </label>
          <p className="text-[11.5px] text-white/60">
            Arguments : {"{args}"}, {"{1}"}, {"{2}"} sont encodés dans l'URL (ex. https://duckduckgo.com/?q={"{args}"})
            ; juste après https:// ils sont insérés tels quels.
          </p>
          <FieldError message={errorFor(errors, `${prefix}url`)} />
        </>
      )}
      {leaf.type === "music" && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Opération du lecteur"
              value={leaf.musicOp}
              onChange={(event) => onChange({ ...leaf, musicOp: event.target.value as TerminalMusicOp })}
              data-testid={`${testPrefix}-music-op`}
            >
              {MUSIC_OPS.map((op) => (
                <option key={op.value} value={op.value}>
                  {op.label}
                </option>
              ))}
            </Select>
            {leaf.musicOp === "play" && (
              <Input
                aria-label="Morceau (titre, artiste ou numéro)"
                value={leaf.track}
                maxLength={120}
                onChange={(event) => onChange({ ...leaf, track: event.target.value })}
                placeholder="{args} ou un titre (vide = reprendre)"
                className="min-w-[220px] flex-1"
                data-testid={`${testPrefix}-track`}
              />
            )}
          </div>
          <p className="text-[11.5px] text-white/60">
            Le morceau joue en arrière-plan sans ouvrir Musique. Recherche sur le titre puis l'artiste (sans accents).
          </p>
          <FieldError message={errorFor(errors, `${prefix}track`)} />
        </>
      )}
      {leaf.type === "system" && (
        <Select
          aria-label="Action système"
          value={leaf.op}
          onChange={(event) => onChange({ ...leaf, op: event.target.value as TerminalSystemOp })}
          data-testid={`${testPrefix}-op`}
        >
          {SYSTEM_OPS.map((op) => (
            <option key={op.value} value={op.value}>
              {op.label}
            </option>
          ))}
        </Select>
      )}
      {leaf.type === "effect" && (
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Effet"
            value={leaf.effect}
            onChange={(event) => onChange({ ...leaf, effect: event.target.value as TerminalEffect })}
            data-testid={`${testPrefix}-effect`}
          >
            {TERMINAL_EFFECTS.map((effect) => (
              <option key={effect} value={effect}>
                {EFFECT_LABELS[effect]}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-1.5 text-[12.5px] text-white/75">
            Durée
            <Input
              type="number"
              min={500}
              max={15000}
              step={500}
              value={leaf.durationMs}
              onChange={(event) => onChange({ ...leaf, durationMs: Number(event.target.value) })}
              className="w-[90px]"
              aria-label="Durée de l'effet en millisecondes"
              data-testid={`${testPrefix}-duration`}
            />
            ms
          </label>
          <Button
            size="sm"
            icon={<Sparkles size={13} aria-hidden="true" />}
            onClick={() => playEffect(leaf.effect, leaf.durationMs)}
          >
            Voir l'effet
          </Button>
          <FieldError message={errorFor(errors, `${prefix}durationMs`)} />
        </div>
      )}
      {leaf.type === "rain" && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Style de pluie"
              value={leaf.rainStyle}
              onChange={(event) => onChange({ ...leaf, rainStyle: event.target.value as LeafDraft["rainStyle"] })}
              data-testid={`${testPrefix}-rain-style`}
            >
              <option value="confetti">Confettis</option>
              <option value="emoji">Emoji</option>
            </Select>
            {leaf.rainStyle === "emoji" && (
              <Input
                aria-label="Emoji (séparés par des espaces, 10 au plus)"
                value={leaf.emoji}
                onChange={(event) => onChange({ ...leaf, emoji: event.target.value })}
                className="min-w-[160px] flex-1"
                data-testid={`${testPrefix}-emoji`}
              />
            )}
            <MsField
              label="Durée de la pluie en millisecondes"
              value={leaf.rainMs}
              min={500}
              max={15000}
              onChange={(rainMs) => onChange({ ...leaf, rainMs })}
              testId={`${testPrefix}-rain-duration`}
            />
          </div>
          <FieldError message={errorFor(errors, `${prefix}emoji`) ?? errorFor(errors, `${prefix}durationMs`)} />
        </div>
      )}
      {(leaf.type === "notify" || leaf.type === "splash") && (
        <div className="grid gap-2">
          <Input
            aria-label={leaf.type === "notify" ? "Titre de la notification" : "Titre du message"}
            placeholder="Titre"
            value={leaf.title}
            maxLength={leaf.type === "notify" ? 60 : 80}
            onChange={(event) => onChange({ ...leaf, title: event.target.value })}
            data-testid={`${testPrefix}-title`}
          />
          <FieldError message={errorFor(errors, `${prefix}title`)} />
          <Textarea
            aria-label={leaf.type === "notify" ? "Texte de la notification" : "Texte du message"}
            placeholder="Texte"
            value={leaf.type === "notify" ? leaf.body : leaf.splashText}
            maxLength={leaf.type === "notify" ? 200 : 500}
            onChange={(event) =>
              onChange(
                leaf.type === "notify"
                  ? { ...leaf, body: event.target.value }
                  : { ...leaf, splashText: event.target.value },
              )
            }
            className="min-h-16"
            data-testid={`${testPrefix}-body`}
          />
          <FieldError message={errorFor(errors, `${prefix}body`) ?? errorFor(errors, `${prefix}text`)} />
          {leaf.type === "notify" ? (
            <>
              <FileUrlField
                kind="image"
                label="Icône (facultative)"
                value={leaf.iconUrl}
                onChange={(iconUrl) => onChange({ ...leaf, iconUrl })}
                testId={`${testPrefix}-icon`}
              />
              <MsField
                label="Durée d'affichage en millisecondes"
                value={leaf.notifyMs}
                min={2000}
                max={15000}
                onChange={(notifyMs) => onChange({ ...leaf, notifyMs })}
                testId={`${testPrefix}-notify-duration`}
              />
              <FieldError message={errorFor(errors, `${prefix}iconUrl`) ?? errorFor(errors, `${prefix}durationMs`)} />
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Thème du message"
                value={leaf.splashTheme}
                onChange={(event) => onChange({ ...leaf, splashTheme: event.target.value as LeafDraft["splashTheme"] })}
                data-testid={`${testPrefix}-splash-theme`}
              >
                <option value="accent">Couleur d'accent</option>
                <option value="dark">Sombre</option>
                <option value="light">Clair</option>
              </Select>
              <OptionalMsField
                label="Fermeture automatique après (ms, vide = au clic ou Échap)"
                value={leaf.splashMs}
                onChange={(splashMs) => onChange({ ...leaf, splashMs })}
                testId={`${testPrefix}-splash-duration`}
              />
              <FieldError message={errorFor(errors, `${prefix}durationMs`)} />
            </div>
          )}
        </div>
      )}
      {leaf.type === "wallpaper" && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Type de fond"
              value={leaf.wpMode}
              onChange={(event) => onChange({ ...leaf, wpMode: event.target.value as LeafDraft["wpMode"] })}
              data-testid={`${testPrefix}-wallpaper-mode`}
            >
              <option value="scene">Scène animée</option>
              <option value="image">Image</option>
              <option value="video">Vidéo</option>
            </Select>
            {leaf.wpMode === "scene" && (
              <Select
                aria-label="Scène"
                value={leaf.wpScene}
                onChange={(event) => onChange({ ...leaf, wpScene: event.target.value })}
                data-testid={`${testPrefix}-wallpaper-scene`}
              >
                {WALLPAPER_SCENES.map((scene) => (
                  <option key={scene.id} value={scene.id}>
                    {scene.label}
                  </option>
                ))}
              </Select>
            )}
            <OptionalMsField
              label="Durée en millisecondes (vide = jusqu'au rechargement)"
              value={leaf.wpMs}
              onChange={(wpMs) => onChange({ ...leaf, wpMs })}
              testId={`${testPrefix}-wallpaper-duration`}
            />
          </div>
          {leaf.wpMode !== "scene" && (
            <FileUrlField
              kind={leaf.wpMode}
              label={leaf.wpMode === "image" ? "Image du fond" : "Vidéo du fond (MP4 ou WebM)"}
              value={leaf.wpUrl}
              onChange={(wpUrl) => onChange({ ...leaf, wpUrl })}
              testId={`${testPrefix}-wallpaper-url`}
            />
          )}
          <p className="text-[11.5px] text-white/60">Temporaire : jamais enregistré, le fond normal revient ensuite.</p>
          <FieldError
            message={
              errorFor(errors, `${prefix}scene`) ??
              errorFor(errors, `${prefix}url`) ??
              errorFor(errors, `${prefix}durationMs`)
            }
          />
        </div>
      )}
      {leaf.type === "open-file" && (
        <div className="grid gap-2">
          <FileUrlField
            kind="pdf"
            label="Fichier (PDF ou image)"
            value={leaf.fileUrl}
            onChange={(fileUrl) => onChange({ ...leaf, fileUrl })}
            testId={`${testPrefix}-file-url`}
          />
          <FieldError message={errorFor(errors, `${prefix}url`)} />
        </div>
      )}
      {leaf.type === "sound" && (
        <div className="grid gap-2">
          <FileUrlField
            kind="audio"
            label="Fichier audio"
            value={leaf.soundUrl}
            onChange={(soundUrl) => onChange({ ...leaf, soundUrl })}
            testId={`${testPrefix}-sound-url`}
          />
          <label className="flex items-center gap-2 text-[12.5px] text-white/75">
            Volume
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={leaf.volume}
              onChange={(event) => onChange({ ...leaf, volume: Number(event.target.value) })}
              className="accent-mac-accent"
              data-testid={`${testPrefix}-volume`}
            />
            <span className="w-10 tabular-nums">{Math.round(leaf.volume * 100)} %</span>
          </label>
          <FieldError message={errorFor(errors, `${prefix}url`) ?? errorFor(errors, `${prefix}volume`)} />
        </div>
      )}
      {["rain", "notify", "wallpaper", "sound", "splash"].includes(leaf.type) && (
        <div>
          <Button
            size="sm"
            icon={<Play size={13} aria-hidden="true" />}
            onClick={() => runAction(leafToAction(leaf), { name: "essai" })}
            data-testid={`${testPrefix}-try`}
          >
            Essayer
          </Button>
        </div>
      )}
      {leaf.type === "hint" && (
        <HintSelect
          value={leaf.hintId}
          onChange={(hintId) => onChange({ ...leaf, hintId })}
          testId={`${testPrefix}-hint`}
          error={errorFor(errors, `${prefix}hintId`)}
        />
      )}
      {leaf.type === "open-app" && <FieldError message={errorFor(errors, `${prefix}appId`)} />}
    </div>
  );
}

/** Indice à révéler (action `hint`, v1.11) : liste des indices de l'Admin. */
function HintSelect({
  value,
  onChange,
  testId,
  error,
}: {
  value: number;
  onChange: (id: number) => void;
  testId: string;
  error?: string;
}) {
  const { data } = useFetch<ItemsResponse<Hint>>(HINTS_PATH, { query: { status: "all" } });
  const hints = [...(data?.items ?? [])].sort((a, b) => a.index - b.index);
  return (
    <>
      <Select
        aria-label="Indice à révéler"
        value={value || ""}
        onChange={(event) => onChange(Number(event.target.value))}
        data-testid={testId}
      >
        <option value="" disabled>
          Choisir un indice…
        </option>
        {hints.map((hint) => (
          <option key={hint.id} value={hint.id}>
            {hint.index}. {hint.value} — {hint.text.slice(0, 50)}
            {hint.published ? "" : " (inactif)"}
          </option>
        ))}
      </Select>
      <p className="text-[11.5px] text-white/60">
        Affiché dans le Terminal s'il est ouvert, sinon en notification ; l'indice est marqué trouvé.
      </p>
      <FieldError message={error} />
    </>
  );
}

/** Enregistreur de séquence de touches (déclencheur secret) : flèches, lettres et chiffres, 2 à 16 touches. */
export function TriggerRecorder({
  value,
  onChange,
  error,
  testId = "terminal-command-trigger",
  hint = "Séquence tapée sur le bureau (hors champs de saisie) : la commande s'exécute sans ouvrir le Terminal.",
  label = "Séquence de touches",
}: {
  value: string[];
  onChange: (keys: string[]) => void;
  error?: string;
  testId?: string;
  hint?: string;
  label?: string;
}) {
  const [recording, setRecording] = useState(false);
  const hintId = useId();
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!recording) return;
    if (event.key === "Escape" || event.key === "Enter" || event.key === "Tab") {
      if (event.key !== "Tab") event.preventDefault();
      setRecording(false);
      return;
    }
    event.preventDefault();
    if (event.key === "Backspace") {
      onChange(value.slice(0, -1));
      return;
    }
    const key = triggerKey(event);
    if (key && value.length < 16) onChange([...value, key]);
  };
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            if (!recording) onChange([]);
            setRecording((r) => !r);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setRecording(false)}
          aria-pressed={recording}
          data-testid={testId}
          aria-describedby={hintId}
          data-recording={recording ? "true" : undefined}
          className={cn(
            "flex min-h-[30px] min-w-[220px] flex-wrap items-center gap-1 rounded-[7px] px-2 py-1 text-left text-[12.5px] outline-none hairline focus-visible:ring-2 focus-visible:ring-mac-blue/70",
            recording ? "bg-[#ff453a]/15 text-white" : "bg-white/[0.06] text-white/75",
          )}
        >
          <Keyboard size={14} aria-hidden="true" className="mr-1 shrink-0" />
          {value.length === 0 ? (
            <span>
              {recording ? "Tapez la séquence… (Entrée pour finir)" : "Aucun déclencheur — cliquer pour enregistrer"}
            </span>
          ) : (
            value.map((key, i) => (
              <kbd key={i} className="rounded-[4px] bg-black/40 px-1.5 py-[1px] font-mono text-[11.5px] text-white">
                {keyLabel(key)}
              </kbd>
            ))
          )}
          <span className="sr-only">
            {recording ? "Enregistrement en cours : Entrée ou Échap pour terminer, Retour arrière pour effacer." : ""}
          </span>
        </button>
        {value.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => onChange([])}>
            Effacer
          </Button>
        )}
      </div>
      <p id={hintId} className="text-[11.5px] text-white/60">
        <span className="sr-only">{label}. </span>
        {hint}
      </p>
      <FieldError message={error} />
    </div>
  );
}

export function actionSummary(action: TerminalAction): string {
  switch (action.type) {
    case "print":
      return `${action.lines.length} ligne${action.lines.length > 1 ? "s" : ""}`;
    case "open-app":
      return `ouvre ${action.appId}`;
    case "open-url":
      return action.url.replace(/^https:\/\//, "") + (action.inSafari ? " (Safari)" : "");
    case "system":
      return SYSTEM_OPS.find((op) => op.value === action.op)?.label ?? action.op;
    case "effect":
      return EFFECT_LABELS[action.effect];
    case "music":
      return `musique : ${MUSIC_OPS.find((op) => op.value === action.op)?.label ?? action.op}${action.track ? ` « ${action.track} »` : ""}`;
    case "rain":
      return action.style === "emoji" ? `pluie ${action.emoji.join(" ")}` : "pluie de confettis";
    case "notify":
      return `notification « ${action.title} »`;
    case "wallpaper":
      return `fond ${action.mode === "scene" ? (action.scene ?? "") : "personnalisé"}`;
    case "sound":
      return "son";
    case "open-file":
      return `ouvre ${action.url.split("/").at(-1) ?? "un fichier"}`;
    case "splash":
      return `message « ${action.title} »`;
    case "hint":
      return `indice n°${action.hintId}`;
    case "sequence":
      return `${action.steps.length} étape${action.steps.length > 1 ? "s" : ""}`;
  }
}

function MsField({
  label,
  value,
  min,
  max,
  onChange,
  testId,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  testId: string;
}) {
  return (
    <label className="flex items-center gap-1.5 text-[12.5px] text-white/75">
      Durée
      <Input
        type="number"
        min={min}
        max={max}
        step={500}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-[96px]"
        aria-label={label}
        data-testid={testId}
      />
      ms
    </label>
  );
}

function OptionalMsField({
  label,
  value,
  onChange,
  testId,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  testId: string;
}) {
  return (
    <label className="flex items-center gap-1.5 text-[12.5px] text-white/75">
      Durée
      <Input
        type="number"
        min={1000}
        step={1000}
        value={value}
        placeholder="—"
        onChange={(event) => onChange(event.target.value)}
        className="w-[110px]"
        aria-label={label}
        data-testid={testId}
      />
      ms
    </label>
  );
}

/** URL d'un fichier (règle U) avec téléversement direct (image, vidéo ou audio). */
function FileUrlField({
  kind,
  label,
  value,
  onChange,
  testId,
}: {
  kind: "image" | "video" | "audio" | "pdf";
  label: string;
  value: string;
  onChange: (url: string) => void;
  testId: string;
}) {
  const id = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const { upload, progress, uploading, error } = useFileUpload(kind);
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const url = await upload(file);
    if (url) onChange(url);
  };
  return (
    <div className="grid gap-1" data-testid={testId}>
      <label htmlFor={id} className="text-[12px] font-medium text-white/70">
        {label}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="/uploads/… ou https://…"
          className="min-w-[200px] flex-1"
          data-testid={`${testId}-input`}
        />
        <input
          ref={fileRef}
          type="file"
          accept={acceptFor(kind)}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            void onFile(event.target.files?.[0]);
            event.target.value = "";
          }}
          data-testid={`${testId}-file`}
        />
        <Button
          size="sm"
          icon={<Upload size={13} aria-hidden="true" />}
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
        >
          {uploading ? `${Math.round((progress ?? 0) * 100)} %` : "Téléverser"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-[12px] text-[#ff8a84]">
          {error}
        </p>
      )}
    </div>
  );
}
