import { useState } from "react";
import { ArrowDown, ArrowUp, Check, ExternalLink, MailX, Pencil, Star, Trash2, X } from "lucide-react";
import {
  deleteRecommendation,
  RECOMMENDATIONS_PATH,
  RELATION_LABELS,
  reorderRecommendations,
  updateRecommendation,
  type Recommendation,
  type RecommendationPatch,
  type RecommendationRelation,
  type RecommendationStatus,
} from "@/api/v111";
import {
  Button,
  ErrorState,
  Field,
  Input,
  LoadingState,
  SegmentedControl,
  Select,
  Switch,
  Textarea,
} from "@/components/ui";
import { confirmDialog } from "@/store/confirm";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { SectionHeader } from "../SectionHeader";
import { useAdminList } from "../useAdminList";
import { useSettingsSave } from "../useSettingsSave";
import { Stars } from "@/apps/notes/Stars";

const STATUS_LABELS: Record<RecommendationStatus, string> = {
  pending: "En attente",
  approved: "Validées",
  rejected: "Refusées",
};

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" });

function EditForm({
  item,
  busy,
  errors,
  onCancel,
  onSubmit,
}: {
  item: Recommendation;
  busy: boolean;
  errors: Record<string, string>;
  onCancel: () => void;
  onSubmit: (patch: RecommendationPatch) => void;
}) {
  const [draft, setDraft] = useState({
    name: item.name,
    role: item.role,
    relation: item.relation,
    text: item.text,
    rating: item.rating,
    linkedinUrl: item.linkedinUrl ?? "",
  });
  return (
    <form
      className="grid gap-3 p-3.5 sm:grid-cols-2"
      data-testid="recommendation-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ ...draft, linkedinUrl: draft.linkedinUrl.trim() || null });
      }}
    >
      <Field label="Nom" error={errors.name}>
        {(field) => (
          <>
            <Input
              {...field}
              value={draft.name}
              minLength={2}
              maxLength={80}
              required
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </>
        )}
      </Field>
      <Field label="Poste / entreprise" error={errors.role}>
        {(field) => (
          <>
            <Input
              {...field}
              value={draft.role}
              minLength={2}
              maxLength={120}
              required
              onChange={(e) => setDraft({ ...draft, role: e.target.value })}
            />
          </>
        )}
      </Field>
      <Field label="Relation" error={errors.relation}>
        {(field) => (
          <>
            <Select
              {...field}
              value={draft.relation}
              onChange={(e) => setDraft({ ...draft, relation: e.target.value as RecommendationRelation })}
            >
              {(Object.keys(RELATION_LABELS) as RecommendationRelation[]).map((r) => (
                <option key={r} value={r}>
                  {RELATION_LABELS[r]}
                </option>
              ))}
            </Select>
          </>
        )}
      </Field>
      <Field label="Profil LinkedIn" error={errors.linkedinUrl}>
        {(field) => (
          <>
            <Input
              {...field}
              type="url"
              value={draft.linkedinUrl}
              maxLength={300}
              onChange={(e) => setDraft({ ...draft, linkedinUrl: e.target.value })}
            />
          </>
        )}
      </Field>
      <Field label="Note" className="sm:col-span-2">
        {() => <Stars value={draft.rating} onChange={(rating) => setDraft({ ...draft, rating })} size={18} />}
      </Field>
      <Field label={`Texte (${draft.text.length}/2000)`} error={errors.text} className="sm:col-span-2">
        {(field) => (
          <>
            <Textarea
              {...field}
              rows={5}
              value={draft.text}
              minLength={50}
              maxLength={2000}
              required
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            />
          </>
        )}
      </Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" variant="primary" size="sm" disabled={busy} data-testid="recommendation-save">
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

