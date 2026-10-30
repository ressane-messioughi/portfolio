import { useRef, useState } from "react";
import { assetUrl } from "@/lib/api";
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import type { AvailabilityStatus, StatusBarSettings } from "@/api/types";
import {
  CONNECTIONS_PATH,
  createConnection,
  deleteConnection,
  reorderConnections,
  updateConnection,
  type Connection,
  type ConnectionInput,
} from "@/api/v112";
import { Button, ErrorState, Field, Input, LoadingState, Select, Switch } from "@/components/ui";
import { ConnectionAvatar, returnText, SignalBars, STATUS_LABELS } from "@/os/MenuBar/StatusMenus";
import { confirmDialog } from "@/store/confirm";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { useImageUpload } from "../useImageUpload";
import { SectionHeader } from "../SectionHeader";
import { useAdminList } from "../useAdminList";
import { useSettingsSave } from "../useSettingsSave";

const MAX_CONNECTIONS = 100;
const EMPTY: ConnectionInput = { firstName: "", lastName: "", role: null, photoUrl: null, linkedinUrl: "", signal: 3 };

/** Contrôle côté client de la règle R-49 (le serveur fait foi) : hôte linkedin.com strict, https. */
const isLinkedinUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "linkedin.com" || url.hostname.endsWith(".linkedin.com"));
  } catch {
    return false;
  }
};

/** R-59 : photo des connexions par téléversement uniquement (aucun champ URL) ; initiales sinon. */
function PhotoUpload({
  value,
  initials,
  onChange,
  error,
}: {
  value: string | null;
  initials: string;
  onChange: (url: string | null) => void;
  error?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { upload, uploading, error: uploadError } = useImageUpload();
  return (
    <div className="flex items-center gap-3" data-testid="connection-photo">
      {value ? (
        <img
          src={assetUrl(value)}
          alt=""
          referrerPolicy="no-referrer"
          className="h-12 w-12 rounded-full object-cover"
        />
      ) : (
        <span className="grid h-12 w-12 place-items-center rounded-full bg-gradient-to-b from-[#a1a1a6] to-[#6e6e73] text-[14px] font-semibold text-white">
          {initials || "?"}
        </span>
      )}
      <Button
        type="button"
        size="sm"
        icon={<Upload size={12} />}
        disabled={uploading}
        onClick={() => input.current?.click()}
        data-testid="connection-photo-upload"
      >
        {uploading ? "Envoi…" : value ? "Remplacer la photo" : "Téléverser une photo"}
      </Button>
      {value && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => onChange(null)}
          data-testid="connection-photo-remove"
        >
          Retirer
        </Button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        hidden
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          const url = await upload(file);
          if (url) onChange(url);
        }}
      />
      {(error || uploadError) && <p className="text-[12px] text-[#ff8a84]">{error ?? uploadError}</p>}
    </div>
  );
}

