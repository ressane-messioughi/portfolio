import type { Db } from "../db/connection.js";
import {
  MAX_COMMANDS_MESSAGE,
  MAX_TERMINAL_COMMANDS,
  terminalAction,
  type CreateTerminalCommandInput,
  type TerminalAction,
  type UpdateTerminalCommandInput,
} from "../schemas/terminal.js";
import { HttpError, notFoundError, validationError } from "../utils/HttpError.js";
import { commandTakenError, createCrossTriggers, triggerTakenError } from "./crossTriggers.js";

/** API v1.6 §6 quater. */
export type TerminalCommand = {
  id: number;
  name: string;
  aliases: string[];
  description: string;
  action: TerminalAction;
  enabled: boolean;
  hidden: boolean;
  trigger: string[] | null;
  order: number;
  createdAt: string;
  updatedAt: string;
};

type CommandRow = {
  id: number;
  name: string;
  aliases: string;
  description: string;
  action: string;
  enabled: number;
  hidden: number;
  trigger_keys: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

function parseAliases(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((a): a is string => typeof a === "string") : [];
  } catch {
    return [];
  }
}

/** Action stockée relue via le schéma de l'API : clés hors contrat retirées, défauts appliqués (`inSafari` absent = false). */
function readAction(value: string): TerminalAction {
  const raw: unknown = JSON.parse(value);
  const parsed = terminalAction.safeParse(raw);
  return parsed.success ? parsed.data : (raw as TerminalAction);
}

function parseTrigger(value: string | null): string[] | null {
  if (value === null) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) && parsed.every((k) => typeof k === "string") ? (parsed as string[]) : null;
  } catch {
    return null;
  }
}

