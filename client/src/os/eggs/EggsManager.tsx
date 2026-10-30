import { useEffect, useRef } from "react";
import { TERMINAL_COMMANDS_PATH } from "@/api/terminal";
import type { ItemsResponse, PublicEasterEgg, TerminalCommand } from "@/api/types";
import { useFetch } from "@/hooks/useFetch";
import { runCommand } from "@/lib/terminalRun";
import { toast } from "@/store/toasts";
import { endsWith, isEditable, triggerKey } from "./keys";
import { triggerEgg } from "./runEgg";
import { useEggsStore } from "./store";
import { GEO_MOVEEND_EVENT, type GeoMoveEndDetail } from "../geoBus";
import { HINTS_COMPLETE_EVENT } from "../hints/events";

/** Distance orthodromique (km, formule de haversine). */
function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const KEY_BUFFER = 16;
const WORD_BUFFER = 32;
const VISITS_KEY = "egg_visits";
let visitCounted: number | null = null;

/** Compteur local de visites (API v1.10 finale : sans condition), incrémenté une seule fois par chargement de page. */
function countVisit(): number | null {
  if (visitCounted !== null) return visitCounted;
  try {
    const previous = Number.parseInt(window.localStorage.getItem(VISITS_KEY) ?? "0", 10);
    visitCounted = (Number.isFinite(previous) && previous > 0 ? previous : 0) + 1;
    window.localStorage.setItem(VISITS_KEY, String(visitCounted));
  } catch {
    return null;
  }
  return visitCounted;
}

/** Hors du bureau (Admin) : aucun déclencheur. */
const inAdmin = (target: EventTarget | null) =>
  target instanceof Element && target.closest('[data-testid="window-admin"]') !== null;

/** Identifiant d'élément cliqué (API §6 decies) : `app:`, `widget:`, `shortcut:`, `menubar:`, `dock:`. */
function eggTargetOf(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const explicit = target.closest<HTMLElement>("[data-egg-target]");
  if (explicit?.dataset.eggTarget) return explicit.dataset.eggTarget;
  const tagged = target.closest<HTMLElement>("[data-testid]");
  const testId = tagged?.dataset.testid ?? "";
  if (testId.startsWith("desktop-item-")) return testId.slice("desktop-item-".length);
  if (testId.startsWith("dock-item-")) return `dock:${testId.slice("dock-item-".length)}`;
  if (testId === "dock-link-github") return "dock:github";
  if (testId === "dock-link-linkedin") return "dock:linkedin";
  if (testId === "dock-trash") return "dock:trash";
  if (testId === "widget-calendar") return "widget:calendar";
  if (testId === "desktop-photo-widget") return "widget:photo";
  if (testId === "widget-visitors") return "widget:visitors";
  if (testId === "desktop-cv-button") return "widget:cv-download";
  return null;
}

/** Fenêtre `date` : heure locale dans [time, time + windowMin[, ou toute la journée si time est null. */
function dateMatches(trigger: Extract<PublicEasterEgg["trigger"], { type: "date" }>, now: Date): boolean {
  if (trigger.month !== null && now.getMonth() + 1 !== trigger.month) return false;
  if (trigger.day !== null && now.getDate() !== trigger.day) return false;
  if (trigger.time === null) return true;
  const [h, m] = trigger.time.split(":").map(Number);
  const start = h * 60 + m;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const end = start + trigger.windowMin;
  return (minutes >= start && minutes < end) || (end > 1440 && minutes < end - 1440);
}

/**
 * Gestionnaire global des easter eggs (F51), chargé en différé sur le bureau : séquences de touches (et déclencheurs
 * des commandes Terminal), mots tapés, clics répétés, dates, visites. Les eggs `terminal` sont résolus par le Terminal.
 */
