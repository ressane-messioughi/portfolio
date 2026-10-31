import type { Db } from "../db/connection.js";
import {
  MAX_PENDING_RECOMMENDATIONS,
  type CreateRecommendationInput,
  type RecommendationStatus,
  type UpdateRecommendationInput,
} from "../schemas/recommendations.js";
import type { RecommendationSettings } from "../schemas/settings.js";
import { HttpError, notFoundError } from "../utils/HttpError.js";
import type { Logger } from "../utils/logger.js";
import { buildRecommendationEmail, type Mailer } from "./mailer.js";
import { assertExactIds } from "./reorder.js";

/** API v1.11 §6 quattuordecies. */
export type Recommendation = {
  id: number;
  name: string;
  role: string;
  relation: string;
  text: string;
  rating: number | null;
  linkedinUrl: string | null;
  email: string | null;
  status: RecommendationStatus;
  featured: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  approvedAt: string | null;
};
export type PublicRecommendation = Pick<
  Recommendation,
  "id" | "name" | "role" | "relation" | "text" | "rating" | "linkedinUrl" | "featured" | "order" | "approvedAt"
>;

type Row = {
  id: number;
  name: string;
  role: string;
  relation: string;
  text: string;
  rating: number | null;
  linkedin_url: string | null;
  email: string | null;
  status: RecommendationStatus;
  featured: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
  approved_at: string | null;
};

const toRec = (r: Row): Recommendation => ({
  id: r.id,
  name: r.name,
  role: r.role,
  relation: r.relation,
  text: r.text,
  rating: r.rating,
  linkedinUrl: r.linkedin_url,
  email: r.email,
  status: r.status,
  featured: r.featured === 1,
  order: r.sort_order,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  approvedAt: r.approved_at,
});
const toPublic = (r: Recommendation): PublicRecommendation => ({
  id: r.id,
  name: r.name,
  role: r.role,
  relation: r.relation,
  text: r.text,
  rating: r.rating,
  linkedinUrl: r.linkedinUrl,
  featured: r.featured,
  order: r.order,
  approvedAt: r.approvedAt,
});

/** R-50 : anti-inondation multi-IP. */
export class PendingFullError extends HttpError {
  readonly retryAfterSec = 3600;
  constructor() {
    super(429, "RATE_LIMITED", "Trop de recommandations en attente de validation. Réessayez plus tard.");
  }
}

const ORDER_SQL = "ORDER BY featured DESC, sort_order ASC, approved_at DESC, id DESC";

