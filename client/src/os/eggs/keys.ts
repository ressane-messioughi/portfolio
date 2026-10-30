const ARROWS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

/** Touche normalisée pour les déclencheurs (API v1.7.2) : flèche, lettre a–z ou chiffre, sinon null. */
export function triggerKey(event: Pick<KeyboardEvent, "key">): string | null {
  if (ARROWS.includes(event.key)) return event.key;
  const key = event.key.toLowerCase();
  return /^[a-z0-9]$/.test(key) ? key : null;
}

/** Cible de saisie : la frappe n'y déclenche rien. */
export function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

export const endsWith = (buffer: (string | null)[], sequence: string[]) =>
  sequence.length <= buffer.length && sequence.every((key, i) => buffer[buffer.length - sequence.length + i] === key);

/** Konami (API §6 decies). */
export const KONAMI = [
  "ArrowUp",
  "ArrowUp",
  "ArrowDown",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeft",
  "ArrowRight",
  "b",
  "a",
];
