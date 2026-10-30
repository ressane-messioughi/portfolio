import { useEffect, useRef, useState, type FormEvent } from "react";
import { Mic, Pause, Play, RotateCcw, Square } from "lucide-react";
import { sendVoiceMessage } from "@/api/v112";
import { cn } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { useSettingsStore } from "@/store/settings";

const TEXT = {
  title: "Mémo vocal",
  intro: "Laissez un message vocal à Ressane (2 minutes maximum).",
  consent: "J'accepte que ce message vocal soit enregistré et écouté par Ressane",
  success: "Merci ! Votre message vocal a bien été envoyé.",
  denied: "Accès au micro refusé. Autorisez-le dans les réglages du navigateur pour enregistrer un message.",
  unsupported: "Votre navigateur ne permet pas l'enregistrement audio.",
};

type Phase = "idle" | "recording" | "recorded" | "sending" | "sent";
type Recording = { blob: Blob; url: string; duration: number };

/** Format d'enregistrement : Opus en WebM, sinon MP4 (Safari), sinon celui du navigateur (Ogg sous Firefox). */
function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) return "audio/webm;codecs=opus";
  if (MediaRecorder.isTypeSupported("audio/mp4")) return "audio/mp4";
  return "";
}

const supported = () =>
  typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

const clock = (seconds: number) => {
  const s = Math.max(0, seconds);
  const cents = Math.floor((s % 1) * 100);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")},${String(cents).padStart(2, "0")}`;
};

/** Forme d'onde défilante façon Dictaphone : une barre par échantillon de niveau (RMS). */
function Waveform({ levels, progress }: { levels: number[]; progress: number | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    const width = el.clientWidth;
    const height = el.clientHeight;
    el.width = width * ratio;
    el.height = height * ratio;
    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, width, height);
    const bar = 3;
    const gap = 2;
    const count = Math.floor(width / (bar + gap));
    const visible = progress === null ? levels.slice(-count) : resample(levels, count);
    const offset = progress === null ? width - visible.length * (bar + gap) : 0;
    visible.forEach((level, i) => {
      const h = Math.max(2, Math.min(1, level * 3.2) * (height - 8));
      const played = progress !== null && i / visible.length <= progress;
      ctx.fillStyle = progress === null ? "#ff453a" : played ? "#ffffff" : "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.roundRect(offset + i * (bar + gap), (height - h) / 2, bar, h, 1.5);
      ctx.fill();
    });
  }, [levels, progress]);
  return <canvas ref={canvas} className="h-[88px] w-full" aria-hidden="true" data-testid="voice-waveform" />;
}

function resample(levels: number[], count: number): number[] {
  if (levels.length <= count) return levels;
  return Array.from({ length: count }, (_, i) => {
    const start = Math.floor((i * levels.length) / count);
    const end = Math.max(start + 1, Math.floor(((i + 1) * levels.length) / count));
    return Math.max(...levels.slice(start, end));
  });
}

/**
 * Mémo vocal (v1.12, F74) : enregistrement explicite (clic), forme d'onde, minuteur, arrêt automatique à
 * `voice.maxDurationSec`, réécoute avant envoi, consentement non pré-coché, pot de miel. Bloqué dans le replay.
 */
