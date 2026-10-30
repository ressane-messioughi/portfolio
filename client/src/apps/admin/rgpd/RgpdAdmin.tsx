import { useState, type FormEvent } from "react";
import { Download, FileSearch, Trash2 } from "lucide-react";
import { PRIVACY_REGISTER_PATH, downloadRegisterCsv } from "@/api/privacy";
import { deleteSession, downloadSessionExport } from "@/api/sessions";
import type { ProcessingRegister } from "@/api/types";
import { Button, ErrorState, Input, LoadingState, Switch, Textarea } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { saveBlob } from "@/lib/saveBlob";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { SectionHeader } from "../SectionHeader";
import { useSettingsSave } from "../useSettingsSave";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTICE_MAX = 400;
const selectClass = "h-[26px] rounded-[6px] bg-white/[0.08] px-2 text-[12.5px] text-white hairline";

function DaysSelect({
  value,
  options,
  label,
  disabled,
  onChange,
  testId,
}: {
  value: number;
  options: number[];
  label: string;
  disabled: boolean;
  onChange: (value: number) => void;
  testId: string;
}) {
  const all = options.includes(value) ? options : [...options, value].sort((a, b) => a - b);
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
      className={selectClass}
      data-testid={testId}
    >
      {all.map((d) => (
        <option key={d} value={d}>
          {d} jours
        </option>
      ))}
    </select>
  );
}