export default function EggsManager() {
  const eggs = useEggsStore((s) => s.items);
  const status = useEggsStore((s) => s.status);
  const load = useEggsStore((s) => s.load);
  const { data } = useFetch<ItemsResponse<TerminalCommand>>(TERMINAL_COMMANDS_PATH);
  const eggsRef = useRef<PublicEasterEgg[]>([]);
  const commandsRef = useRef<TerminalCommand[]>([]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    eggsRef.current = eggs;
  }, [eggs]);
  useEffect(() => {
    commandsRef.current = (data?.items ?? []).filter((c) => c.enabled && c.trigger && c.trigger.length >= 2);
  }, [data]);

  // Clavier : tampon commun aux séquences `keys`, aux mots `word` et aux déclencheurs des commandes Terminal.
  useEffect(() => {
    const keys: (string | null)[] = [];
    let word = "";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditable(event.target) || inAdmin(event.target)) return;
      const key = triggerKey(event);
      keys.push(key);
      if (keys.length > KEY_BUFFER) keys.shift();
      word = key && key.length === 1 ? (word + key).slice(-WORD_BUFFER) : "";

      const egg = eggsRef.current.find(
        (e) =>
          (e.trigger.type === "keys" && endsWith(keys, e.trigger.keys)) ||
          (e.trigger.type === "word" && word.endsWith(e.trigger.word.toLowerCase())),
      );
      if (egg) {
        keys.length = 0;
        word = "";
        void triggerEgg(egg);
        return;
      }
      const command = commandsRef.current.find((c) => c.trigger && endsWith(keys, c.trigger));
      if (!command) return;
      keys.length = 0;
      const lines = runCommand(command, []).filter((line) => !line.startsWith("{gray}"));
      if (lines.length) {
        const plain = lines.map((line) => line.replace(/\{[a-z]+\}|\{\/\}/g, ""));
        toast.info(`Commande secrète : ${command.name}`, plain.slice(0, 4).join(" "));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Clics répétés sur un élément (le clic garde son effet normal).
  useEffect(() => {
    const clicks = new Map<number, number[]>();
    const onClick = (event: MouseEvent) => {
      if (inAdmin(event.target)) return;
      const target = eggTargetOf(event.target);
      if (!target) return;
      const now = Date.now();
      for (const egg of eggsRef.current) {
        const trigger = egg.trigger;
        if (trigger.type !== "clicks" || trigger.targetId !== target) continue;
        const recent = [...(clicks.get(egg.id) ?? []), now].filter((t) => now - t < trigger.windowMs);
        if (recent.length >= trigger.count) {
          clicks.delete(egg.id);
          void triggerEgg(egg);
        } else clicks.set(egg.id, recent);
      }
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);

  // v1.11 — eggs `geo` : fin de mouvement d'une carte (Plans, Terre) dans le cercle et au zoom minimal.
  useEffect(() => {
    const onMoveEnd = (event: Event) => {
      const detail = (event as CustomEvent<GeoMoveEndDetail>).detail;
      if (!detail || !Number.isFinite(detail.lat) || !Number.isFinite(detail.lng)) return;
      for (const egg of eggsRef.current) {
        const t = egg.trigger;
        if (t.type !== "geo" || (t.app !== "any" && t.app !== detail.app) || detail.zoom < t.minZoom) continue;
        if (distanceKm(detail.lat, detail.lng, t.lat, t.lng) <= t.radiusKm) void triggerEgg(egg);
      }
    };
    // v1.11 — egg `fibonacci` : tous les indices publiés trouvés.
    const onComplete = () => {
      for (const egg of eggsRef.current) if (egg.trigger.type === "fibonacci") void triggerEgg(egg);
    };
    window.addEventListener(GEO_MOVEEND_EVENT, onMoveEnd);
    window.addEventListener(HINTS_COMPLETE_EVENT, onComplete);
    return () => {
      window.removeEventListener(GEO_MOVEEND_EVENT, onMoveEnd);
      window.removeEventListener(HINTS_COMPLETE_EVENT, onComplete);
    };
  }, []);

  // Dates (au chargement puis chaque minute, une fois par chargement) et visites (une fois).
  useEffect(() => {
    if (status !== "ready") return;
    const fired = new Set<number>();
    const checkDates = () => {
      const now = new Date();
      for (const egg of eggsRef.current) {
        if (egg.trigger.type !== "date" || fired.has(egg.id) || !dateMatches(egg.trigger, now)) continue;
        fired.add(egg.id);
        void triggerEgg(egg);
      }
    };
    checkDates();
    const visits = countVisit();
    if (visits !== null) {
      for (const egg of eggsRef.current) {
        if (egg.trigger.type !== "visits") continue;
        const { count, mode } = egg.trigger;
        if (mode === "equals" ? visits === count : visits % count === 0) void triggerEgg(egg);
      }
    }
    const timer = window.setInterval(checkDates, 60_000);
    return () => window.clearInterval(timer);
  }, [status]);

  return null;
}
