import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import playerCss from "rrweb-player/dist/style.css?inline";
import { getReplayPage } from "@/api/sessions";
import type { JourneyEvent } from "@/api/types";
import { Button, ErrorState, SegmentedControl, Spinner, Switch } from "@/components/ui";
import { toApiError, type ApiError } from "@/lib/api";

/** Chemin exact du bundle du lecteur (vite.config.ts, plugin replay-player). */
const PLAYER_PATH = "/replay/player-2.1.7.js";

/** Document du lecteur : CSP `<meta>` stricte (R-23), aucune ressource externe, référent jamais envoyé. */
function playerDocument(): string {
  const origin = window.location.origin;
  const csp = [
    "default-src 'none'",
    `script-src ${origin}${PLAYER_PATH}`,
    "img-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline' data: blob:",
    "font-src 'self' data:",
    "media-src 'none'",
    "connect-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join("; ");
  return [
    '<!doctype html><html lang="fr"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    '<meta name="referrer" content="no-referrer">',
    `<style>${playerCss.replace(/<\/style/gi, "")}html,body{margin:0;height:100%;overflow:hidden;background:#1c1c1e}.rr-player{box-shadow:none!important;border-radius:0!important;background:#1c1c1e!important}</style>`,
    `</head><body><div id="player"></div><script src="${origin}${PLAYER_PATH}"></script></body></html>`,
  ].join("");
}

const MARK_LABEL: Record<Exclude<JourneyEvent["type"], "page">, string> = {
  command: "Commande",
  app: "App",
  safari: "Site",
};
const MARK_COLOR: Record<Exclude<JourneyEvent["type"], "page">, string> = {
  command: "#30d158",
  app: "var(--accent)",
  safari: "#64d2ff",
};

/** Clé de comparaison R-47 : hôte (sans www.) + chemin. */
function declaredKey(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, "") + parsed.pathname.replace(/\/$/, "");
  } catch {
    return "";
  }
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function markText(event: JourneyEvent): string {
  if (event.type === "command") return `Commande : ${event.input}`;
  if (event.type === "app") return `App ${event.action === "open" ? "ouverte" : "fermée"} : ${event.appId}`;
  if (event.type === "safari") return `Site : ${event.host}`;
  return `Page : ${event.path}`;
}

type Message =
  | { type: "ready" }
  | { type: "loaded"; total: number; start: number }
  | { type: "time"; current: number }
  | { type: "state"; state: string };

/**
 * Lecteur de replay (API §6 duodecies révisé, option A) : rrweb-player dans une `<iframe srcdoc>`
 * `sandbox="allow-scripts allow-same-origin"`, aucun autre drapeau (l'iframe de rejeu de rrweb, sans scripts, doit
 * rester lisible) ; la CSP `<meta>` stricte est la barrière principale. Événements transmis par postMessage, pages chargées une à une (`fromSeq`,
 * `nextSeq`). Les réponses ne sont acceptées que si `event.source` est l'iframe du lecteur (R-22).
 */