export function createRecommendationService(deps: {
  db: Db;
  mailer: Mailer;
  settings: () => RecommendationSettings;
  /** Lien Admin (sans jeton, R-52) ; null = aucun lien. */
  adminUrl: string | null;
  logger?: Logger;
  now?: () => Date;
}) {
  const { db } = deps;
  const now = () => (deps.now ?? (() => new Date()))();
  const selectById = db.prepare("SELECT * FROM recommendations WHERE id = ?");
  const selectApproved = db.prepare(`SELECT * FROM recommendations WHERE status = 'approved' ${ORDER_SQL}`);
  const selectByStatus = db.prepare(`SELECT * FROM recommendations WHERE status = ? ${ORDER_SQL}`);
  const selectAll = db.prepare(
    `SELECT * FROM recommendations ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, featured DESC, sort_order ASC, created_at DESC, id DESC`,
  );
  const countPending = db.prepare("SELECT COUNT(*) AS n FROM recommendations WHERE status = 'pending'");
  const nextApprovedOrder = db.prepare("SELECT COALESCE(MAX(sort_order) + 1, 0) AS n FROM recommendations WHERE status = 'approved'");
  const insert = db.prepare(
    `INSERT INTO recommendations (name, role, relation, text, rating, linkedin_url, email, status, featured, sort_order, created_at, updated_at)
     VALUES (@name, @role, @relation, @text, @rating, @linkedinUrl, @email, 'pending', 0, 0, @now, @now)`,
  );
  const update = db.prepare(
    `UPDATE recommendations SET name = @name, role = @role, relation = @relation, text = @text, rating = @rating, linkedin_url = @linkedinUrl,
       email = @email, status = @status, featured = @featured, sort_order = @order, approved_at = @approvedAt,
       rejected_at = @rejectedAt, updated_at = @now
     WHERE id = @id`,
  );
  const remove = db.prepare("DELETE FROM recommendations WHERE id = ?");
  const setOrder = db.prepare("UPDATE recommendations SET sort_order = ? WHERE id = ?");
  const purge = db.prepare("DELETE FROM recommendations WHERE status = 'rejected' AND rejected_at < ?");

  const find = (id: number): Row => {
    const row = selectById.get(id) as Row | undefined;
    if (!row) throw notFoundError("Recommandation introuvable.");
    return row;
  };
  const approved = (): Recommendation[] => (selectApproved.all() as Row[]).map(toRec);

  return {
    enabled: (): boolean => deps.settings().enabled,

    listPublic: (): PublicRecommendation[] => approved().map(toPublic),

    listAdmin: (status: RecommendationStatus | "all"): Recommendation[] =>
      ((status === "all" ? selectAll.all() : selectByStatus.all(status)) as Row[]).map(toRec),

    pendingCount: (): number => (countPending.get() as { n: number }).n,

    /** Pot de miel rempli → rien n'est stocké ni envoyé. R-50 : 50 `pending` au plus. Notification best-effort. */
    async submit(input: CreateRecommendationInput): Promise<void> {
      if (input.website && input.website.trim() !== "") {
        deps.logger?.warn("recommandation ignorée (pot de miel rempli)");
        return;
      }
      db.transaction(() => {
        if ((countPending.get() as { n: number }).n >= MAX_PENDING_RECOMMENDATIONS) throw new PendingFullError();
        insert.run({ ...input, now: now().toISOString() });
      })();
      if (!deps.settings().notifyEmail || !deps.mailer.enabled) return;
      try {
        await deps.mailer.send(buildRecommendationEmail({ name: input.name, role: input.role, adminUrl: deps.adminUrl }));
      } catch (err) {
        deps.logger?.error({ err }, "échec de l'envoi SMTP de la notification de recommandation");
      }
    },

    update(id: number, input: UpdateRecommendationInput): Recommendation {
      return db.transaction(() => {
        const c = find(id);
        const at = now().toISOString();
        const status = input.status ?? c.status;
        const becomesApproved = status === "approved" && c.status !== "approved";
        let email = input.email === null ? null : c.email;
        if (becomesApproved && deps.settings().eraseEmailOnApproval) email = null;
        update.run({
          id,
          name: input.name ?? c.name,
          role: input.role ?? c.role,
          relation: input.relation ?? c.relation,
          text: input.text ?? c.text,
          rating: input.rating !== undefined ? input.rating : c.rating,
          linkedinUrl: input.linkedinUrl !== undefined ? input.linkedinUrl : c.linkedin_url,
          email,
          status,
          featured: (input.featured ?? c.featured === 1) ? 1 : 0,
          order: becomesApproved ? (nextApprovedOrder.get() as { n: number }).n : c.sort_order,
          approvedAt: status === "approved" ? (becomesApproved ? at : c.approved_at) : null,
          rejectedAt: status === "rejected" ? (c.status === "rejected" ? (selectRejectedAt(id) ?? at) : at) : null,
          now: at,
        });
        return toRec(find(id));
      })();
    },

    /** Ids des approuvées, exactement. */
    reorder(ids: number[]): Recommendation[] {
      return db.transaction(() => {
        assertExactIds(approved().map((r) => r.id), ids, "toutes les recommandations approuvées");
        ids.forEach((id, index) => setOrder.run(index, id));
        return approved();
      })();
    },

    remove(id: number): void {
      if (remove.run(id).changes === 0) throw notFoundError("Recommandation introuvable.");
    },

    /** Rejetées depuis plus de `days` jours (e-mail compris). */
    purgeRejected(days: number): number {
      return purge.run(new Date(now().getTime() - days * 24 * 3600 * 1000).toISOString()).changes;
    },
  };

  function selectRejectedAt(id: number): string | null {
    return (db.prepare("SELECT rejected_at FROM recommendations WHERE id = ?").get(id) as { rejected_at: string | null }).rejected_at;
  }
}

export type RecommendationService = ReturnType<typeof createRecommendationService>;
