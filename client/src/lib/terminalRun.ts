import type { TerminalCommand } from "@/api/types";
import { runAction, type RunOptions } from "@/os/actions/runAction";
import { hasTokens } from "@/os/actions/tokens";

export { fillText, fillUrl, hasTokens } from "@/os/actions/tokens";
export type { RunOptions } from "@/os/actions/runAction";

function needsArgs(command: TerminalCommand): boolean {
  const steps = command.action.type === "sequence" ? command.action.steps : [command.action];
  return steps.some(
    (step) =>
      (step.type === "print" && step.lines.some(hasTokens)) ||
      (step.type === "open-url" && hasTokens(step.url)) ||
      (step.type === "music" && step.track !== undefined && hasTokens(step.track)),
  );
}

/** Exécute une commande de l'admin avec ses arguments et renvoie les lignes à afficher. */
export function runCommand(command: TerminalCommand, args: string[], options: RunOptions = {}): string[] {
  if (args.length === 0 && needsArgs(command)) return [`usage : ${command.name} <argument>`];
  const steps = command.action.type === "sequence" ? command.action.steps : [command.action];
  return steps.flatMap((step) => runAction(step, { ...options, name: command.name, args }));
}

/** Résolution v1.7 : deux premiers mots, puis premier mot. Renvoie la commande et les arguments restants. */
export function resolveCommand(
  commands: TerminalCommand[],
  input: string,
): { command: TerminalCommand; args: string[] } | null {
  const raw = input.trim().split(/\s+/).filter(Boolean);
  const words = raw.map((w) => w.toLowerCase());
  const match = (key: string) => commands.find((c) => c.name === key || c.aliases.includes(key));
  if (words.length > 1) {
    const two = match(`${words[0]} ${words[1]}`);
    if (two) return { command: two, args: raw.slice(2) };
  }
  const one = words[0] ? match(words[0]) : undefined;
  return one ? { command: one, args: raw.slice(1) } : null;
}

/** Distance d'édition (suggestion « vouliez-vous dire… »). */
export function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
}

export function suggest(word: string, names: string[]): string | null {
  let best: string | null = null;
  let bestScore = Infinity;
  for (const name of names) {
    const score = distance(word, name);
    if (score < bestScore) {
      best = name;
      bestScore = score;
    }
  }
  return best !== null && bestScore <= Math.max(1, Math.floor(word.length / 3)) ? best : null;
}
