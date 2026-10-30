import type { Db } from "../db/connection.js";
import { HttpError } from "../utils/HttpError.js";

// API v1.10 §6 decies — unicité croisée entre commandes Terminal et easter eggs (dans les deux sens).

export const commandTakenError = (word: string, path?: string): HttpError =>
  new HttpError(
    409,
    "COMMAND_TAKEN",
    `« ${word} » est déjà utilisé par une autre commande (nom ou alias).`,
    path ? [{ path, message: "Nom déjà utilisé." }] : undefined,
  );

export const triggerTakenError = (path = "trigger"): HttpError =>
  new HttpError(409, "TRIGGER_TAKEN", "Ce déclencheur est déjà utilisé par un autre easter egg ou une commande Terminal.", [
    { path, message: "Déclencheur déjà utilisé." },
  ]);

export function createCrossTriggers(db: Db) {
  const eggKeyTaken = db.prepare("SELECT 1 FROM easter_eggs WHERE trigger_key = ? AND (? IS NULL OR id <> ?) LIMIT 1");
  const commandWords = db.prepare(
    `SELECT name AS word FROM terminal_commands
      UNION SELECT a.value FROM terminal_commands, json_each(terminal_commands.aliases) AS a`,
  );
  const commandTriggers = db.prepare(
    `SELECT (SELECT group_concat(k.value, ' ') FROM json_each(t.trigger_keys) AS k) AS seq
       FROM terminal_commands AS t WHERE t.trigger_keys IS NOT NULL`,
  );

  return {
    /** Nom pris par le déclencheur `terminal` d'un egg (sauf `exceptEggId`). */
    eggCommandTaken: (word: string, exceptEggId: number | null = null): boolean =>
      eggKeyTaken.get(`cmd:${word}`, exceptEggId, exceptEggId) !== undefined,
    /** Séquence (touches, ou mot lettre par lettre) prise par un egg `keys`/`word` (sauf `exceptEggId`). */
    eggSequenceTaken: (seq: string, exceptEggId: number | null = null): boolean =>
      eggKeyTaken.get(`seq:${seq}`, exceptEggId, exceptEggId) !== undefined,
    /** Nom ou alias d'une commande Terminal. */
    commandWordTaken: (word: string): boolean => (commandWords.all() as { word: string }[]).some((r) => r.word === word),
    /** `trigger` d'une commande Terminal. */
    commandSequenceTaken: (seq: string): boolean => (commandTriggers.all() as { seq: string | null }[]).some((r) => r.seq === seq),
  };
}

export type CrossTriggers = ReturnType<typeof createCrossTriggers>;