/** Recherche par id de session → export (droit d'accès) ou suppression (droit à l'effacement). */
function SessionRights() {
  const [id, setId] = useState("");
  const [busy, setBusy] = useState<"export" | "delete" | null>(null);
  const valid = UUID.test(id.trim());

  const exportJson = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!valid) return;
    setBusy("export");
    try {
      saveBlob(await downloadSessionExport(id.trim()), `session-${id.trim()}.json`);
    } catch (err) {
      const error = toApiError(err);
      toast.error(error.status === 404 ? "Session introuvable" : "Export impossible", error.message);
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    const ok = await confirmDialog({
      title: "Effacer les données de cette session ?",
      message: "Visite, parcours, commandes du Terminal et replay liés seront supprimés. Action définitive.",
      confirmLabel: "Effacer",
      danger: true,
    });
    if (!ok) return;
    setBusy("delete");
    try {
      const { deleted } = await deleteSession(id.trim());
      toast.success(
        "Données effacées",
        `${deleted.visits} visite, ${deleted.events} événements, ${deleted.commands} commandes, ${deleted.replayChunks} morceaux de replay`,
      );
      setId("");
    } catch (err) {
      const error = toApiError(err);
      toast.error(error.status === 404 ? "Session introuvable" : "Suppression impossible", error.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <SettingsGroup
      title="Demande d'une personne"
      testId="rgpd-rights"
      footer="L'identifiant est affiché au visiteur sur la page Confidentialité (bouton « Copier »)."
    >
      <form
        className="flex flex-wrap items-center gap-2 px-3.5 py-3"
        onSubmit={(e) => void exportJson(e)}
        role="search"
      >
        <Input
          value={id}
          onChange={(e) => setId(e.target.value)}
          placeholder="Identifiant de session (UUID)"
          aria-label="Identifiant de session"
          className="min-w-[260px] flex-1 font-mono"
          data-testid="rgpd-session-id"
        />
        <Button
          size="sm"
          type="submit"
          icon={<Download size={13} />}
          disabled={!valid || busy !== null}
          loading={busy === "export"}
          data-testid="rgpd-export"
        >
          Exporter
        </Button>
        <Button
          size="sm"
          variant="danger"
          icon={<Trash2 size={13} />}
          disabled={!valid || busy !== null}
          loading={busy === "delete"}
          onClick={() => void remove()}
          data-testid="rgpd-delete"
        >
          Effacer
        </Button>
      </form>
    </SettingsGroup>
  );
}

function Register() {
  const { data, loading, error, refetch } = useFetch<ProcessingRegister>(PRIVACY_REGISTER_PATH);
  const [busy, setBusy] = useState(false);
  const exportCsv = async () => {
    setBusy(true);
    try {
      saveBlob(await downloadRegisterCsv(), "registre-traitements.csv");
    } catch (err) {
      toast.error("Export impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mb-6" data-testid="rgpd-register">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <h2 className="text-[13px] font-semibold text-white/85">Registre des traitements</h2>
        <Button
          size="sm"
          icon={<FileSearch size={13} />}
          loading={busy}
          onClick={() => void exportCsv()}
          data-testid="rgpd-register-csv"
        >
          Exporter en CSV
        </Button>
      </div>
      {loading && !data ? (
        <LoadingState />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data ? (
        <div className="space-y-2">
          {data.activities.map((a) => (
            <details
              key={a.id}
              className="rounded-[10px] bg-white/[0.045] px-3.5 py-2.5 text-[12.5px] hairline"
              data-testid="rgpd-activity"
            >
              <summary className="cursor-pointer text-white/90">
                <span className="font-semibold">{a.purpose}</span>{" "}
                <span className="text-white/55">· {a.retention}</span>
              </summary>
              <dl className="mt-2 grid grid-cols-[140px_1fr] gap-x-3 gap-y-1 text-white/70">
                <dt className="text-white/50">Base légale</dt>
                <dd>{a.legalBasis}</dd>
                <dt className="text-white/50">Données</dt>
                <dd>{a.dataCategories.join(" ; ")}</dd>
                <dt className="text-white/50">Personnes</dt>
                <dd>{a.dataSubjects}</dd>
                <dt className="text-white/50">Destinataires</dt>
                <dd>{a.recipients}</dd>
                <dt className="text-white/50">Transferts hors UE</dt>
                <dd>{a.transfersOutsideEU}</dd>
                <dt className="text-white/50">Sécurité</dt>
                <dd>{a.security.join(" ; ")}</dd>
              </dl>
            </details>
          ))}
          <p className="px-1 text-[11.5px] text-white/50">
            Responsable : {data.controller.name}
            {data.controller.contactEmail ? ` (${data.controller.contactEmail})` : ""} · généré le{" "}
            {new Date(data.generatedAt).toLocaleString("fr-FR")}
          </p>
        </div>
      ) : null}
    </section>
  );
}

/** Admin > RGPD (API v1.10 §6 terdecies) : durées, notification, responsable, droits par id de session, registre. */
export function RgpdAdmin() {
  const { settings, save, saving, errors } = useSettingsSave();
  const { analytics, privacy } = settings;
  const [notice, setNotice] = useState(privacy.noticeText);
  const [controller, setController] = useState({ name: privacy.controllerName, email: privacy.contactEmail ?? "" });
  const [saved, setSaved] = useState(privacy);
  if (saved !== privacy) {
    setSaved(privacy);
    setNotice(privacy.noticeText);
    setController({ name: privacy.controllerName, email: privacy.contactEmail ?? "" });
  }

  return (
    <div className="flex h-full flex-col" data-testid="admin-section-rgpd">
      <SectionHeader
        title="RGPD"
        subtitle="Information des visiteurs, durées de conservation et droits des personnes."
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
        <SettingsGroup
          title="Conservation"
          testId="rgpd-retention"
          footer="Réduire une durée supprime aussitôt les données plus anciennes. Visites : Admin > Visites."
        >
          <SettingsRow label="Parcours et historique du Terminal" description="7 à 90 jours.">
            <DaysSelect
              value={analytics.historyRetentionDays}
              options={[7, 14, 30, 60, 90]}
              label="Conservation du parcours en jours"
              disabled={saving}
              onChange={(historyRetentionDays) =>
                void save({ analytics: { historyRetentionDays } }, "Conservation modifiée")
              }
              testId="rgpd-history-retention"
            />
          </SettingsRow>
          <SettingsRow label="Replay de session" description="Enregistrement de l'écran (champs masqués).">
            <Switch
              label="Activer le replay de session"
              checked={analytics.replayEnabled}
              disabled={saving}
              onChange={(replayEnabled) =>
                void save({ analytics: { replayEnabled } }, replayEnabled ? "Replay activé" : "Replay désactivé")
              }
              data-testid="rgpd-replay-enabled"
            />
          </SettingsRow>
          <SettingsRow label="Conservation des replays" description="7 à 90 jours.">
            <DaysSelect
              value={analytics.replayRetentionDays}
              options={[7, 14, 30, 60, 90]}
              label="Conservation des replays en jours"
              disabled={saving}
              onChange={(replayRetentionDays) =>
                void save({ analytics: { replayRetentionDays } }, "Conservation modifiée")
              }
              testId="rgpd-replay-retention"
            />
          </SettingsRow>
          <SettingsRow
            label="Quota des replays"
            description="Au-delà, les plus anciens sont supprimés (100 à 10 000 Mo)."
          >
            <select
              value={analytics.replayQuotaMb}
              disabled={saving}
              onChange={(e) => void save({ analytics: { replayQuotaMb: Number(e.target.value) } }, "Quota modifié")}
              aria-label="Quota des replays en mégaoctets"
              className={selectClass}
              data-testid="rgpd-replay-quota"
            >
              {[...new Set([100, 250, 500, 1024, 2048, 5120, 10000, analytics.replayQuotaMb])]
                .sort((a, b) => a - b)
                .map((mb) => (
                  <option key={mb} value={mb}>
                    {mb >= 1024
                      ? `${(mb / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Go`
                      : `${mb} Mo`}
                  </option>
                ))}
            </select>
          </SettingsRow>
        </SettingsGroup>

        <SettingsGroup
          title="Notification d'information"
          testId="rgpd-notice"
          footer={`Un seul bouton « OK » ; modifier le texte la réaffiche à tous les visiteurs (version ${privacy.noticeVersion}).`}
        >
          <div className="space-y-2 px-3.5 py-3">
            <Textarea
              value={notice}
              maxLength={NOTICE_MAX}
              rows={3}
              onChange={(e) => setNotice(e.target.value)}
              aria-label="Texte de la notification"
              aria-invalid={errors["privacy.noticeText"] ? true : undefined}
              data-testid="rgpd-notice-text"
            />
            <div className="flex items-center justify-between text-[11.5px] text-white/55">
              <span>{errors["privacy.noticeText"] ?? `${notice.length} / ${NOTICE_MAX}`}</span>
              <Button
                size="sm"
                variant="primary"
                disabled={saving || notice.trim().length === 0 || notice === privacy.noticeText}
                onClick={() => void save({ privacy: { noticeText: notice.trim() } }, "Notification mise à jour")}
                data-testid="rgpd-notice-save"
              >
                Enregistrer
              </Button>
            </div>
          </div>
        </SettingsGroup>

        <SettingsGroup
          title="Responsable du traitement"
          testId="rgpd-controller"
          footer="Affichés sur la page Confidentialité. Sans e-mail, les visiteurs passent par le formulaire de contact."
        >
          <form
            className="grid gap-2 px-3.5 py-3 @[520px]:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              void save(
                { privacy: { controllerName: controller.name.trim(), contactEmail: controller.email.trim() || null } },
                "Responsable mis à jour",
              );
            }}
          >
            <Input
              value={controller.name}
              maxLength={100}
              onChange={(e) => setController((c) => ({ ...c, name: e.target.value }))}
              aria-label="Nom du responsable"
              aria-invalid={errors["privacy.controllerName"] ? true : undefined}
              data-testid="rgpd-controller-name"
            />
            <Input
              type="email"
              value={controller.email}
              maxLength={254}
              placeholder="E-mail de contact (facultatif)"
              onChange={(e) => setController((c) => ({ ...c, email: e.target.value }))}
              aria-label="E-mail de contact pour les droits RGPD"
              aria-invalid={errors["privacy.contactEmail"] ? true : undefined}
              data-testid="rgpd-controller-email"
            />
            <Button
              size="sm"
              type="submit"
              variant="primary"
              disabled={saving || controller.name.trim().length === 0}
              data-testid="rgpd-controller-save"
            >
              Enregistrer
            </Button>
          </form>
        </SettingsGroup>

        <SessionRights />
        <Register />
      </div>
    </div>
  );
}
