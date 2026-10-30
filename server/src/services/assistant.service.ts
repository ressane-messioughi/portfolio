import type { Db } from "../db/connection.js";
import { MAX_ASSISTANT_QA, MAX_ASSISTANT_QA_MESSAGE, type CreateQaInput, type UpdateQaInput } from "../schemas/assistant.js";
import { notFoundError, validationError } from "../utils/HttpError.js";
import { assertExactIds } from "./reorder.js";

/** API v1.11 §6 quattuordecies. */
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

type QaRow = {
  id: number;
  question: string;
  variants: string;
  answer: string;
  tags: string;
  published: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

const list = (json: string): string[] => {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

const toQa = (r: QaRow): AssistantQA => ({
  id: r.id,
  question: r.question,
  variants: list(r.variants),
  answer: r.answer,
  tags: list(r.tags),
  published: r.published === 1,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function createAssistantService(db: Db, opts: { now?: () => Date } = {}) {
  const now = () => (opts.now ?? (() => new Date()))().toISOString();
  const selectAll = db.prepare("SELECT * FROM assistant_qa ORDER BY sort_order ASC, id ASC");
  const selectPublished = db.prepare("SELECT * FROM assistant_qa WHERE published = 1 ORDER BY sort_order ASC, id ASC");
  const selectById = db.prepare("SELECT * FROM assistant_qa WHERE id = ?");
  const countAll = db.prepare("SELECT COUNT(*) AS n FROM assistant_qa");
  const nextOrder = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM assistant_qa");
  const insert = db.prepare(
    `INSERT INTO assistant_qa (question, variants, answer, tags, published, sort_order, created_at, updated_at)
     VALUES (@question, @variants, @answer, @tags, @published, @order, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE assistant_qa SET question = @question, variants = @variants, answer = @answer, tags = @tags, published = @published, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM assistant_qa WHERE id = ?");
  const setOrder = db.prepare("UPDATE assistant_qa SET sort_order = ? WHERE id = ?");

  const all = (): AssistantQA[] => (selectAll.all() as QaRow[]).map(toQa);
  const find = (id: number): AssistantQA => {
    const row = selectById.get(id) as QaRow | undefined;
    if (!row) throw notFoundError("Question introuvable.");
    return toQa(row);
  };

  return {
    list: ({ includeUnpublished }: { includeUnpublished: boolean }): AssistantQA[] =>
      includeUnpublished ? all() : (selectPublished.all() as QaRow[]).map(toQa),

    create(input: CreateQaInput): AssistantQA {
      return db.transaction(() => {
        if ((countAll.get() as { n: number }).n >= MAX_ASSISTANT_QA) throw validationError([{ path: "", message: MAX_ASSISTANT_QA_MESSAGE }]);
        const { n: order } = nextOrder.get() as { n: number };
        const info = insert.run({
          question: input.question,
          variants: JSON.stringify(input.variants),
          answer: input.answer,
          tags: JSON.stringify(input.tags),
          published: input.published ? 1 : 0,
          order,
          now: now(),
        });
        return find(Number(info.lastInsertRowid));
      })();
    },

    update(id: number, input: UpdateQaInput): AssistantQA {
      return db.transaction(() => {
        const c = find(id);
        update.run({
          id,
          question: input.question ?? c.question,
          variants: JSON.stringify(input.variants ?? c.variants),
          answer: input.answer ?? c.answer,
          tags: JSON.stringify(input.tags ?? c.tags),
          published: (input.published ?? c.published) ? 1 : 0,
          now: now(),
        });
        return find(id);
      })();
    },

    reorder(ids: number[]): AssistantQA[] {
      return db.transaction(() => {
        assertExactIds(all().map((q) => q.id), ids, "toutes les questions");
        ids.forEach((id, index) => setOrder.run(index, id));
        return all();
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Question introuvable.");
    },
  };
}

export type AssistantService = ReturnType<typeof createAssistantService>;