function ConnectionForm({
  initial,
  busy,
  errors,
  onCancel,
  onSubmit,
}: {
  initial: ConnectionInput;
  busy: boolean;
  errors: Record<string, string>;
  onCancel: () => void;
  onSubmit: (input: ConnectionInput) => void;
}) {
  const [draft, setDraft] = useState<ConnectionInput>(initial);
  const linkedinOk = isLinkedinUrl(draft.linkedinUrl.trim());
  return (
    <form
      className="grid gap-3 p-3.5 sm:grid-cols-2"
      data-testid="connection-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          ...draft,
          firstName: draft.firstName.trim(),
          lastName: draft.lastName.trim(),
          role: draft.role?.trim() || null,
          linkedinUrl: draft.linkedinUrl.trim(),
        });
      }}
    >
      <Field label="Prénom" error={errors.firstName}>
        {(field) => (
          <Input
            {...field}
            value={draft.firstName}
            maxLength={60}
            required
            data-testid="connection-first-name"
            onChange={(event) => setDraft({ ...draft, firstName: event.target.value })}
          />
        )}
      </Field>
      <Field label="Nom" error={errors.lastName}>
        {(field) => (
          <Input
            {...field}
            value={draft.lastName}
            maxLength={60}
            required
            data-testid="connection-last-name"
            onChange={(event) => setDraft({ ...draft, lastName: event.target.value })}
          />
        )}
      </Field>
      <Field label="Rôle (facultatif)" error={errors.role}>
        {(field) => (
          <Input
            {...field}
            value={draft.role ?? ""}
            maxLength={120}
            placeholder="Développeuse full-stack"
            data-testid="connection-role"
            onChange={(event) => setDraft({ ...draft, role: event.target.value })}
          />
        )}
      </Field>
      <Field label="Barres de signal" error={errors.signal}>
        {(field) => (
          <Select
            {...field}
            value={draft.signal}
            data-testid="connection-signal"
            onChange={(event) => setDraft({ ...draft, signal: Number(event.target.value) as 1 | 2 | 3 })}
          >
            <option value={3}>3 barres</option>
            <option value={2}>2 barres</option>
            <option value={1}>1 barre</option>
          </Select>
        )}
      </Field>
      <Field
        label="Profil LinkedIn"
        error={
          errors.linkedinUrl ??
          (draft.linkedinUrl && !linkedinOk ? "Adresse https://…linkedin.com/… attendue." : undefined)
        }
        className="sm:col-span-2"
      >
        {(field) => (
          <Input
            {...field}
            type="url"
            value={draft.linkedinUrl}
            maxLength={500}
            required
            placeholder="https://www.linkedin.com/in/…"
            data-testid="connection-linkedin"
            onChange={(event) => setDraft({ ...draft, linkedinUrl: event.target.value })}
          />
        )}
      </Field>
      <div className="sm:col-span-2">
        <PhotoUpload
          value={draft.photoUrl}
          initials={`${draft.firstName[0] ?? ""}${draft.lastName[0] ?? ""}`.toUpperCase()}
          onChange={(photoUrl) => setDraft({ ...draft, photoUrl })}
          error={errors.photoUrl}
        />
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Annuler
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={busy || !draft.firstName.trim() || !draft.lastName.trim() || !linkedinOk}
          data-testid="connection-save"
        >
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

