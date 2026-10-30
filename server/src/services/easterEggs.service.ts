import type { Db } from "../db/connection.js";
import {
  MAX_EASTER_EGGS,
  MAX_EGGS_MESSAGE,
  OPEN_URL_FORBIDDEN,
  forbiddenOpenUrlSteps,
  keySequence,
  storedSteps,
  storedTrigger,
  triggerKey,
  wordSequence,
  type CreateEggInput,
  type EggStep,
  type EggTrigger,
  type UpdateEggInput,
} from "../schemas/easterEggs.js";
import { notFoundError, validationError } from "../utils/HttpError.js";
import { commandTakenError, createCrossTriggers, triggerTakenError } from "./crossTriggers.js";

/** API v1.10 §6 decies. */
export type EasterEgg = {
  id: number;
  name: string;
  description: string;
  enabled: boolean;
  frequency: "once" | "always";
  trigger: EggTrigger;
  steps: EggStep[];
  hitCount: number;
  lastHitAt: string | null;
  createdAt: string;
  updatedAt: string;
};
export type PublicEasterEgg = Pick<EasterEgg, "id" | "description" | "frequency" | "trigger" | "steps">;

type EggRow = {
  id: number;
  name: string;
  description: string;
  enabled: number;
  frequency: string;
  trigger_type: string;
  trigger_json: string;
  trigger_key: string | null;
  steps_json: string;
  hit_count: number;
  last_hit_at: string | null;
  created_at: string;
  updated_at: string;
};

/** Valeurs stockées relues via le schéma (défauts appliqués) ; valeur abîmée renvoyée telle quelle. */
function readJson<T>(value: string, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }): T {
  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    raw = null;
  }
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : (raw as T);
}

