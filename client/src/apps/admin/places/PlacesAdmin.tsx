import { useState } from "react";
import { ArrowDown, ArrowUp, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { createPlace, deletePlace, PLACES_ADMIN_PATH, reorderPlaces, updatePlace, type PlaceInput } from "@/api/v111";
import { CATEGORY_LABELS, type Place, type PlaceCategory } from "@/apps/maps/geo";
import { MapPicker } from "@/apps/maps/MapPicker";
import { PLACE_ICONS, placeIcon } from "@/apps/maps/placeIcons";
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
import { ImageField } from "../ImageField";
import { SectionHeader } from "../SectionHeader";
import { useAdminList } from "../useAdminList";

const MAX_PLACES = 200;
const DEFAULT_ICON: Record<PlaceCategory, string> = {
  home: "house",
  work: "briefcase",
  experience: "building-2",
  education: "graduation-cap",
  other: "map-pin",
};
const PRECISION_LABELS: Record<Place["precision"], string> = {
  exact: "Exacte",
  street: "Rue (~100 m)",
  city: "Ville (~10 km)",
  region: "Région",
};

const EMPTY: PlaceInput = {
  title: "",
  category: "other",
  icon: "map-pin",
  color: "#FF9500",
  description: "",
  url: null,
  imageUrl: null,
  published: false,
  lat: 45.764,
  lng: 4.8357,
  precision: "exact",
};

const toInput = (place: Place): PlaceInput => ({
  title: place.title,
  category: place.category,
  icon: place.icon,
  color: place.color,
  description: place.description,
  url: place.url,
  imageUrl: place.imageUrl,
  published: place.published,
  lat: place.lat,
  lng: place.lng,
  precision: place.precision,
});

function PlaceForm({
  initial,
  busy,
  errors,
  onCancel,
  onSubmit,
}: {
  initial: PlaceInput;
  busy: boolean;
  errors: Record<string, string>;
  onCancel: () => void;
  onSubmit: (input: PlaceInput) => void;
}) {
  const [draft, setDraft] = useState<PlaceInput>(initial);
  const set = (patch: Partial<PlaceInput>) => setDraft((d) => ({ ...d, ...patch }));
  const urlInvalid = !!draft.url && !/^https:\/\//.test(draft.url);
  return (
    <form
      className="grid gap-3 p-3.5 sm:grid-cols-2"
      data-testid="place-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!urlInvalid) onSubmit({ ...draft, title: draft.title.trim(), description: draft.description.trim() });
      }}
    >
      <Field label="Titre" error={errors.title}>
        {(field) => (
          <>
            <Input
              {...field}
              value={draft.title}
              maxLength={80}
              required
              data-testid="place-title"
              onChange={(e) => set({ title: e.target.value })}
            />
          </>
        )}
      </Field>
      <Field label="Catégorie" error={errors.category}>
        {(field) => (
          <>
            <Select
              {...field}
              value={draft.category}
              data-testid="place-category"
              onChange={(e) => {
                const category = e.target.value as PlaceCategory;
                set({
                  category,
                  icon: draft.icon === DEFAULT_ICON[draft.category] ? DEFAULT_ICON[category] : draft.icon,
                });
              }}
            >
              {(Object.keys(CATEGORY_LABELS) as PlaceCategory[]).map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </>
        )}
      </Field>
      <Field label="Icône" error={errors.icon}>
        {(field) => (
          <>
            <Select
              {...field}
              value={draft.icon}
              data-testid="place-icon"
              onChange={(e) => set({ icon: e.target.value })}
            >
              {Object.keys(PLACE_ICONS).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </Select>
          </>
        )}
      </Field>
      <Field label="Couleur" error={errors.color}>
        {(field) => (
          <>
            <Input
              {...field}
              type="color"
              value={draft.color}
              data-testid="place-color"
              onChange={(e) => set({ color: e.target.value.toUpperCase() })}
              className="h-8 w-16 p-0.5"
            />
          </>
        )}
      </Field>
      <Field label="Description (texte brut)" error={errors.description} className="sm:col-span-2">
        {(field) => (
          <>
            <Textarea
              {...field}
              rows={3}
              value={draft.description}
              maxLength={2000}
              data-testid="place-description"
              onChange={(e) => set({ description: e.target.value })}
            />
          </>
        )}
      </Field>
      <Field
        label="Lien (https://, facultatif)"
        error={urlInvalid ? "Adresse https:// attendue." : errors.url}
        className="sm:col-span-2"
      >
        {(field) => (
          <>
            <Input
              {...field}
              type="url"
              value={draft.url ?? ""}
              maxLength={500}
              data-testid="place-url"
              onChange={(e) => set({ url: e.target.value.trim() || null })}
            />
          </>
        )}
      </Field>
      <div className="sm:col-span-2">
        <ImageField
          label="Image (facultative)"
          value={draft.imageUrl ?? ""}
          onChange={(imageUrl) => set({ imageUrl: imageUrl || null })}
          error={errors.imageUrl}
          testId="place-image"
        />
      </div>
      <div className="sm:col-span-2" data-testid="place-map">
        <MapPicker
          value={{ lat: draft.lat, lng: draft.lng }}
          onChange={({ lat, lng }) => set({ lat, lng })}
          label="Emplacement du repère"
        />
      </div>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <span className="text-[12.5px] font-medium text-white/70">Précision publique</span>
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            label="Précision publique"
            value={draft.precision}
            onChange={(precision) => set({ precision })}
            options={(Object.keys(PRECISION_LABELS) as Place["precision"][]).map((value) => ({
              value,
              label: PRECISION_LABELS[value],
              testId: `place-precision-${value}`,
            }))}
          />
          {/* Aide discrète (révision utilisateur v1.11) : pas d'avertissement permanent. */}
          <span className="text-[11.5px] text-white/55" data-testid="place-precision-hint">
            Arrondir masque l'emplacement exact au public.
          </span>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
        <Switch
          label="Publié"
          showLabel
          checked={draft.published}
          onChange={(published) => set({ published })}
          data-testid="place-published"
        />
        <div className="flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Annuler
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={busy || !draft.title.trim() || urlInvalid}
            data-testid="place-save"
          >
            Enregistrer
          </Button>
        </div>
      </div>
    </form>
  );
}

/** Admin > Plans (F65) : repères de l'app Plans (précision exacte par défaut, arrondi public au choix). */
export function PlacesAdmin() {
  const { items, loading, error, refetch, run, busy, errors } = useAdminList<Place>(PLACES_ADMIN_PATH);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const places = [...items].sort((a, b) => a.order - b.order || a.id - b.id);

  const move = (index: number, step: number) => {
    const ids = places.map((p) => p.id);
    const target = index + step;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void run(() => reorderPlaces(ids));
  };

  return (
    <AppScroll>
      <div className="mx-auto max-w-[760px] pb-12" data-testid="places-admin">
        <SectionHeader
          title="Plans"
          subtitle="Repères affichés dans l'app Plans."
          actions={
            <Button
              size="sm"
              variant="primary"
              icon={<Plus size={13} />}
              disabled={places.length >= MAX_PLACES}
              onClick={() => setEditing("new")}
              data-testid="place-new"
            >
              Nouveau repère
            </Button>
          }
        />
        <div className="px-6">
          {editing === "new" && (
            <SettingsGroup title="Nouveau repère">
              <PlaceForm
                initial={EMPTY}
                busy={busy}
                errors={errors}
                onCancel={() => setEditing(null)}
                onSubmit={async (input) => {
                  if (await run(() => createPlace(input), "Repère ajouté")) setEditing(null);
                }}
              />
            </SettingsGroup>
          )}
          {loading && items.length === 0 && <LoadingState />}
          {error && <ErrorState error={error} onRetry={() => void refetch()} />}
          <SettingsGroup title={`Repères (${places.length}/${MAX_PLACES})`} testId="places-list">
            {places.length === 0 && !loading && (
              <p className="px-3.5 py-3 text-[12.5px] text-white/60">Aucun repère.</p>
            )}
            {places.map((place, index) => {
              if (editing === place.id) {
                const input = toInput(place);
                return (
                  <PlaceForm
                    key={place.id}
                    initial={input}
                    busy={busy}
                    errors={errors}
                    onCancel={() => setEditing(null)}
                    onSubmit={async (next) => {
                      if (await run(() => updatePlace(place.id, next), "Repère enregistré")) setEditing(null);
                    }}
                  />
                );
              }
              const Icon = placeIcon(place.icon, place.category) ?? MapPin;
              return (
                <SettingsRow
                  key={place.id}
                  label={
                    <span className="flex items-center gap-2" data-testid="place-row">
                      <span
                        className="grid h-6 w-6 place-items-center rounded-full text-white"
                        style={{ background: place.color }}
                      >
                        <Icon size={12} aria-hidden="true" />
                      </span>
                      {place.title}
                    </span>
                  }
                  description={`${CATEGORY_LABELS[place.category]} · ${PRECISION_LABELS[place.precision]} · ${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`}
                >
                  <Switch
                    label={`Publier ${place.title}`}
                    checked={place.published}
                    disabled={busy}
                    onChange={(published) => void run(() => updatePlace(place.id, { published }))}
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
                    disabled={busy || index === places.length - 1}
                    onClick={() => move(index, 1)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Pencil size={12} />}
                    aria-label={`Modifier ${place.title}`}
                    onClick={() => setEditing(place.id)}
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={12} />}
                    aria-label={`Supprimer ${place.title}`}
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await confirmDialog({
                          title: `Supprimer « ${place.title} » ?`,
                          confirmLabel: "Supprimer",
                          danger: true,
                        })
                      )
                        await run(() => deletePlace(place.id), "Repère supprimé");
                    }}
                  />
                </SettingsRow>
              );
            })}
          </SettingsGroup>
        </div>
      </div>
    </AppScroll>
  );
}
