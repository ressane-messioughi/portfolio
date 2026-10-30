import { useSettingsStore } from "@/store/settings";

export type AssistantQA = {
  id: number;
  question: string;
  variants: string[];
  answer: string;
  tags: string[];
  published: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
};
export type AssistantSettings = {
  name: string;
  command: string;
  welcome: string;
  defaultAnswer: string;
  typingSpeed: number;
};

export const ASSISTANT_QA_PATH = "/api/assistant/qa";

/** Défauts CONTENT §15. */
export const DEFAULT_ASSISTANT: AssistantSettings = {
  name: "Ressane Code",
  command: "rcode",
  welcome:
    "Bienvenue dans Ressane Code. Pose-moi une question sur Ressane, ses projets ou ce portfolio. Tape `help` pour des idées.",
  defaultAnswer:
    "Je n'ai pas encore de réponse à ça. Essaie une autre formulation, ou écris à Ressane via l'app Contact.",
  typingSpeed: 60,
};

const str = (v: unknown, fallback: string, allowEmpty = false) =>
  typeof v === "string" && (allowEmpty || v.length > 0) ? v : fallback;

/** `settings.assistant` (API v1.11) complété par les défauts. */
export function useAssistantSettings(): AssistantSettings {
  const raw = useSettingsStore((s) => (s.settings as unknown as Record<string, unknown>).assistant);
  if (typeof raw !== "object" || raw === null) return DEFAULT_ASSISTANT;
  const value = raw as Record<string, unknown>;
  return {
    name: str(value.name, DEFAULT_ASSISTANT.name),
    command: str(value.command, DEFAULT_ASSISTANT.command),
    welcome: str(value.welcome, DEFAULT_ASSISTANT.welcome, true),
    defaultAnswer: str(value.defaultAnswer, DEFAULT_ASSISTANT.defaultAnswer),
    typingSpeed:
      typeof value.typingSpeed === "number" && value.typingSpeed >= 0
        ? value.typingSpeed
        : DEFAULT_ASSISTANT.typingSpeed,
  };
}