function SettingsPanel() {
  const { settings, save, saving } = useSettingsSave();
  const r = settings.recommendations;
  const [days, setDays] = useState(String(r.rejectedRetentionDays));
  return (
    <SettingsGroup title="Réglages" testId="recommendations-settings">
      <SettingsRow label="Recevoir des recommandations" description="Bouton « Recommander Ressane » de l'app Notes.">
        <Switch
          label="Recevoir des recommandations"
          checked={r.enabled}
          disabled={saving}
          onChange={(enabled) => void save({ recommendations: { enabled } }, "Réglage enregistré")}
          data-testid="recommendations-enabled"
        />
      </SettingsRow>
      <SettingsRow label="Prévenir par e-mail">
        <Switch
          label="Prévenir par e-mail"
          checked={r.notifyEmail}
          disabled={saving}
          onChange={(notifyEmail) => void save({ recommendations: { notifyEmail } }, "Réglage enregistré")}
          data-testid="recommendations-notify"
        />
      </SettingsRow>
      <SettingsRow
        label="Effacer l'e-mail après validation"
        description="L'adresse de l'auteur n'est plus conservée une fois la recommandation validée."
      >
        <Switch
          label="Effacer l'e-mail après validation"
          checked={r.eraseEmailOnApproval}
          disabled={saving}
          onChange={(eraseEmailOnApproval) =>
            void save({ recommendations: { eraseEmailOnApproval } }, "Réglage enregistré")
          }
          data-testid="recommendations-erase-email"
        />
      </SettingsRow>
      <SettingsRow label="Suppression des refusées" description="Nombre de jours (1 à 365).">
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = Math.max(1, Math.min(365, Math.trunc(Number(days)) || 30));
            void save({ recommendations: { rejectedRetentionDays: value } }, "Réglage enregistré");
          }}
        >
          <Input
            type="number"
            min={1}
            max={365}
            value={days}
            aria-label="Jours avant suppression des refusées"
            className="h-7 w-20"
            onChange={(e) => setDays(e.target.value)}
            data-testid="recommendations-retention"
          />
          <Button type="submit" size="sm" disabled={saving || Number(days) === r.rejectedRetentionDays}>
            OK
          </Button>
        </form>
      </SettingsRow>
    </SettingsGroup>
  );
}

