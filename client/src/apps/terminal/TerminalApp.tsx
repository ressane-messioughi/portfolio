import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { TERMINAL_COMMANDS_PATH } from "@/api/terminal";
import { postTerminalHistory } from "@/api/terminalHistory";
import type { ItemsResponse, TerminalCommand } from "@/api/types";
import { visibleApps } from "@/apps/registry";
import { cv } from "@/content/cv";
import { useFetch } from "@/hooks/useFetch";
import { hasTokens, resolveCommand, runCommand, suggest } from "@/lib/terminalRun";
import { downloadCv } from "@/lib/cvDownload";
import { useFxStore } from "@/os/actions/fxStore";
import { triggerEgg } from "@/os/eggs/runEgg";
import { resolveEggCommand, useEggsStore } from "@/os/eggs/store";
import { useIsAuthenticated } from "@/store/auth";
import { useSettingsStore } from "@/store/settings";
import { getVisitId } from "@/analytics/visit";
import { TerminalLine } from "./TerminalLine";
import { parseGps, type GpsPoint } from "@/lib/gps";
import { requestFlyTo } from "@/os/geoBus";
import { useWindowsStore } from "@/store/windows";

const PROMPT = "ressane@portfolio ~ %";

const BUILTINS: { name: string; description: string }[] = [
  { name: "help", description: "Liste des commandes" },
  { name: "clear", description: "Efface l'écran (Ctrl+L)" },
  { name: "whoami", description: "Qui suis-je ?" },
  { name: "ls", description: "Applications disponibles" },
  { name: "history", description: "Commandes déjà saisies" },
  { name: "man", description: "Manuel d'une commande (man <commande>)" },
  { name: "cv download", description: "Télécharge le CV (PDF)" },
  { name: "geo", description: "Vol vers des coordonnées GPS (geo 45.764 4.8357)" },
];

/** v1.11 — GPS : ouvre Terre et vole jusqu'au point (zoom 12). */
function flyTo(point: GpsPoint, openApp: (id: "earth") => void): string[] {
  openApp("earth");
  requestFlyTo({ lat: point.lat, lng: point.lng, zoom: 12 });
  return [`Vol vers ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}…`];
}

/** Page de manuel d'une commande de l'admin (alias, arguments, action). */
function manPage(command: TerminalCommand): string[] {
  const steps = command.action.type === "sequence" ? command.action.steps : [command.action];
  const usesArgs = steps.some(
    (s) =>
      (s.type === "print" && s.lines.some(hasTokens)) ||
      (s.type === "open-url" && hasTokens(s.url)) ||
      (s.type === "music" && !!s.track && hasTokens(s.track)),
  );
  const describe = steps.map((s) => {
    switch (s.type) {
      case "print":
        return "affiche du texte";
      case "open-app":
        return `ouvre l'app ${s.appId}`;
      case "open-url":
        return `ouvre ${s.url.replace(/^https:\/\//, "")}${s.inSafari ? " dans Safari" : ""}`;
      case "system":
        return `action système ${s.op}`;
      case "effect":
        return `effet ${s.effect}`;
      case "music":
        return `musique ${s.op}${s.track ? ` « ${s.track} »` : ""}`;
      case "rain":
        return s.style === "emoji" ? `pluie d'emoji ${s.emoji.join(" ")}` : "pluie de confettis";
      case "notify":
        return `notification « ${s.title} »`;
      case "wallpaper":
        return "fond d'écran temporaire";
      case "sound":
        return "joue un son";
      case "splash":
        return `message plein écran « ${s.title} »`;
    }
  });
  return [
    `{bold}NOM{/}`,
    `     ${command.name}${command.description ? ` — ${command.description}` : ""}`,
    "",
    `{bold}SYNOPSIS{/}`,
    `     ${command.name}${usesArgs ? " <argument…>" : ""}`,
    ...(command.aliases.length ? ["", "{bold}ALIAS{/}", `     ${command.aliases.join(", ")}`] : []),
    "",
    `{bold}ACTION{/}`,
    `     ${describe.join(", puis ")}`,
  ];
}

