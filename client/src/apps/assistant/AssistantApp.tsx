import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AssistantMarkdown } from "./AssistantMarkdown";
import { useFetch } from "@/hooks/useFetch";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useWindowsStore } from "@/store/windows";
import type { AppProps } from "../types";
import { ASSISTANT_QA_PATH, useAssistantSettings, type AssistantQA } from "./content";
import { ANSWER_THRESHOLD, SUGGEST_THRESHOLD, rank } from "./fuzzy";

type Entry =
  | { id: number; kind: "user"; text: string }
  | { id: number; kind: "answer"; text: string; source: string; suggestions: AssistantQA[]; close: boolean }
  | { id: number; kind: "help"; items: AssistantQA[] }
  | { id: number; kind: "system"; text: string };

type NewEntry = Entry extends infer E ? (E extends Entry ? Omit<E, "id"> : never) : never;

const TERM_BG = "#101216";
/** Couleur de marque propre à Ressane Code (vert d'eau), distincte de toute charte tierce. */
const BRAND = "#4fd1b5";
const HELP_WORDS = new Set(["help", "aide", "?", "/help"]);
const CLEAR_WORDS = new Set(["clear", "effacer", "/clear", "cls"]);
const EXIT_WORDS = new Set(["exit", "quit", "quitter", "/exit"]);

