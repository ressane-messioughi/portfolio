import { useState } from "react";
import type { SkullSettingsV111, SkullZoneSettings } from "@/api/types";
import { DEFAULT_SKULL, ZONE_ORDER } from "@/apps/skull/content";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup } from "../../shared/SettingsGroup";
import { SectionHeader } from "../SectionHeader";
import { useSettingsSave } from "../useSettingsSave";

const ZONE_LABELS: Record<SkullZoneSettings["id"], string> = {
  shoulder: "Épaule",
  arm: "Bras",
  elbow: "Coude",
  forearm: "Avant-bras",
  wrist: "Poignet",
  carpals: "Carpe",
  metacarpals: "Métacarpe",
  fingers: "Doigts",
};

const toCount = (value: string): number | null => {
  if (value.trim() === "") return null;
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
};

/** Toutes les zones, dans l'ordre anatomique, complétées par les défauts (CONTENT §15). */
function withAllZones(value: SkullSettingsV111): SkullSettingsV111 {
  return {
    ...value,
    zones: ZONE_ORDER.map(
      (id) =>
        value.zones.find((z) => z.id === id) ??
        DEFAULT_SKULL.zones.find((z) => z.id === id) ?? {
          id,
          label: ZONE_LABELS[id],
          text: "",
          bones: null,
          muscles: null,
          fibonacci: "",
        },
    ),
  };
}

/** Admin > Bras et main (F65) : titre, introduction, avertissement et textes des 8 zones de l'app Skull. */
export function SkullAdmin() {
  const { settings, save, saving, errors } = useSettingsSave();
  const current = withAllZones({ ...DEFAULT_SKULL, ...settings.skull });
  const [draft, setDraft] = useState(current);
  const dirty = JSON.stringify(draft) !== JSON.stringify(current);
  const setZone = (id: SkullZoneSettings["id"], patch: Partial<SkullZoneSettings>) =>
    setDraft({ ...draft, zones: draft.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)) });

  return (
    <AppScroll>
      <form
        className="mx-auto max-w-[760px] pb-12"
        data-testid="skull-admin"
        onSubmit={(event) => {
          event.preventDefault();
          void save({ skull: draft }, "Bras et main enregistré");
        }}
      >
        <SectionHeader
          title="Bras et main"
          subtitle="Textes de l'app 3D. Chiffres pédagogiques, à garder approximatifs."
          actions={
            <Button type="submit" size="sm" variant="primary" disabled={saving || !dirty} data-testid="skull-save">
              Enregistrer
            </Button>
          }
        />
        <div className="px-6">
          <SettingsGroup title="Présentation">
            <div className="grid gap-3 p-3.5">
              <Field label="Titre" error={errors["skull.title"]}>
                {(field) => (
                  <>
                    <Input
                      {...field}
                      value={draft.title}
                      maxLength={80}
                      required
                      data-testid="skull-title"
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    />
                  </>
                )}
              </Field>
              <Field label="Introduction" error={errors["skull.intro"]}>
                {(field) => (
                  <>
                    <Textarea
                      {...field}
                      rows={3}
                      value={draft.intro}
                      maxLength={2000}
                      data-testid="skull-intro"
                      onChange={(e) => setDraft({ ...draft, intro: e.target.value })}
                    />
                  </>
                )}
              </Field>
              <Field label="Avertissement" error={errors["skull.disclaimer"]}>
                {(field) => (
                  <>
                    <Input
                      {...field}
                      value={draft.disclaimer}
                      maxLength={200}
                      required
                      data-testid="skull-disclaimer"
                      onChange={(e) => setDraft({ ...draft, disclaimer: e.target.value })}
                    />
                  </>
                )}
              </Field>
            </div>
          </SettingsGroup>
          {draft.zones.map((zone, i) => (
            <SettingsGroup key={zone.id} title={ZONE_LABELS[zone.id]} testId={`skull-zone-${zone.id}`}>
              <div className="grid gap-3 p-3.5 sm:grid-cols-4">
                <Field label="Libellé" error={errors[`skull.zones.${i}.label`]} className="sm:col-span-2">
                  {(field) => (
                    <>
                      <Input
                        {...field}
                        value={zone.label}
                        maxLength={40}
                        required
                        onChange={(e) => setZone(zone.id, { label: e.target.value })}
                      />
                    </>
                  )}
                </Field>
                <Field label="Os" error={errors[`skull.zones.${i}.bones`]}>
                  {(field) => (
                    <>
                      <Input
                        {...field}
                        type="number"
                        min={0}
                        max={100}
                        value={zone.bones ?? ""}
                        onChange={(e) => setZone(zone.id, { bones: toCount(e.target.value) })}
                      />
                    </>
                  )}
                </Field>
                <Field label="Muscles" error={errors[`skull.zones.${i}.muscles`]}>
                  {(field) => (
                    <>
                      <Input
                        {...field}
                        type="number"
                        min={0}
                        max={100}
                        value={zone.muscles ?? ""}
                        onChange={(e) => setZone(zone.id, { muscles: toCount(e.target.value) })}
                      />
                    </>
                  )}
                </Field>
                <Field label="Fibonacci" error={errors[`skull.zones.${i}.fibonacci`]} className="sm:col-span-4">
                  {(field) => (
                    <>
                      <Input
                        {...field}
                        value={zone.fibonacci}
                        maxLength={200}
                        onChange={(e) => setZone(zone.id, { fibonacci: e.target.value })}
                      />
                    </>
                  )}
                </Field>
                <Field label="Texte" error={errors[`skull.zones.${i}.text`]} className="sm:col-span-4">
                  {(field) => (
                    <>
                      <Textarea
                        {...field}
                        rows={2}
                        value={zone.text}
                        maxLength={2000}
                        onChange={(e) => setZone(zone.id, { text: e.target.value })}
                      />
                    </>
                  )}
                </Field>
              </div>
            </SettingsGroup>
          ))}
        </div>
      </form>
    </AppScroll>
  );
}