type Entry = { id: number; input?: string; lines: string[]; raw?: boolean };

const pad = (text: string, width: number) => text + " ".repeat(Math.max(1, width - text.length));

/** Découpe un paragraphe en lignes de 80 caractères au plus, aux espaces. */
function wrap(text: string, width = 80): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(" ")) {
    if (current && current.length + word.length + 1 > width) {
      lines.push(current);
      current = word;
    } else current = current ? `${current} ${word}` : word;
  }
  if (current) lines.push(current);
  return lines;
}

function lastLogin(): string {
  const date = new Date();
  const day = date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return `Last login: ${day.replace(",", "")} ${time} on ttys000`;
}

/** Terminal façon macOS : commandes intégrées + commandes déclaratives de l'admin (API §6 quater, aucune exécution). */
export default function TerminalApp() {
  const { data } = useFetch<ItemsResponse<TerminalCommand>>(TERMINAL_COMMANDS_PATH);
  const authenticated = useIsAuthenticated();
  const openWindow = useWindowsStore((st) => st.open);
  const [entries, setEntries] = useState<Entry[]>(() => [
    { id: 0, lines: [lastLogin(), "Tape {green}help{/} pour voir les commandes disponibles."] },
  ]);
  const [value, setValue] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const nextId = useRef(1);
  const cvUrl = useSettingsStore((st) => st.settings.cvUrl);
  const eggs = useEggsStore((st) => st.items);
  const loadEggs = useEggsStore((st) => st.load);
  const prints = useFxStore((st) => st.prints);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Toutes les commandes actives sont exécutables ; les cachées (easter eggs) n'apparaissent ni dans help, ni ls, ni Tab.
  const commands = useMemo(
    () => (data?.items ?? []).filter((c) => c.enabled).sort((a, b) => a.order - b.order || a.id - b.id),
    [data],
  );
  const listed = useMemo(() => commands.filter((c) => !c.hidden), [commands]);
  // v1.10 — easter eggs `terminal` non cachés : listés par help / Tab avec leur description.
  const listedEggs = useMemo(() => eggs.filter((e) => e.trigger.type === "terminal" && !e.trigger.hidden), [eggs]);
  const eggName = (e: (typeof eggs)[number]) => (e.trigger.type === "terminal" ? e.trigger.command : "");
  const names = useMemo(
    () =>
      [
        ...BUILTINS.map((b) => b.name),
        ...listed.flatMap((c) => [c.name, ...c.aliases]),
        ...listedEggs.map((e) => (e.trigger.type === "terminal" ? e.trigger.command : "")),
      ].sort(),
    [listed, listedEggs],
  );

  useEffect(() => {
    void loadEggs();
  }, [loadEggs]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [entries]);

  const push = (input: string | undefined, lines: string[], raw = false) => {
    const id = nextId.current++;
    setEntries((list) => [...list, { id, input, lines, raw }]);
  };

  // Résultat différé d'une action asynchrone (musique) : ajouté sous la sortie.
  const onLine = (line: string) => push(undefined, [line]);

  // Lignes `print` d'un easter egg déclenché hors du Terminal (le Terminal vient d'être ouvert).
  useEffect(() => {
    if (!prints.length) return;
    for (const item of useFxStore.getState().takePrints()) {
      const id = nextId.current++;
      setEntries((list) => [...list, { id, lines: item.lines }]);
    }
  }, [prints]);

  const execute = (input: string): string[] | "clear" => {
    const [name = ""] = input.trim().split(/\s+/);
    const lower = name.toLowerCase();
    // v1.10 — intégrée `cv download` (prime sur les commandes de l'admin ; `cv` seul reste une commande admin).
    if (input.trim().toLowerCase().split(/\s+/).slice(0, 2).join(" ") === "cv download") {
      downloadCv(cvUrl);
      return ["Téléchargement du CV…"];
    }
    // Résolution (API v1.7.3) : deux premiers mots d'abord (« man page » de l'admin), puis le premier mot,
    // où les intégrées priment sur les commandes de l'admin.
    const twoWords = resolveCommand(commands, input);
    if (
      twoWords &&
      twoWords.command.name.includes(" ") &&
      twoWords.args.length === input.trim().split(/\s+/).length - 2
    )
      return runCommand(twoWords.command, twoWords.args, { onLine });
    switch (lower) {
      case "help": {
        const width = Math.max(10, ...names.map((n) => n.length + 2));
        return [
          "{bold}Commandes intégrées{/}",
          ...BUILTINS.map((b) => `  {green}${pad(b.name, width)}{/}${b.description}`),
          ...(listed.length
            ? [
                "",
                "{bold}Commandes{/}",
                ...listed.map((c) => {
                  const aliases = c.aliases.length ? ` {gray}(${c.aliases.join(", ")}){/}` : "";
                  return `  {green}${pad(c.name, width)}{/}${c.description}${aliases}`;
                }),
              ]
            : []),
          ...listedEggs.map((e) => `  {green}${pad(eggName(e), width)}{/}${e.description}`),
          "",
          "{gray}man <commande> pour le détail d'une commande. Tab complète les noms.{/}",
        ];
      }
      case "man": {
        const target = input.trim().split(/\s+/).slice(1).join(" ").toLowerCase();
        if (!target) return ["Quelle page de manuel voulez-vous ?", "{gray}usage : man <commande>{/}"];
        const builtin = BUILTINS.find((b) => b.name === target);
        if (builtin) return [`{bold}${builtin.name}{/} — ${builtin.description}`, "{gray}Commande intégrée.{/}"];
        const found = resolveCommand(listed, target)?.command;
        return found ? manPage(found) : [`Aucune entrée de manuel pour ${target}`];
      }
      case "clear":
        return "clear";
      case "whoami":
        return [`{bold}${cv.name}{/}`, `${cv.title} · ${cv.location}`, "", ...wrap(cv.profile)];
      case "ls":
        return [
          visibleApps(authenticated)
            .map((app) => `{blue}${app.id}{/}`)
            .join("  "),
        ];
      case "history":
        return [...history, input].map((line, index) => `${String(index + 1).padStart(5)}  ${line}`);
      case "geo": {
        const rest = input.trim().slice(name.length).trim();
        if (!rest)
          return ["usage : geo <latitude> <longitude>", "{gray}ex. geo 45.764 4.8357 ou geo 45°45'50\"N 4°50'9\"E{/}"];
        const point = parseGps(rest);
        if (point === null || point === "invalid") return ["coordonnées invalides"];
        return flyTo(point, openWindow);
      }
    }
    // Noms d'un ou deux mots (API v1.7) : deux premiers mots, puis premier mot ; le reste = arguments (v1.7.2).
    const resolved = resolveCommand(commands, input);
    if (!resolved) {
      // v1.10 — easter egg `terminal` (après les intégrées et les commandes ; noms uniques entre les deux tables).
      const egg = resolveEggCommand(eggs, input);
      if (egg) {
        void triggerEgg(egg.egg, { args: egg.args, onPrint: (lines) => push(undefined, lines) });
        return [];
      }
      // v1.11 — coordonnées GPS saisies telles quelles (après intégrées, commandes et eggs).
      const point = parseGps(input);
      if (point === "invalid") return ["coordonnées invalides"];
      if (point) return flyTo(point, openWindow);
      const hint = suggest(lower, names);
      return [
        `zsh: command not found: ${name}`,
        ...(hint ? [`{gray}Vouliez-vous dire {/}{green}${hint}{/}{gray} ?{/}`] : []),
      ];
    }
    return runCommand(resolved.command, resolved.args, { onLine });
  };

  /** Nom de la commande réellement exécutée (historique F39) ; null = inconnue. */
  const resolveName = (input: string): string | null => {
    const words = input.trim().split(/\s+/);
    const twoWords = resolveCommand(commands, input);
    if (twoWords && twoWords.command.name.includes(" ") && twoWords.args.length === words.length - 2)
      return twoWords.command.name;
    const lower = words[0]?.toLowerCase() ?? "";
    if (BUILTINS.some((b) => b.name === lower)) return lower;
    return twoWords?.command.name ?? null;
  };

  const submit = () => {
    const input = value;
    setValue("");
    setCursor(null);
    if (!input.trim()) {
      push("", []);
      return;
    }
    const result = execute(input);
    setHistory((list) => [...list, input]);
    // Historique (F39) : seulement avec le consentement ; jamais bloquant, erreurs ignorées.
    const sessionId = getVisitId();
    if (sessionId) void postTerminalHistory(input, resolveName(input), sessionId);
    if (result === "clear") setEntries([]);
    else push(input, result);
  };

  const complete = () => {
    const parts = value.split(" ");
    if (parts.length > 1) return;
    const matches = names.filter((n) => n.startsWith(value.toLowerCase()));
    if (matches.length === 1) setValue(`${matches[0]} `);
    else if (matches.length > 1) {
      const common = matches.reduce((prefix, n) => {
        let i = 0;
        while (i < prefix.length && prefix[i] === n[i]) i += 1;
        return prefix.slice(0, i);
      });
      if (common.length > value.length) setValue(common);
      else push(value, [matches.join("  ")], true);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      submit();
    } else if (event.key === "Tab") {
      event.preventDefault();
      complete();
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      if (!history.length) return;
      event.preventDefault();
      const next =
        event.key === "ArrowUp"
          ? cursor === null
            ? history.length - 1
            : Math.max(0, cursor - 1)
          : cursor === null || cursor >= history.length - 1
            ? null
            : cursor + 1;
      setCursor(next);
      setValue(next === null ? "" : history[next]);
    } else if (event.ctrlKey && event.key.toLowerCase() === "l") {
      event.preventDefault();
      setEntries([]);
    } else if (event.ctrlKey && event.key.toLowerCase() === "c") {
      event.preventDefault();
      push(`${value}^C`, []);
      setValue("");
      setCursor(null);
    }
  };

  return (
    <div
      className="flex h-full flex-col bg-[#1e1e1e]/[0.96] font-mono text-[12.5px] leading-[1.35] text-[#e5e5ea] [font-family:ui-monospace,Menlo,Monaco,'Cascadia_Mono',Consolas,monospace]"
      data-testid="terminal-app"
      data-theme="dark"
      onMouseUp={() => {
        if (!window.getSelection()?.toString()) inputRef.current?.focus();
      }}
    >
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-2.5 pt-1.5 pb-3 select-text">
        {/* R-27 (API §6 octies) : avertissement permanent, non effacé par « clear ». */}
        <p className="whitespace-pre-wrap text-white/65" data-testid="terminal-recording-notice">
          Les commandes tapées sont enregistrées — n'y saisissez pas d'informations personnelles.
        </p>
        <div role="log" aria-live="polite" aria-label="Sortie du terminal" data-testid="terminal-output">
          {entries.map((entry) => (
            <div key={entry.id} data-testid="terminal-entry">
              {entry.input !== undefined && (
                <div className="whitespace-pre-wrap">
                  <span aria-hidden="true">{PROMPT} </span>
                  <span className="sr-only">Commande : </span>
                  {entry.input}
                </div>
              )}
              {entry.lines.map((line, index) => (
                <TerminalLine key={index} line={line} raw={entry.raw} />
              ))}
            </div>
          ))}
        </div>
        <label className="flex items-baseline whitespace-pre">
          <span aria-hidden="true">{PROMPT} </span>
          <input
            ref={inputRef}
            autoFocus
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setCursor(null);
            }}
            onKeyDown={onKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-label="Commande du terminal"
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-inherit caret-[#e5e5ea] outline-none [font:inherit]"
            data-testid="terminal-input"
          />
        </label>
      </div>
    </div>
  );
}