const toCommand = (row: CommandRow): TerminalCommand => ({
  id: row.id,
  name: row.name,
  aliases: parseAliases(row.aliases),
  description: row.description,
  action: readAction(row.action),
  enabled: row.enabled === 1,
  hidden: row.hidden === 1,
  trigger: parseTrigger(row.trigger_keys),
  order: row.sort_order,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export function createTerminalService(db: Db) {
  const cross = createCrossTriggers(db);
  const selectAll = db.prepare("SELECT * FROM terminal_commands ORDER BY sort_order ASC, id ASC");
  const selectEnabled = db.prepare("SELECT * FROM terminal_commands WHERE enabled = 1 ORDER BY sort_order ASC, id ASC");
  const selectById = db.prepare("SELECT * FROM terminal_commands WHERE id = ?");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM terminal_commands");
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM terminal_commands");
  const insert = db.prepare(
    `INSERT INTO terminal_commands (name, aliases, description, action, enabled, hidden, trigger_keys, sort_order, created_at, updated_at)
     VALUES (@name, @aliases, @description, @action, @enabled, @hidden, @trigger, @order, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE terminal_commands
       SET name = @name, aliases = @aliases, description = @description, action = @action,
           enabled = @enabled, hidden = @hidden, trigger_keys = @trigger, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM terminal_commands WHERE id = ?");
  const setOrder = db.prepare("UPDATE terminal_commands SET sort_order = ? WHERE id = ?");

  const all = (): TerminalCommand[] => (selectAll.all() as CommandRow[]).map(toCommand);

  const find = (id: number): TerminalCommand => {
    const row = selectById.get(id) as CommandRow | undefined;
    if (!row) throw notFoundError("Commande introuvable.");
    return toCommand(row);
  };

  /** v1.7.2 : une séquence de touches ne peut servir qu'à une seule commande. */
  function assertTriggerFree(trigger: string[] | null, exceptId: number | null): void {
    if (!trigger) return;
    const key = trigger.join(" ");
    if (all().some((cmd) => cmd.id !== exceptId && cmd.trigger?.join(" ") === key)) {
      throw new HttpError(409, "COMMAND_TAKEN", "Cette séquence de touches est déjà utilisée par une autre commande.", [
        { path: "trigger", message: "Séquence de touches déjà utilisée." },
      ]);
    }
    // v1.10 : séquence prise par un easter egg `keys` ou `word`.
    if (cross.eggSequenceTaken(key)) throw triggerTakenError();
  }

  /** Nom et alias doivent être libres parmi les noms ET alias des autres commandes. */
  function assertWordsFree(words: string[], exceptId: number | null): void {
    const taken = new Set<string>();
    for (const cmd of all()) {
      if (cmd.id === exceptId) continue;
      taken.add(cmd.name);
      for (const a of cmd.aliases) taken.add(a);
    }
    // v1.10 : un nom pris par le déclencheur `terminal` d'un easter egg est aussi refusé.
    const clash = words.find((w) => taken.has(w) || cross.eggCommandTaken(w));
    if (clash) throw commandTakenError(clash);
  }

  const serialize = (
    cmd: Pick<TerminalCommand, "name" | "aliases" | "description" | "action" | "enabled" | "hidden" | "trigger">,
  ) => ({
    name: cmd.name,
    aliases: JSON.stringify(cmd.aliases),
    description: cmd.description,
    action: JSON.stringify(cmd.action),
    enabled: cmd.enabled ? 1 : 0,
    hidden: cmd.hidden ? 1 : 0,
    trigger: cmd.trigger ? JSON.stringify(cmd.trigger) : null,
  });

  return {
    list({ includeDisabled }: { includeDisabled: boolean }): TerminalCommand[] {
      return includeDisabled ? all() : (selectEnabled.all() as CommandRow[]).map(toCommand);
    },

    create(input: CreateTerminalCommandInput): TerminalCommand {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_TERMINAL_COMMANDS) {
          throw validationError([{ path: "", message: MAX_COMMANDS_MESSAGE }]);
        }
        assertWordsFree([input.name, ...input.aliases], null);
        assertTriggerFree(input.trigger, null);
        const { n: order } = nextOrder.get() as { n: number };
        const info = insert.run({ ...serialize(input), order, now: new Date().toISOString() });
        return find(Number(info.lastInsertRowid));
      })();
    },

    update(id: number, input: UpdateTerminalCommandInput): TerminalCommand {
      return db.transaction(() => {
        const current = find(id);
        const name = input.name ?? current.name;
        // L'alias égal au nom (nouveau ou actuel) est retiré, comme à la création.
        const aliases = (input.aliases ?? current.aliases).filter((a) => a !== name);
        const next = {
          name,
          aliases,
          description: input.description ?? current.description,
          action: input.action ?? current.action, // remplacée entièrement, jamais fusionnée
          enabled: input.enabled ?? current.enabled,
          hidden: input.hidden ?? current.hidden,
          trigger: input.trigger !== undefined ? input.trigger : current.trigger,
        };
        assertWordsFree([next.name, ...next.aliases], id);
        assertTriggerFree(next.trigger, id);
        update.run({ ...serialize(next), id, now: new Date().toISOString() });
        return find(id);
      })();
    },

    reorder(ids: number[]): TerminalCommand[] {
      return db.transaction(() => {
        const existing = all().map((c) => c.id);
        const wanted = new Set(ids);
        const existingSet = new Set(existing);
        const missing = existing.filter((id) => !wanted.has(id));
        const unknown = ids.filter((id) => !existingSet.has(id));
        if (missing.length || unknown.length) {
          const parts = [
            missing.length ? `identifiants manquants : ${missing.join(", ")}` : "",
            unknown.length ? `identifiants inconnus : ${unknown.join(", ")}` : "",
          ].filter(Boolean);
          throw validationError([
            { path: "ids", message: `La liste doit contenir exactement toutes les commandes (${parts.join(" ; ")}).` },
          ]);
        }
        ids.forEach((id, index) => setOrder.run(index, id));
        return all();
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Commande introuvable.");
    },
  };
}

export type TerminalService = ReturnType<typeof createTerminalService>;