/** Admin > Recommandations (F67) : modération (valider, refuser, modifier), ordre et mise en avant des validées. */
export function RecommendationsAdmin({ onPendingChange }: { onPendingChange: () => void }) {
  const [status, setStatus] = useState<RecommendationStatus>("pending");
  const { items, loading, error, refetch, run, busy, errors } = useAdminList<Recommendation>(RECOMMENDATIONS_PATH, {
    status,
  });
  const [editing, setEditing] = useState<number | null>(null);
  const list =
    status === "approved"
      ? [...items].sort((a, b) => Number(b.featured) - Number(a.featured) || a.order - b.order)
      : [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const patch = async (item: Recommendation, body: RecommendationPatch, success: string) => {
    const result = await run(() => updateRecommendation(item.id, body), success);
    if (result && body.status) onPendingChange();
    return result;
  };
  const move = (index: number, step: number) => {
    const ids = list.map((r) => r.id);
    const target = index + step;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void run(() => reorderRecommendations(ids));
  };

  return (
    <AppScroll>
      <div className="mx-auto max-w-[780px] pb-12" data-testid="recommendations-admin">
        <SectionHeader
          title="Recommandations"
          subtitle="Envoyées depuis l'app Notes. Rien n'est publié sans votre validation."
          actions={
            <SegmentedControl
              label="Statut"
              value={status}
              onChange={(next) => {
                setEditing(null);
                setStatus(next);
              }}
              options={(Object.keys(STATUS_LABELS) as RecommendationStatus[]).map((value) => ({
                value,
                label: STATUS_LABELS[value],
                testId: `recommendations-tab-${value}`,
              }))}
            />
          }
        />
        <div className="px-6">
          {loading && items.length === 0 && <LoadingState />}
          {error && <ErrorState error={error} onRetry={() => void refetch()} />}
          <SettingsGroup title={`${STATUS_LABELS[status]} (${list.length})`} testId="recommendations-list">
            {list.length === 0 && !loading && (
              <p className="px-3.5 py-3 text-[12.5px] text-white/60">Aucune recommandation.</p>
            )}
            {list.map((item, index) =>
              editing === item.id ? (
                <EditForm
                  key={item.id}
                  item={item}
                  busy={busy}
                  errors={errors}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (body) => {
                    if (await patch(item, body, "Recommandation enregistrée")) setEditing(null);
                  }}
                />
              ) : (
                <article key={item.id} className="px-3.5 py-3" data-testid="recommendation-item">
                  <header className="flex flex-wrap items-baseline gap-x-2">
                    <h3 className="text-[13.5px] font-semibold text-white/90">{item.name}</h3>
                    <span className="text-[12px] text-white/60">
                      {item.role} · {RELATION_LABELS[item.relation]} · {dateFormat.format(new Date(item.createdAt))}
                    </span>
                    {item.featured && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#ffd60a]">
                        <Star size={11} fill="currentColor" aria-hidden="true" /> En avant
                      </span>
                    )}
                  </header>
                  <Stars value={item.rating} size={12} className="mt-1" />
                  <p className="mt-1.5 text-[13px] leading-relaxed whitespace-pre-line text-white/80">{item.text}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-white/60">
                    {item.linkedinUrl && (
                      <a
                        href={item.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-mac-accent underline underline-offset-2"
                      >
                        LinkedIn <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    )}
                    <span data-testid="recommendation-email">
                      {item.email ? `E-mail : ${item.email}` : "E-mail : aucun"}
                    </span>
                    {item.email && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<MailX size={12} />}
                        disabled={busy}
                        data-testid="recommendation-erase-email"
                        onClick={async () => {
                          if (
                            await confirmDialog({
                              title: "Effacer l'e-mail de l'auteur ?",
                              message: "Cette action est définitive.",
                              confirmLabel: "Effacer",
                              danger: true,
                            })
                          )
                            await patch(item, { email: null }, "E-mail effacé");
                        }}
                      >
                        Effacer l'e-mail
                      </Button>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {item.status !== "approved" && (
                      <Button
                        size="sm"
                        variant="primary"
                        icon={<Check size={12} />}
                        disabled={busy}
                        data-testid="recommendation-approve"
                        onClick={() => void patch(item, { status: "approved" }, "Recommandation validée")}
                      >
                        Valider
                      </Button>
                    )}
                    {item.status !== "rejected" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<X size={12} />}
                        disabled={busy}
                        data-testid="recommendation-reject"
                        onClick={() => void patch(item, { status: "rejected" }, "Recommandation refusée")}
                      >
                        Refuser
                      </Button>
                    )}
                    {item.status === "approved" && (
                      <>
                        <Switch
                          label="Mettre en avant"
                          showLabel
                          checked={item.featured}
                          disabled={busy}
                          onChange={(featured) =>
                            void patch(item, { featured }, featured ? "Mise en avant" : "Mise en avant retirée")
                          }
                          data-testid="recommendation-featured"
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<ArrowUp size={12} />}
                          aria-label="Monter"
                          disabled={busy || index === 0}
                          onClick={() => move(index, -1)}
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<ArrowDown size={12} />}
                          aria-label="Descendre"
                          disabled={busy || index === list.length - 1}
                          onClick={() => move(index, 1)}
                        />
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Pencil size={12} />}
                      aria-label={`Modifier la recommandation de ${item.name}`}
                      onClick={() => setEditing(item.id)}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 size={12} />}
                      aria-label={`Supprimer la recommandation de ${item.name}`}
                      disabled={busy}
                      onClick={async () => {
                        if (
                          await confirmDialog({
                            title: `Supprimer la recommandation de ${item.name} ?`,
                            confirmLabel: "Supprimer",
                            danger: true,
                          })
                        ) {
                          await run(() => deleteRecommendation(item.id), "Recommandation supprimée");
                          onPendingChange();
                        }
                      }}
                    />
                  </div>
                </article>
              ),
            )}
          </SettingsGroup>
          <SettingsPanel />
        </div>
      </div>
    </AppScroll>
  );
}