/** Texte brut approximatif d'un Markdown, pour l'annonce aux lecteurs d'écran. */
const plain = (markdown: string) =>
  markdown
    .replace(/[`*_#>[\]]|\(https?:[^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();

export default function AssistantApp({ windowId }: AppProps) {
  const settings = useAssistantSettings();
  const reducedMotion = usePrefersReducedMotion();
  const closeWindow = useWindowsStore((s) => s.close);
  const { data, loading } = useFetch<{ items: AssistantQA[] }>(ASSISTANT_QA_PATH, { auth: false });
  const items = useMemo(() => (data?.items ?? []).filter((qa) => qa.published !== false), [data]);

  const [entries, setEntries] = useState<Entry[]>([]);
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [typing, setTyping] = useState<{ id: number; shown: number } | null>(null);
  const [announce, setAnnounce] = useState("");
  const nextId = useRef(1);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const instant = reducedMotion || settings.typingSpeed === 0;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Effet de frappe : `typingSpeed` caractères/s ; un seul message à la fois ; coupé en reduced-motion.
  const typingEntry = typing ? entries.find((entry) => entry.id === typing.id) : undefined;
  const typingLength = typingEntry?.kind === "answer" ? plain(typingEntry.text).length : 0;
  const activeTyping = typing && !instant && typing.shown < typingLength ? typing : null;
  useEffect(() => {
    if (!activeTyping) return;
    const typing = activeTyping;
    const step = Math.max(1, Math.round(settings.typingSpeed / 30));
    const timer = window.setTimeout(() => setTyping({ id: typing.id, shown: typing.shown + step }), 1000 / 30);
    return () => window.clearTimeout(timer);
  }, [activeTyping, settings.typingSpeed]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries, typing]);

  const push = (...next: NewEntry[]) => {
    const created = next.map((entry) => ({ ...entry, id: nextId.current++ }) as Entry);
    setEntries((current) => [...current, ...created]);
    return created;
  };

  const ask = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    setHistory((current) => [...current.filter((h) => h !== text), text].slice(-50));
    setHistoryIndex(null);
    setInput("");
    const word = text.toLowerCase();
    if (CLEAR_WORDS.has(word)) {
      setEntries([]);
      setTyping(null);
      return;
    }
    if (EXIT_WORDS.has(word)) {
      closeWindow(windowId);
      return;
    }
    if (HELP_WORDS.has(word)) {
      push({ kind: "user", text }, { kind: "help", items });
      setAnnounce(`${items.length} questions disponibles.`);
      return;
    }
    const matches = rank(text, items);
    const best = matches[0];
    let answer: NewEntry;
    if (best && best.score >= ANSWER_THRESHOLD) {
      answer = {
        kind: "answer",
        text: best.item.answer,
        source: `base Q&R · « ${best.item.question} » · ${Math.round(best.score * 100)} %`,
        suggestions: [],
        close: true,
      };
    } else {
      const close = matches
        .filter((m) => m.score >= SUGGEST_THRESHOLD)
        .slice(0, 3)
        .map((m) => m.item);
      answer = {
        kind: "answer",
        text: settings.defaultAnswer,
        source: loading ? "base Q&R en cours de chargement" : "aucune correspondance sûre",
        // Proches sinon, à défaut, les premières questions de la base : toujours des pistes à cliquer.
        suggestions: close.length > 0 ? close : items.slice(0, 3),
        close: close.length > 0,
      };
    }
    const [, created] = push({ kind: "user", text }, answer);
    if (answer.kind === "answer") setAnnounce(plain(answer.text));
    if (!instant) setTyping({ id: created.id, shown: 0 });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      ask(input);
    } else if (event.key === "Escape" && activeTyping) {
      event.preventDefault();
      setTyping(null);
    } else if (event.key === "ArrowUp" && history.length > 0) {
      event.preventDefault();
      const index = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(index);
      setInput(history[index]);
    } else if (event.key === "ArrowDown" && historyIndex !== null) {
      event.preventDefault();
      const index = historyIndex + 1;
      if (index >= history.length) {
        setHistoryIndex(null);
        setInput("");
      } else {
        setHistoryIndex(index);
        setInput(history[index]);
      }
    } else if (event.key === "l" && event.ctrlKey) {
      event.preventDefault();
      setEntries([]);
    }
  };

  const suggestionButton = (qa: AssistantQA) => (
    <button
      type="button"
      onClick={() => ask(qa.question)}
      className="cursor-pointer rounded-[4px] text-left text-[#9ecbff] underline decoration-white/20 underline-offset-2 outline-none hover:text-white hover:decoration-white/60 focus-visible:ring-2 focus-visible:ring-[#4fd1b5]"
      data-testid="assistant-suggestion"
    >
      {qa.question}
    </button>
  );

  return (
    <div
      className="flex h-full flex-col font-mono text-[13px] leading-relaxed text-[#d6dae0]"
      style={{ background: TERM_BG }}
      data-testid="assistant-app"
      data-theme="dark"
    >
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-2"
        onMouseUp={() => {
          if (!window.getSelection()?.toString()) inputRef.current?.focus();
        }}
      >
        <div className="mb-3 rounded-[8px] border px-4 py-3" style={{ borderColor: `${BRAND}80` }}>
          <p className="flex items-center gap-2 font-semibold text-white">
            <span aria-hidden="true" style={{ color: BRAND }}>
              ❯❯
            </span>
            {settings.name}
          </p>
          <p className="mt-1 text-[12px] text-[#9aa3ad]">
            Assistant du portfolio · réponses issues d'une base de questions, hors ligne
          </p>
          <p className="text-[12px] text-[#9aa3ad]">cwd : ~/ressane.fr</p>
        </div>
        {settings.welcome && <AssistantMarkdown className="mb-3 text-[#c4c9d0]">{settings.welcome}</AssistantMarkdown>}

        <div role="log" aria-label="Conversation" aria-live="off" className="flex flex-col gap-3">
          {entries.map((entry) => {
            if (entry.kind === "user") {
              return (
                <p
                  key={entry.id}
                  className="rounded-[4px] bg-white/[0.05] px-2 py-1 text-[#e8ebef]"
                  data-testid="assistant-question"
                >
                  <span className="text-[#9aa3ad]" aria-hidden="true">
                    &gt;{" "}
                  </span>
                  {entry.text}
                </p>
              );
            }
            if (entry.kind === "system")
              return (
                <p key={entry.id} className="text-[#9aa3ad]">
                  {entry.text}
                </p>
              );
            if (entry.kind === "help") {
              return (
                <div key={entry.id} className="pl-1" data-testid="assistant-help">
                  <p>
                    <span style={{ color: BRAND }} aria-hidden="true">
                      ●{" "}
                    </span>
                    Questions que je connais :
                  </p>
                  {entry.items.length === 0 ? (
                    <p className="pl-4 text-[#9aa3ad]">La base est vide pour le moment.</p>
                  ) : (
                    <ul className="mt-1 flex flex-col gap-0.5 pl-4">
                      {entry.items.map((qa) => (
                        <li key={qa.id}>
                          <span className="text-[#6b7480]" aria-hidden="true">
                            ·{" "}
                          </span>
                          {suggestionButton(qa)}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-1.5 pl-4 text-[12px] text-[#9aa3ad]">
                    Commandes : <code>help</code>, <code>clear</code>, <code>exit</code> · ↑ ↓ historique · Échap passe
                    l'animation
                  </p>
                </div>
              );
            }
            const isTyping = activeTyping?.id === entry.id;
            return (
              <div
                key={entry.id}
                className="pl-1"
                data-testid="assistant-answer"
                data-typing={isTyping ? "true" : "false"}
              >
                <p className="text-[12px] text-[#9aa3ad]">
                  <span style={{ color: BRAND }} aria-hidden="true">
                    ●{" "}
                  </span>
                  Recherche <span aria-hidden="true">⎿</span> {entry.source}
                </p>
                <div className="mt-1 pl-4">
                  <AssistantMarkdown className="text-[#e3e6ea]" reveal={isTyping ? activeTyping.shown : undefined}>
                    {entry.text}
                  </AssistantMarkdown>
                  {isTyping && (
                    <span
                      className="inline-block h-[1.1em] w-[0.55em] translate-y-[2px] animate-pulse bg-[#d6dae0]"
                      aria-hidden="true"
                    />
                  )}
                  {!isTyping && entry.suggestions.length > 0 && (
                    <div className="mt-1.5 text-[12.5px]">
                      <p className="text-[#9aa3ad]">{entry.close ? "Vouliez-vous dire :" : "Essayez plutôt :"}</p>
                      <ul className="flex flex-col gap-0.5 pl-2">
                        {entry.suggestions.map((qa) => (
                          <li key={qa.id}>{suggestionButton(qa)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p className="sr-only" role="status" aria-live="polite">
          {announce}
        </p>
      </div>

      <div className="shrink-0 px-4 pt-1 pb-3">
        <div
          className="flex items-center gap-2 rounded-[8px] border border-white/20 px-3 py-2 focus-within:border-[#4fd1b5]"
          onClick={() => inputRef.current?.focus()}
        >
          <span aria-hidden="true" className="text-[#9aa3ad]">
            &gt;
          </span>
          <label htmlFor={`${windowId}-assistant-input`} className="sr-only">
            Votre question pour {settings.name}
          </label>
          <input
            id={`${windowId}-assistant-input`}
            ref={inputRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={onKeyDown}
            maxLength={200}
            autoComplete="off"
            spellCheck={false}
            placeholder="Pose une question… (help pour l'aide)"
            className="min-w-0 flex-1 bg-transparent text-[#e8ebef] caret-[#4fd1b5] placeholder:text-[#7c858f] outline-none"
            data-testid="assistant-input"
          />
        </div>
        <p className="mt-1 flex justify-between px-1 text-[11px] text-[#7c858f]">
          <span>? help · clear · exit</span>
          <span>{loading ? "chargement de la base…" : `${items.length} réponses en base`}</span>
        </p>
      </div>
    </div>
  );
}