const toEgg = (row: EggRow): EasterEgg => ({
  id: row.id,
  name: row.name,
  description: row.description,
  enabled: row.enabled === 1,
  frequency: row.frequency === "once" ? "once" : "always",
  trigger: readJson(row.trigger_json, storedTrigger),
  steps: readJson(row.steps_json, storedSteps),
  hitCount: row.hit_count,
  lastHitAt: row.last_hit_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** R-37 (v1.11) : centre public d'un egg `geo` arrondi à 2 décimales (~1 km), rayon relevé à 1 km au minimum. */
const round2 = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
};
const publicTrigger = (t: EasterEgg["trigger"]): EasterEgg["trigger"] =>
  t.type === "geo" ? { ...t, lat: round2(t.lat), lng: round2(t.lng), radiusKm: Math.max(1, t.radiusKm) } : t;

const toPublic = (egg: EasterEgg): PublicEasterEgg => ({
  id: egg.id,
  description: egg.description,
  frequency: egg.frequency,
  trigger: publicTrigger(egg.trigger),
  steps: egg.steps,
});

export function createEasterEggService(db: Db, opts: { now?: () => Date } = {}) {
  const now = () => (opts.now ? opts.now() : new Date()).toISOString();
  const cross = createCrossTriggers(db);
  const selectAll = db.prepare("SELECT * FROM easter_eggs ORDER BY id ASC");
  const selectEnabled = db.prepare("SELECT * FROM easter_eggs WHERE enabled = 1 ORDER BY id ASC");
  const selectById = db.prepare("SELECT * FROM easter_eggs WHERE id = ?");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM easter_eggs");
  const insert = db.prepare(
    `INSERT INTO easter_eggs (name, description, enabled, frequency, trigger_type, trigger_json, trigger_key, steps_json, created_at, updated_at)
     VALUES (@name, @description, @enabled, @frequency, @triggerType, @trigger, @triggerKey, @steps, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE easter_eggs SET name = @name, description = @description, enabled = @enabled, frequency = @frequency,
       trigger_type = @triggerType, trigger_json = @trigger, trigger_key = @triggerKey, steps_json = @steps, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM easter_eggs WHERE id = ?");
  const hit = db.prepare("UPDATE easter_eggs SET hit_count = hit_count + 1, last_hit_at = ? WHERE id = ? AND enabled = 1");
  const resetHits = db.prepare("UPDATE easter_eggs SET hit_count = 0, last_hit_at = NULL WHERE id = ?");

  const find = (id: number): EasterEgg => {
    const row = selectById.get(id) as EggRow | undefined;
    if (!row) throw notFoundError("Easter egg introuvable.");
    return toEgg(row);
  };

  const fibonacciTaken = db.prepare("SELECT 1 FROM easter_eggs WHERE trigger_key = 'fibonacci' AND (? IS NULL OR id <> ?) LIMIT 1");

  /** Unicité croisée (API §6 decies) : COMMAND_TAKEN pour un nom Terminal, TRIGGER_TAKEN pour keys/word. */
  function assertTriggerFree(trigger: EggTrigger, exceptId: number | null): void {
    if (trigger.type === "terminal") {
      if (cross.commandWordTaken(trigger.command) || cross.eggCommandTaken(trigger.command, exceptId)) {
        throw commandTakenError(trigger.command, "trigger.command");
      }
      return;
    }
    if (trigger.type === "fibonacci") {
      if (fibonacciTaken.get(exceptId, exceptId)) throw triggerTakenError(); // v1.11 : un seul egg fibonacci
      return;
    }
    if (trigger.type !== "keys" && trigger.type !== "word") return;
    const seq = trigger.type === "keys" ? keySequence(trigger.keys) : wordSequence(trigger.word);
    if (cross.eggSequenceTaken(seq, exceptId) || cross.commandSequenceTaken(seq)) throw triggerTakenError();
  }

  const serialize = (egg: Omit<EasterEgg, "id" | "hitCount" | "lastHitAt" | "createdAt" | "updatedAt">) => ({
    name: egg.name,
    description: egg.description,
    enabled: egg.enabled ? 1 : 0,
    frequency: egg.frequency,
    triggerType: egg.trigger.type,
    trigger: JSON.stringify(egg.trigger),
    triggerKey: triggerKey(egg.trigger),
    steps: JSON.stringify(egg.steps),
  });

  return {
    listPublic: (): PublicEasterEgg[] => (selectEnabled.all() as EggRow[]).map((r) => toPublic(toEgg(r))),

    listAdmin: ({ status }: { status: "enabled" | "all" }): EasterEgg[] =>
      ((status === "enabled" ? selectEnabled : selectAll).all() as EggRow[]).map(toEgg),

    create(input: CreateEggInput): EasterEgg {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_EASTER_EGGS) throw validationError([{ path: "", message: MAX_EGGS_MESSAGE }]);
        assertTriggerFree(input.trigger, null);
        const info = insert.run({ ...serialize(input), now: now() });
        return find(Number(info.lastInsertRowid));
      })();
    },

    update(id: number, input: UpdateEggInput): EasterEgg {
      return db.transaction(() => {
        const current = find(id);
        const next = {
          name: input.name ?? current.name,
          description: input.description ?? current.description,
          enabled: input.enabled ?? current.enabled,
          frequency: input.frequency ?? current.frequency,
          trigger: input.trigger ?? current.trigger, // remplacé entièrement
          steps: input.steps ?? current.steps, // remplacées entièrement
        };
        if (input.trigger) assertTriggerFree(next.trigger, id);
        const forbidden = forbiddenOpenUrlSteps(next.trigger, next.steps);
        if (forbidden.length) throw validationError(forbidden.map((path) => ({ path, message: OPEN_URL_FORBIDDEN })));
        update.run({ ...serialize(next), id, now: now() });
        return find(id);
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Easter egg introuvable.");
    },

    /** Egg activé ? (sinon 404, même pour un admin). */
    assertPublic(id: number): void {
      const row = selectById.get(id) as EggRow | undefined;
      if (!row || row.enabled !== 1) throw notFoundError("Easter egg introuvable.");
    },

    /** Déclenchement public : compteur + date, rien d'autre. */
    recordHit(id: number): void {
      if (hit.run(now(), id).changes === 0) throw notFoundError("Easter egg introuvable.");
    },

    resetHits(id: number): EasterEgg {
      if (resetHits.run(id).changes === 0) throw notFoundError("Easter egg introuvable.");
      return find(id);
    },
  };
}

export type EasterEggService = ReturnType<typeof createEasterEggService>;