export function ReplayPlayer({ sessionId, journey }: { sessionId: string; journey: JourneyEvent[] }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<"1" | "2" | "4">("1");
  const [skip, setSkip] = useState(true);
  const srcDoc = useMemo(() => playerDocument(), []);

  const send = (message: Record<string, unknown>) => frame.current?.contentWindow?.postMessage(message, "*");

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const data = event.data as Message;
      if (!data || typeof data !== "object") return;
      if (data.type === "ready") setReady(true);
      else if (data.type === "loaded" && typeof data.total === "number") {
        setTotal(data.total);
        // Origine de la timeline = premier événement rrweb (repères du parcours placés par rapport à lui).
        if (typeof data.start === "number") setStartedAt(data.start);
      } else if (data.type === "time" && typeof data.current === "number") setCurrent(data.current);
      else if (data.type === "state") setPlaying(data.state === "playing");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // R-47 : hôte + chemin des sites du parcours, pour signaler une URL `frame` absente du parcours.
  const declared = useMemo(
    () => journey.flatMap((e) => (e.type === "safari" ? [declaredKey(e.url)] : [])).filter(Boolean),
    [journey],
  );

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        let page = await getReplayPage(sessionId, 0, controller.signal);
        frame.current?.contentWindow?.postMessage(
          { type: "init", events: page.events, options: { skipInactive: true, declared } },
          "*",
        );
        while (page.nextSeq !== null && !controller.signal.aborted) {
          page = await getReplayPage(sessionId, page.nextSeq, controller.signal);
          frame.current?.contentWindow?.postMessage({ type: "append", events: page.events }, "*");
        }
      } catch (err) {
        const apiError = toApiError(err);
        if (apiError.code !== "ABORTED") setError(apiError);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [ready, sessionId, declared]);

  const marks = journey.filter((e): e is Exclude<JourneyEvent, { type: "page" }> => e.type !== "page");
  const offsetOf = (event: JourneyEvent) => (startedAt === null ? 0 : Date.parse(event.at) - startedAt);
  const goto = (ms: number) => {
    setCurrent(ms);
    send({ type: "goto", ms, play: playing });
  };

  if (error) return <ErrorState error={error} />;

  return (
    <div className="space-y-2" data-testid="replay-player">
      <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[10px] bg-[#1c1c1e] hairline">
        <iframe
          ref={frame}
          srcDoc={srcDoc}
          sandbox="allow-scripts allow-same-origin"
          allow="microphone 'none'; camera 'none'; geolocation 'none'"
          referrerPolicy="no-referrer"
          title="Lecteur de replay de session"
          className="absolute inset-0 h-full w-full border-0"
          data-testid="replay-frame"
        />
        {loading && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <Spinner label="Chargement du replay" />
          </div>
        )}
      </div>
      <div
        className="flex flex-wrap items-center gap-3"
        onKeyDown={(event) => {
          if (event.target instanceof HTMLInputElement && event.target.type === "range") return;
          if (event.key === "ArrowLeft") goto(Math.max(0, current - 5000));
          if (event.key === "ArrowRight") goto(Math.min(total, current + 5000));
        }}
      >
        <Button
          size="sm"
          variant="primary"
          disabled={loading && total === 0}
          onClick={() => send({ type: playing ? "pause" : "play" })}
          aria-label={playing ? "Pause" : "Lecture"}
          data-testid="replay-toggle"
        >
          {playing ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
          {playing ? "Pause" : "Lecture"}
        </Button>
        <span className="text-[12px] text-white/70 tabular-nums" aria-live="off">
          {clock(current)} / {clock(total)}
        </span>
        <SegmentedControl
          label="Vitesse de lecture"
          value={speed}
          onChange={(value) => {
            setSpeed(value);
            send({ type: "speed", speed: Number(value) });
          }}
          options={[
            { value: "1", label: "×1", testId: "replay-speed-1" },
            { value: "2", label: "×2", testId: "replay-speed-2" },
            { value: "4", label: "×4", testId: "replay-speed-4" },
          ]}
        />
        <label className="flex items-center gap-2 text-[12px] text-white/75">
          <Switch
            label="Sauter les inactivités"
            checked={skip}
            onChange={(value) => {
              setSkip(value);
              send({ type: "skip", value });
            }}
            data-testid="replay-skip"
          />
          Sauter les inactivités
        </label>
      </div>
      <div className="relative pt-3">
        <div className="absolute inset-x-0 top-0 h-3" aria-hidden="true">
          {total > 0 &&
            marks.map((event, i) => {
              const offset = offsetOf(event);
              if (offset < 0 || offset > total) return null;
              return (
                <span
                  key={i}
                  className="absolute top-0 h-3 w-[3px] -translate-x-1/2 rounded-full"
                  style={{ left: `${(offset / total) * 100}%`, background: MARK_COLOR[event.type] }}
                  title={markText(event)}
                />
              );
            })}
        </div>
        <input
          type="range"
          min={0}
          max={Math.max(1, total)}
          step={100}
          value={Math.min(current, total)}
          onChange={(event) => goto(Number(event.target.value))}
          aria-label="Position dans le replay"
          aria-valuetext={`${clock(current)} sur ${clock(total)}`}
          className="w-full accent-[var(--accent)]"
          data-testid="replay-timeline"
        />
      </div>
      {marks.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Événements du parcours" data-testid="replay-marks">
          {marks.map((event, i) => {
            const offset = offsetOf(event);
            const inRange = total > 0 && offset >= 0 && offset <= total;
            return (
              <li key={i}>
                <button
                  type="button"
                  disabled={!inRange}
                  onClick={() => goto(offset)}
                  className="inline-flex max-w-[260px] items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 py-1 text-[11.5px] text-white/80 hover:bg-white/[0.12] disabled:opacity-45"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: MARK_COLOR[event.type] }}
                    aria-hidden="true"
                  />
                  <span className="text-white/55 tabular-nums">{inRange ? clock(offset) : "—"}</span>
                  <span className="truncate">
                    {MARK_LABEL[event.type]} · {markText(event).split(" : ").slice(1).join(" : ")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
