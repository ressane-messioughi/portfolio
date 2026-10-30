import { useEffect, useRef, useState, type RefObject } from "react";
import { AnimatePresence, m } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { bootMotion, useSplitReveal, type SplitReveal } from "@/animations";
import { Avatar } from "@/apps/shared/Avatar";
import { cn } from "@/components/ui";
import { profile } from "@/content/profile";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { assetUrl } from "@/lib/api";
import { useSettingsImageVariants, useSettingsStore } from "@/store/settings";
import { HintSpot } from "../hints/HintSpot";
import { BOOT_PALETTE } from "./palette";
import { useBootStore, type BootRun } from "./store";

const MONO = "ui-monospace,'SFMono-Regular',Menlo,Consolas,'Liberation Mono','Courier New',monospace";

type Phase = "lines" | "session";

function BootLines({ run, reduced }: { run: BootRun; reduced: boolean }) {
  const [count, setCount] = useState(reduced ? run.lines.length : 0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const speed = Math.max(0.25, run.boot.speed);

  useEffect(() => {
    if (count >= run.lines.length) return;
    const timer = window.setTimeout(() => setCount((c) => c + 1), Math.max(0, run.lines[count].delayMs) / speed);
    return () => window.clearTimeout(timer);
  }, [count, run.lines, speed]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [count]);

  return (
    <div
      ref={scrollRef}
      aria-hidden="true"
      className="h-full overflow-hidden px-[3vw] pt-[3vh] pb-16 text-[clamp(12px,1.25vw,17px)] leading-[1.45]"
      style={{ fontFamily: MONO }}
      data-testid="boot-lines"
      data-count={count}
    >
      {run.lines.slice(0, count).map((line, i) => (
        <div key={i} className="min-h-[1.45em] whitespace-pre-wrap" style={{ color: BOOT_PALETTE[line.color] }}>
          {line.text}
        </div>
      ))}
      <m.span
        className="inline-block h-[0.2em] w-[0.6em] translate-y-[-0.1em] bg-[#c4c4c4] align-baseline"
        {...(reduced ? {} : bootMotion.cursor)}
      />
    </div>
  );
}

/** Contenu de l'écran de session (dupliqué dans chaque moitié pour l'ouverture scindée). */
function SessionContent({ run, copy }: { run: BootRun; copy?: boolean }) {
  const wallpaperImageUrl = useSettingsStore((s) => s.settings.wallpaperImageUrl);
  // Fond flouté : la plus petite variante suffit.
  const small = useSettingsImageVariants(wallpaperImageUrl)?.w480;
  return (
    <>
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_30%,#3a3f5c_0%,#16182a_60%,#0b0c14_100%)]" />
      {wallpaperImageUrl && (
        <img
          src={assetUrl(small ?? wallpaperImageUrl)}
          decoding="async"
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full scale-110 object-cover blur-[40px] brightness-[0.62] select-none"
        />
      )}
      {/* La jonction (50 %) passe entre la photo, au-dessus, et les textes, en dessous. */}
      {run.boot.showAvatar && (
        <div className="absolute inset-x-0 bottom-1/2 mb-6 flex justify-center">
          <span className="rounded-full shadow-[0_10px_40px_rgb(0_0_0/0.45)]">
            <Avatar size={128} className="ring-2 ring-white/25" />
          </span>
        </div>
      )}
      <div
        className={cn(
          "absolute inset-x-0 flex flex-col items-center gap-2 text-white",
          run.boot.showAvatar ? "top-1/2 mt-6" : "top-1/2 -translate-y-1/2",
        )}
      >
        <p className="text-[19px] font-semibold tracking-[-0.01em] text-white/95">{profile.name}</p>
        <p
          className="text-[clamp(28px,4vw,44px)] font-semibold tracking-[-0.02em] [text-shadow:0_2px_18px_rgb(0_0_0/0.35)]"
          data-testid={copy ? undefined : "boot-welcome"}
        >
          {run.boot.welcomeText}
        </p>
      </div>
      {!copy && <HintSpot location="boot" className="absolute right-6 bottom-6 z-10" />}
    </>
  );
}

function SessionScreen({ run, reduced, onDone }: { run: BootRun; reduced: boolean; onDone: () => void }) {
  const split = useSplitReveal({ enabled: !reduced, onOpened: onDone });
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  const [hint, setHint] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (reduced) {
      const timer = window.setTimeout(onDone, bootMotion.reducedWelcomeMs);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setHint(true), bootMotion.hintDelayMs);
    return () => window.clearTimeout(timer);
  }, [reduced, onDone]);

  useEffect(() => {
    if (hint) openRef.current?.focus();
  }, [hint]);

  useEffect(() => {
    if (reduced) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
        event.preventDefault();
        event.stopImmediatePropagation();
        split.open();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [reduced, split]);

  if (reduced) {
    return (
      <div className="absolute inset-0" data-testid="boot-session">
        <SessionContent run={run} />
      </div>
    );
  }

  if (touch) {
    return (
      <div className="absolute inset-0" data-testid="boot-session">
        <m.div className="absolute inset-0 overflow-hidden" style={{ y: split.fullY }} data-testid="boot-split-top">
          <SessionContent run={run} />
          <SessionHint hint={hint} split={split} openRef={openRef} />
        </m.div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0" data-testid="boot-session">
      <m.div
        className="absolute inset-0 overflow-hidden [clip-path:inset(0_0_50%_0)]"
        style={{ y: split.topY }}
        data-testid="boot-split-top"
      >
        <SessionContent run={run} />
      </m.div>
      <m.div
        aria-hidden="true"
        className="absolute inset-0 overflow-hidden [clip-path:inset(50%_0_0_0)]"
        style={{ y: split.bottomY }}
        data-testid="boot-split-bottom"
      >
        <SessionContent run={run} copy />
      </m.div>
      <m.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.85)_20%,#fff_50%,rgb(255_255_255/0.85)_80%,transparent)] shadow-[0_0_12px_2px_rgb(160_190_255/0.55)]"
        style={{ opacity: split.seamOpacity }}
      />
      <SessionHint hint={hint} split={split} openRef={openRef} />
    </div>
  );
}