/** Admin > Barre de menus (v1.12, F71) : disponibilité, batterie, Wi-Fi et connexions. */
export function MenuBarAdmin() {
  const { settings, save, saving, errors: settingsErrors } = useSettingsSave();
  const [draft, setDraft] = useState<StatusBarSettings>(settings.statusBar);
  const [slot, setSlot] = useState("");
  const list = useAdminList<Connection>(CONNECTIONS_PATH, {});
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const connections = [...list.items].sort((a, b) => a.order - b.order);
  const a = draft.availability;
  const setA = (patch: Partial<StatusBarSettings["availability"]>) =>
    setDraft({ ...draft, availability: { ...a, ...patch } });
  const setB = (patch: Partial<StatusBarSettings["battery"]>) =>
    setDraft({ ...draft, battery: { ...draft.battery, ...patch } });
  const setW = (patch: Partial<StatusBarSettings["wifi"]>) => setDraft({ ...draft, wifi: { ...draft.wifi, ...patch } });
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings.statusBar);

  const move = (index: number, delta: -1 | 1) => {
    const ids = connections.map((c) => c.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void list.run(() => reorderConnections(ids));
  };

  return (
    <AppScroll>
      <div className="mx-auto max-w-[720px] pb-12" data-testid="menubar-admin">
        <SectionHeader
          title="Barre de menus"
          subtitle="Disponibilité, batterie et réseau Wi-Fi affichés en haut à droite (desktop) et dans la barre d'état iOS."
          actions={
            <Button
              size="sm"
              variant="primary"
              disabled={!dirty || saving}
              onClick={() =>
                void save(
                  { statusBar: { availability: draft.availability, battery: draft.battery, wifi: draft.wifi } },
                  "Barre de menus enregistrée",
                )
              }
              data-testid="menubar-save"
            >
              Enregistrer
            </Button>
          }
        />
        <div className="px-6">
          <SettingsGroup title="Disponibilité" testId="menubar-availability-group">
            <SettingsRow label="Afficher la disponibilité">
              <Switch
                label="Afficher la disponibilité"
                checked={a.enabled}
                onChange={(enabled) => setA({ enabled })}
                data-testid="availability-enabled"
              />
            </SettingsRow>
            <div className="grid gap-3 p-3.5 sm:grid-cols-2">
              <Field label="Statut">
                {(field) => (
                  <Select
                    {...field}
                    value={a.status}
                    data-testid="availability-status"
                    onChange={(event) => {
                      const status = event.target.value as AvailabilityStatus;
                      const label = Object.values(STATUS_LABELS).includes(a.label) ? STATUS_LABELS[status] : a.label;
                      setA({ status, label });
                    }}
                  >
                    {(Object.keys(STATUS_LABELS) as AvailabilityStatus[]).map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABELS[status]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Libellé" error={settingsErrors["statusBar.availability.label"]}>
                {(field) => (
                  <Input
                    {...field}
                    value={a.label}
                    maxLength={60}
                    data-testid="availability-label"
                    onChange={(event) => setA({ label: event.target.value })}
                  />
                )}
              </Field>
              <Field label={`Détails (${a.details.length}/300)`} className="sm:col-span-2">
                {(field) => (
                  <Input
                    {...field}
                    value={a.details}
                    maxLength={300}
                    placeholder="Ouvert aux missions freelance"
                    data-testid="availability-details"
                    onChange={(event) => setA({ details: event.target.value })}
                  />
                )}
              </Field>
              <Field
                label="Date de retour"
                hint={
                  a.status === "available"
                    ? "Affichée seulement si le statut n'est pas « Disponible »."
                    : (returnText(a.returnDate) ?? undefined)
                }
              >
                {(field) => (
                  <div className="flex gap-2">
                    <Input
                      {...field}
                      type="date"
                      value={a.returnDate ?? ""}
                      data-testid="availability-return"
                      onChange={(event) => setA({ returnDate: event.target.value || null })}
                    />
                    {a.returnDate && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        icon={<X size={12} />}
                        aria-label="Effacer la date"
                        onClick={() => setA({ returnDate: null })}
                      />
                    )}
                  </div>
                )}
              </Field>
              <Field label={`Prochains créneaux (${a.nextSlots.length}/5)`}>
                {(field) => (
                  <div className="flex gap-2">
                    <Input
                      {...field}
                      value={slot}
                      maxLength={80}
                      placeholder="Lun. 3 nov. après-midi"
                      data-testid="availability-slot-input"
                      onChange={(event) => setSlot(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          if (slot.trim() && a.nextSlots.length < 5) {
                            setA({ nextSlots: [...a.nextSlots, slot.trim()] });
                            setSlot("");
                          }
                        }
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      icon={<Plus size={12} />}
                      aria-label="Ajouter le créneau"
                      disabled={!slot.trim() || a.nextSlots.length >= 5}
                      onClick={() => {
                        setA({ nextSlots: [...a.nextSlots, slot.trim()] });
                        setSlot("");
                      }}
                      data-testid="availability-slot-add"
                    />
                  </div>
                )}
              </Field>
              {a.nextSlots.length > 0 && (
                <ul className="flex flex-wrap gap-1.5 sm:col-span-2" data-testid="availability-slots">
                  {a.nextSlots.map((value, index) => (
                    <li
                      key={`${value}-${index}`}
                      className="flex items-center gap-1 rounded-full bg-white/[0.08] py-0.5 pr-1 pl-2.5 text-[12px] text-white/85"
                    >
                      {value}
                      <button
                        type="button"
                        aria-label={`Retirer ${value}`}
                        onClick={() => setA({ nextSlots: a.nextSlots.filter((_, i) => i !== index) })}
                        className="grid h-4 w-4 place-items-center rounded-full hover:bg-white/15"
                      >
                        <X size={10} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </SettingsGroup>

          <SettingsGroup title="Batterie" testId="menubar-battery-group">
            <SettingsRow label="Afficher la batterie">
              <Switch
                label="Afficher la batterie"
                checked={draft.battery.enabled}
                onChange={(enabled) => setB({ enabled })}
              />
            </SettingsRow>
            <SettingsRow label="Niveau" description={`${Math.round(draft.battery.level)} %`}>
              <input
                type="range"
                min={0}
                max={100}
                value={draft.battery.level}
                onChange={(event) => setB({ level: Number(event.target.value) })}
                aria-label="Niveau de batterie"
                data-testid="battery-level"
                className="w-40 accent-[var(--color-mac-accent)]"
              />
            </SettingsRow>
            <SettingsRow label="En charge">
              <Switch label="En charge" checked={draft.battery.charging} onChange={(charging) => setB({ charging })} />
            </SettingsRow>
            <div className="p-3.5">
              <Field label={`Texte de l'infobulle (${draft.battery.text.length}/120)`}>
                {(field) => (
                  <Input
                    {...field}
                    value={draft.battery.text}
                    maxLength={120}
                    placeholder="Rechargé au café ☕"
                    data-testid="battery-text"
                    onChange={(event) => setB({ text: event.target.value })}
                  />
                )}
              </Field>
            </div>
          </SettingsGroup>

          <SettingsGroup title="Wi-Fi" testId="menubar-wifi-group">
            <SettingsRow label="Afficher le Wi-Fi">
              <Switch
                label="Afficher le Wi-Fi"
                checked={draft.wifi.enabled}
                onChange={(enabled) => setW({ enabled })}
              />
            </SettingsRow>
            <div className="p-3.5">
              <Field label="Nom du réseau">
                {(field) => (
                  <Input
                    {...field}
                    value={draft.wifi.title}
                    maxLength={40}
                    data-testid="wifi-title"
                    onChange={(event) => setW({ title: event.target.value })}
                  />
                )}
              </Field>
            </div>
          </SettingsGroup>

          <div className="mb-2 flex items-end justify-between">
            <h2 className="px-1 text-[13px] font-semibold text-white/85">
              Connexions ({connections.length}/{MAX_CONNECTIONS})
            </h2>
            <Button
              size="sm"
              icon={<Plus size={13} />}
              disabled={connections.length >= MAX_CONNECTIONS}
              onClick={() => setEditing("new")}
              data-testid="connection-new"
            >
              Nouvelle connexion
            </Button>
          </div>
          {list.loading && list.items.length === 0 && <LoadingState />}
          {list.error && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
          {editing === "new" && (
            <SettingsGroup>
              <ConnectionForm
                initial={EMPTY}
                busy={list.busy}
                errors={list.errors}
                onCancel={() => setEditing(null)}
                onSubmit={async (input) => {
                  if (await list.run(() => createConnection(input), "Connexion ajoutée")) setEditing(null);
                }}
              />
            </SettingsGroup>
          )}
          <SettingsGroup
            testId="connections-list"
            footer="Saisie manuelle uniquement (aucune intégration LinkedIn). Listées dans le menu Wi-Fi sous « Autres réseaux » ; un clic ouvre le profil dans un nouvel onglet."
          >
            {connections.length === 0 && !list.loading && (
              <p className="px-3.5 py-3 text-[12.5px] text-white/60">Aucune connexion.</p>
            )}
            {connections.map((c, index) =>
              editing === c.id ? (
                <ConnectionForm
                  key={c.id}
                  initial={c}
                  busy={list.busy}
                  errors={list.errors}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (input) => {
                    if (await list.run(() => updateConnection(c.id, input), "Connexion enregistrée")) setEditing(null);
                  }}
                />
              ) : (
                <SettingsRow
                  key={c.id}
                  label={
                    <span className="flex items-center gap-2.5" data-testid="connection-row">
                      <ConnectionAvatar connection={c} size={28} />
                      <span className="min-w-0">
                        <span className="block truncate [unicode-bidi:isolate]">
                          {c.firstName} {c.lastName}
                        </span>
                        {c.role && (
                          <span className="block truncate text-[11.5px] text-white/55 [unicode-bidi:isolate]">
                            {c.role}
                          </span>
                        )}
                      </span>
                    </span>
                  }
                >
                  <span className="text-white/60">
                    <SignalBars signal={c.signal} />
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<ArrowUp size={12} />}
                    aria-label="Monter"
                    disabled={index === 0 || list.busy}
                    onClick={() => move(index, -1)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<ArrowDown size={12} />}
                    aria-label="Descendre"
                    disabled={index === connections.length - 1 || list.busy}
                    onClick={() => move(index, 1)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Pencil size={12} />}
                    aria-label={`Modifier ${c.firstName} ${c.lastName}`}
                    onClick={() => setEditing(c.id)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={12} />}
                    aria-label={`Supprimer ${c.firstName} ${c.lastName}`}
                    disabled={list.busy}
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: `Supprimer ${c.firstName} ${c.lastName} ?`,
                          confirmLabel: "Supprimer",
                          danger: true,
                        })
                      )
                        await list.run(() => deleteConnection(c.id), "Connexion supprimée");
                    }}
                  />
                </SettingsRow>
              ),
            )}
          </SettingsGroup>
        </div>
      </div>
    </AppScroll>
  );
}