export default function VoiceApp() {
  const settings = useSettingsStore((s) => s.settings.voice);
  const maxDuration = Math.min(120, Math.max(10, settings.maxDurationSec));
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(supported() ? null : TEXT.unsupported);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [consent, setConsent] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const session = useRef<{
    recorder: MediaRecorder;
    stream: MediaStream;
    context: AudioContext;
    frame: number;
    timeout: number;
    start: number;
  } | null>(null);

  const release = () => {
    const s = session.current;
    if (!s) return;
    cancelAnimationFrame(s.frame);
    window.clearTimeout(s.timeout);
    // Piste micro coupée dès la fin : l'indicateur d'enregistrement du navigateur s'éteint.
    s.stream.getTracks().forEach((track) => track.stop());
    void s.context.close();
    session.current = null;
  };

  useEffect(
    () => () => {
      if (session.current?.recorder.state === "recording") session.current.recorder.stop();
      release();
    },
    [],
  );
  useEffect(() => () => (recording ? URL.revokeObjectURL(recording.url) : undefined), [recording]);

  const start = async () => {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      setError(name === "NotAllowedError" || name === "SecurityError" ? TEXT.denied : TEXT.unsupported);
      return;
    }
    const mimeType = pickMimeType();
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType, audioBitsPerSecond: 64000 } : undefined);
    const chunks: Blob[] = [];
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const begin = performance.now();
    let lastSample = 0;

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      const duration = Math.min(maxDuration, (performance.now() - begin) / 1000);
      release();
      const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" });
      setRecording({ blob, url: URL.createObjectURL(blob), duration });
      setElapsed(duration);
      setPlayhead(0);
      setPhase("recorded");
    };

    const tick = (now: number) => {
      const s = session.current;
      if (!s) return;
      setElapsed((now - begin) / 1000);
      if (now - lastSample > 60) {
        lastSample = now;
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) sum += v * v;
        const rms = Math.sqrt(sum / samples.length);
        setLevels((prev) => [...prev.slice(-1199), rms]);
      }
      s.frame = requestAnimationFrame(tick);
    };
    session.current = {
      recorder,
      stream,
      context,
      start: begin,
      frame: requestAnimationFrame(tick),
      timeout: window.setTimeout(() => recorder.state === "recording" && recorder.stop(), maxDuration * 1000),
    };
    setLevels([]);
    setRecording(null);
    setPhase("recording");
    recorder.start(250);
  };

  const stop = () => {
    const s = session.current;
    if (s?.recorder.state === "recording") s.recorder.stop();
  };

  const reset = () => {
    audio.current?.pause();
    setRecording(null);
    setLevels([]);
    setElapsed(0);
    setPlaying(false);
    setPhase("idle");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!recording || !consent) return;
    const form = new FormData(event.currentTarget);
    setPhase("sending");
    setError(null);
    try {
      await sendVoiceMessage({
        audio: recording.blob,
        durationSec: recording.duration,
        name: String(form.get("name") ?? "").trim(),
        email: String(form.get("email") ?? "").trim(),
        website: String(form.get("website") ?? ""),
      });
      audio.current?.pause();
      setPhase("sent");
    } catch (err) {
      setError(toApiError(err).message);
      setPhase("recorded");
    }
  };

  const togglePlay = async () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        // Lecture refusée (format non lu) : on reste en pause.
      }
    } else el.pause();
  };

  if (!settings.enabled) {
    return (
      <div
        className="grid h-full place-items-center bg-mac-window p-8 text-center text-[13px] text-white/65"
        data-rr-block=""
      >
        Les messages vocaux sont désactivés pour le moment.
      </div>
    );
  }

  const remaining = maxDuration - elapsed;
  const shownTime =
    phase === "recorded" || phase === "sending"
      ? (recording?.duration ?? 0) * (playing || playhead > 0 ? playhead : 1)
      : elapsed;

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-mac-window" data-rr-block="" data-testid="voice-app">
      <div className="px-6 pt-5 pb-3">
        <h1 className="text-[20px] font-bold tracking-tight text-white">{TEXT.title}</h1>
        <p className="mt-1 text-[13px] leading-snug text-white/70">{TEXT.intro}</p>
      </div>

      {phase === "sent" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-full bg-[#30d158] text-white">
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              aria-hidden="true"
            >
              <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <p className="text-[14px] text-white/90" role="status" data-testid="voice-success">
            {TEXT.success}
          </p>
          <button
            type="button"
            onClick={reset}
            className="text-[13px] text-mac-blue hover:underline"
            data-testid="voice-again"
          >
            Enregistrer un autre message
          </button>
        </div>
      ) : (
        <>
          <div className="mx-5 rounded-[12px] bg-black/25 px-4 pt-3 pb-4 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.06)]">
            <Waveform levels={levels} progress={phase === "recording" ? null : levels.length ? playhead : null} />
            <p
              className="mt-1 text-center font-mono text-[28px] font-light text-white tabular-nums"
              data-testid="voice-timer"
              aria-live="off"
            >
              {clock(shownTime)}
            </p>
            {phase === "recording" && (
              <p className="text-center text-[11.5px] text-white/55" aria-live="polite">
                {remaining <= 10
                  ? `Arrêt automatique dans ${Math.ceil(remaining)} s`
                  : `${maxDuration % 60 === 0 ? `${maxDuration / 60} min` : `${maxDuration} s`} maximum`}
              </p>
            )}
            <div className="mt-3 flex items-center justify-center gap-6">
              {(phase === "recorded" || phase === "sending") && (
                <button
                  type="button"
                  onClick={reset}
                  disabled={phase === "sending"}
                  aria-label="Recommencer"
                  title="Recommencer"
                  data-testid="voice-reset"
                  className="grid h-10 w-10 place-items-center rounded-full bg-white/[0.1] text-white/85 outline-none hover:bg-white/[0.16] focus-visible:ring-2 focus-visible:ring-mac-blue/70 disabled:opacity-40"
                >
                  <RotateCcw size={17} />
                </button>
              )}
              {phase === "idle" || phase === "recording" ? (
                <button
                  type="button"
                  onClick={phase === "idle" ? () => void start() : stop}
                  disabled={!supported()}
                  aria-label={phase === "idle" ? "Enregistrer" : "Arrêter l'enregistrement"}
                  aria-pressed={phase === "recording"}
                  data-testid="voice-record"
                  className="grid h-[62px] w-[62px] place-items-center rounded-full border-[3px] border-white/85 outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70 focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:opacity-40"
                >
                  <span
                    className={cn(
                      "grid place-items-center bg-[#ff453a] transition-all duration-200 motion-reduce:transition-none",
                      phase === "recording" ? "h-[24px] w-[24px] rounded-[5px]" : "h-[48px] w-[48px] rounded-full",
                    )}
                  >
                    {phase === "idle" ? (
                      <Mic size={20} className="text-white" aria-hidden="true" />
                    ) : (
                      <Square size={0} />
                    )}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void togglePlay()}
                  aria-label={playing ? "Pause" : "Réécouter"}
                  data-testid="voice-play"
                  className="grid h-[54px] w-[54px] place-items-center rounded-full bg-white text-black outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70"
                >
                  {playing ? (
                    <Pause size={22} fill="currentColor" />
                  ) : (
                    <Play size={22} fill="currentColor" className="ml-0.5" />
                  )}
                </button>
              )}
              {(phase === "recorded" || phase === "sending") && <span className="h-10 w-10" />}
            </div>
            {recording && (
              <audio
                ref={audio}
                src={recording.url}
                preload="auto"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => {
                  setPlaying(false);
                  setPlayhead(0);
                }}
                onTimeUpdate={(event) =>
                  setPlayhead(
                    recording.duration ? Math.min(1, event.currentTarget.currentTime / recording.duration) : 0,
                  )
                }
                data-testid="voice-audio"
              />
            )}
          </div>

          {error && (
            <p
              className="mx-5 mt-3 rounded-[8px] bg-[#ff453a]/15 px-3 py-2 text-[12.5px] text-[#ff9f9a]"
              role="alert"
              data-testid="voice-error"
            >
              {error}
            </p>
          )}

          {(phase === "recorded" || phase === "sending") && (
            <form
              onSubmit={(event) => void submit(event)}
              className="mx-5 mt-4 mb-5 flex flex-col gap-2.5"
              data-testid="voice-form"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1 text-[12px] text-white/70">
                  Nom (facultatif)
                  <input
                    name="name"
                    maxLength={80}
                    autoComplete="name"
                    className="h-[28px] rounded-[6px] bg-white/[0.08] px-2 text-[13px] text-white outline-none focus:shadow-[0_0_0_3px_rgb(10_132_255/0.55)]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[12px] text-white/70">
                  E-mail (facultatif)
                  <input
                    name="email"
                    type="email"
                    maxLength={254}
                    autoComplete="email"
                    className="h-[28px] rounded-[6px] bg-white/[0.08] px-2 text-[13px] text-white outline-none focus:shadow-[0_0_0_3px_rgb(10_132_255/0.55)]"
                  />
                </label>
              </div>
              {/* Pot de miel : invisible et hors tabulation (robots spammeurs). */}
              <input
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="absolute -left-[9999px] h-px w-px opacity-0"
              />
              <label className="flex items-start gap-2 text-[12.5px] leading-snug text-white/85">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                  required
                  data-testid="voice-consent"
                  className="mt-[2px] h-[14px] w-[14px] shrink-0 accent-[var(--color-mac-accent)]"
                />
                {TEXT.consent}
              </label>
              <button
                type="submit"
                disabled={!consent || phase === "sending"}
                data-testid="voice-send"
                className="mt-1 h-[30px] self-end rounded-[7px] bg-mac-accent px-4 text-[13px] font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70 disabled:opacity-45"
              >
                {phase === "sending" ? "Envoi…" : "Envoyer"}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