/** Indication « Faites défiler pour ouvrir » et bouton d'ouverture (communs aux deux variantes). */
function SessionHint({
  hint,
  split,
  openRef,
}: {
  hint: boolean;
  split: SplitReveal;
  openRef: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <AnimatePresence>
        {hint && (
          <m.div
            key="hint"
            className="absolute inset-x-0 bottom-[7vh] flex flex-col items-center gap-3"
            {...bootMotion.hint}
          >
            <m.div className="flex flex-col items-center gap-3" style={{ opacity: split.hintOpacity }}>
              <p
                className="flex items-center gap-1.5 text-[13px] font-medium text-white/80"
                data-testid="boot-scroll-hint"
              >
                <ChevronDown size={15} aria-hidden="true" />
                Faites défiler pour ouvrir
              </p>
              <button
                ref={openRef}
                type="button"
                onClick={split.open}
                className="min-h-11 rounded-full bg-white/18 px-5 py-1.5 text-[13px] font-medium text-white shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.3)] backdrop-blur-md outline-none hover:bg-white/28 focus-visible:ring-2 focus-visible:ring-white/80"
                data-testid="boot-open"
              >
                Ouvrir la session
              </button>
            </m.div>
          </m.div>
        )}
    </AnimatePresence>
  );
}

function BootOverlay({ run }: { run: BootRun }) {
  const reduced = usePrefersReducedMotion();
  const finish = useBootStore((s) => s.finish);
  const [phase, setPhase] = useState<Phase>(run.lines.length ? "lines" : "session");
  const skipRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    skipRef.current?.focus();
  }, []);

  // Fin des lignes : courte pause puis écran de session.
  useEffect(() => {
    if (phase !== "lines") return;
    const speed = Math.max(0.25, run.boot.speed);
    const total = reduced ? 0 : run.lines.reduce((sum, line) => sum + Math.max(0, line.delayMs), 0) / speed;
    const timer = window.setTimeout(() => setPhase("session"), total + (reduced ? 250 : bootMotion.afterLinesMs));
    return () => window.clearTimeout(timer);
  }, [phase, reduced, run]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      finish();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [finish]);

  return (
    <m.div
      role="dialog"
      aria-modal="true"
      aria-label="Démarrage"
      className="fixed inset-0 z-[10000] cursor-default bg-black select-none"
      style={phase === "session" && !reduced ? { background: "transparent" } : undefined}
      data-testid="boot-screen"
      data-phase={phase}
      data-reduced={reduced ? "true" : "false"}
      exit={{ opacity: 0, transition: bootMotion.fade }}
      onClick={() => {
        if (phase === "lines") finish();
      }}
    >
      <p role="status" className="sr-only">
        {phase === "lines" ? "Démarrage" : `${run.boot.welcomeText}. Appuyez sur Entrée pour ouvrir la session.`}
      </p>
      {phase === "lines" && <BootLines run={run} reduced={reduced} />}
      {phase === "session" && <SessionScreen run={run} reduced={reduced} onDone={finish} />}
      <button
        ref={skipRef}
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          finish();
        }}
        className="absolute top-[max(16px,env(safe-area-inset-top))] right-[max(16px,env(safe-area-inset-right))] z-10 min-h-11 min-w-11 rounded-[8px] bg-white/10 px-4 py-1 text-[12.5px] font-medium text-white/80 outline-none hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/80"
        style={{ fontFamily: phase === "lines" ? MONO : undefined }}
        data-testid="boot-skip"
      >
        Passer
      </button>
    </m.div>
  );
}

/** Calque du démarrage (chargé à la demande par BootGate, seulement s'il faut le jouer). */
export default function BootLayer() {
  const run = useBootStore((s) => s.run);
  return <AnimatePresence>{run && <BootOverlay key={run.id} run={run} />}</AnimatePresence>;
}
