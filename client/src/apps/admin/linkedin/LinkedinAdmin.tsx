import { useState } from "react";
import { ExternalLink, RotateCcw } from "lucide-react";
import { updateSettings } from "@/api/settings";
import type { LinkedinEducation, LinkedinExperience, LinkedinProfile, LinkedinRecommendation } from "@/api/types";
import { Button, Field, Input, Switch, Textarea } from "@/components/ui";
import { DEFAULT_LINKEDIN, linkedinUrl } from "@/content/linkedin";
import { toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";
import { useWindowsStore } from "@/store/windows";
import { ImageField } from "../ImageField";
import { SectionHeader } from "../SectionHeader";
import { ListEditor } from "./ListEditor";

const VANITY = /^[a-z0-9-]{3,100}$/;
const nullable = (value: string | null) => (value?.trim() ? value.trim() : null);

/** Brouillon → corps du PATCH (API §6 bis v1.9) : textes nettoyés, champs facultatifs vides → null. */
function toPatch(draft: LinkedinProfile): LinkedinProfile {
  return {
    ...draft,
    vanity: draft.vanity.trim().toLowerCase(),
    name: draft.name.trim(),
    headline: draft.headline.trim(),
    location: nullable(draft.location),
    connections: nullable(draft.connections),
    about: draft.about.trim(),
    bannerUrl: nullable(draft.bannerUrl),
    photoUrl: nullable(draft.photoUrl),
    experiences: draft.experiences.map((e) => ({
      title: e.title.trim(),
      company: e.company.trim(),
      location: nullable(e.location),
      start: e.start.trim(),
      end: nullable(e.end),
      description: e.description.trim(),
    })),
    education: draft.education.map((e) => ({
      school: e.school.trim(),
      degree: e.degree.trim(),
      start: nullable(e.start),
      end: nullable(e.end),
      description: e.description.trim(),
    })),
    skills: draft.skills.map((s) => s.trim()).filter(Boolean),
    recommendations: draft.recommendations.map((r) => ({
      author: r.author.trim(),
      role: r.role.trim(),
      text: r.text.trim(),
    })),
  };
}

/** Première erreur bloquante (mêmes bornes que le serveur), ou null. */
function validate(profile: LinkedinProfile): string | null {
  if (!VANITY.test(profile.vanity)) return "Identifiant : 3 à 100 caractères a-z, 0-9 ou tiret.";
  if (!profile.name) return "Le nom est obligatoire.";
  if (!profile.headline) return "Le titre est obligatoire.";
  if (profile.experiences.some((e) => !e.title || !e.company || !e.start))
    return "Chaque expérience demande un poste, une entreprise et une date de début.";
  if (profile.education.some((e) => !e.school)) return "Chaque formation demande un établissement.";
  if (profile.recommendations.some((r) => !r.author || !r.text))
    return "Chaque recommandation demande un auteur et un texte.";
  return null;
}

function TwoCols({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 @[640px]:grid-cols-2">{children}</div>;
}

/** Admin > LinkedIn (F45) : contenu de la page LinkedIn de Safari. */
export function LinkedinAdmin() {
  const saved = useSettingsStore((s) => s.settings.linkedin);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const open = useWindowsStore((s) => s.open);
  const [draft, setDraft] = useState<LinkedinProfile>(saved);
  const [base, setBase] = useState(saved);
  const [saving, setSaving] = useState(false);
  if (base !== saved) {
    setBase(saved);
    setDraft(saved);
  }

  const patch = toPatch(draft);
  const dirty = JSON.stringify(patch) !== JSON.stringify(saved);
  const problem = validate(patch);
  const set = <K extends keyof LinkedinProfile>(key: K, value: LinkedinProfile[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  const save = async () => {
    if (problem) return;
    setSaving(true);
    try {
      setSettings(await updateSettings({ linkedin: patch }));
      toast.success("Page LinkedIn enregistrée");
    } catch (err) {
      const error = toApiError(err);
      toast.error("Enregistrement impossible", error.details?.[0]?.message ?? error.message);
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    const ok = await confirmDialog({
      title: "Reprendre le contenu du CV ?",
      message: "Le brouillon est remplacé par les valeurs par défaut (rien n'est enregistré avant « Enregistrer »).",
      confirmLabel: "Remplacer",
    });
    if (ok) setDraft(DEFAULT_LINKEDIN);
  };

  return (
    <div className="flex h-full flex-col" data-testid="admin-section-linkedin">
      <SectionHeader
        title="LinkedIn"
        subtitle="Page profil affichée dans Safari (« Aperçu du profil — contenu fourni par Ressane »)."
        actions={
          <>
            <Button
              size="sm"
              icon={<ExternalLink size={13} />}
              onClick={() => open("safari", [encodeURIComponent(linkedinUrl(saved.vanity))])}
            >
              Voir la page
            </Button>
            <Button size="sm" icon={<RotateCcw size={13} />} onClick={() => void reset()}>
              Valeurs du CV
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!dirty || problem !== null}
              loading={saving}
              onClick={() => void save()}
              data-testid="linkedin-save"
            >
              Enregistrer
            </Button>
          </>
        }
      />
      <div className="@container min-h-0 flex-1 overflow-y-auto px-6 pb-8">
        {dirty && problem && (
          <p role="alert" className="mb-3 text-[12.5px] text-[#ff8a84]" data-testid="linkedin-error">
            {problem}
          </p>
        )}
        <div className="flex flex-col gap-3 rounded-[10px] bg-white/[0.04] p-4 hairline">
          <TwoCols>
            <Field label="Nom">
              {(p) => <Input {...p} value={draft.name} maxLength={100} onChange={(e) => set("name", e.target.value)} />}
            </Field>
            <Field label="Identifiant du profil (linkedin.com/in/…)" hint={linkedinUrl(patch.vanity || "…")}>
              {(p) => (
                <Input {...p} value={draft.vanity} maxLength={100} onChange={(e) => set("vanity", e.target.value)} />
              )}
            </Field>
          </TwoCols>
          <Field label="Titre">
            {(p) => (
              <Input {...p} value={draft.headline} maxLength={220} onChange={(e) => set("headline", e.target.value)} />
            )}
          </Field>
          <TwoCols>
            <Field label="Lieu">
              {(p) => (
                <Input
                  {...p}
                  value={draft.location ?? ""}
                  maxLength={100}
                  onChange={(e) => set("location", e.target.value)}
                />
              )}
            </Field>
            <Field label="Relations (texte affiché, ex. 500+)">
              {(p) => (
                <Input
                  {...p}
                  value={draft.connections ?? ""}
                  maxLength={20}
                  onChange={(e) => set("connections", e.target.value)}
                />
              )}
            </Field>
          </TwoCols>
          <Field label="Infos" hint={`${draft.about.length} / 2600`}>
            {(p) => (
              <Textarea
                {...p}
                rows={5}
                value={draft.about}
                maxLength={2600}
                onChange={(e) => set("about", e.target.value)}
              />
            )}
          </Field>
          <TwoCols>
            <ImageField
              label="Bannière (4:1, sinon dégradé)"
              value={draft.bannerUrl ?? ""}
              onChange={(url) => set("bannerUrl", url)}
              testId="linkedin-banner"
            />
            <ImageField
              label="Photo (vide = photo de profil du site)"
              value={draft.photoUrl ?? ""}
              onChange={(url) => set("photoUrl", url)}
              testId="linkedin-photo"
            />
          </TwoCols>
          <Switch
            checked={draft.showBadge}
            onChange={(value) => set("showBadge", value)}
            label="Afficher le badge LinkedIn officiel (chargé au clic du visiteur)"
            showLabel
          />
        </div>

        <ListEditor<LinkedinExperience>
          title="Expérience"
          testId="linkedin-experiences"
          items={draft.experiences}
          max={30}
          onChange={(items) => set("experiences", items)}
          create={() => ({ title: "", company: "", location: null, start: "", end: null, description: "" })}
          itemLabel={(e, i) => e.title || e.company || `Expérience ${i + 1}`}
          renderItem={(e, update) => (
            <div className="flex flex-col gap-2">
              <TwoCols>
                <Field label="Poste">
                  {(p) => (
                    <Input
                      {...p}
                      value={e.title}
                      maxLength={100}
                      onChange={(ev) => update({ title: ev.target.value })}
                    />
                  )}
                </Field>
                <Field label="Entreprise">
                  {(p) => (
                    <Input
                      {...p}
                      value={e.company}
                      maxLength={100}
                      onChange={(ev) => update({ company: ev.target.value })}
                    />
                  )}
                </Field>
                <Field label="Début">
                  {(p) => (
                    <Input
                      {...p}
                      value={e.start}
                      maxLength={20}
                      onChange={(ev) => update({ start: ev.target.value })}
                    />
                  )}
                </Field>
                <Field label="Fin (vide = aujourd'hui)">
                  {(p) => (
                    <Input
                      {...p}
                      value={e.end ?? ""}
                      maxLength={20}
                      onChange={(ev) => update({ end: ev.target.value })}
                    />
                  )}
                </Field>
              </TwoCols>
              <Field label="Lieu">
                {(p) => (
                  <Input
                    {...p}
                    value={e.location ?? ""}
                    maxLength={100}
                    onChange={(ev) => update({ location: ev.target.value })}
                  />
                )}
              </Field>
              <Field label="Description">
                {(p) => (
                  <Textarea
                    {...p}
                    rows={3}
                    value={e.description}
                    maxLength={2000}
                    onChange={(ev) => update({ description: ev.target.value })}
                  />
                )}
              </Field>
            </div>
          )}
        />

        <ListEditor<LinkedinEducation>
          title="Formation"
          testId="linkedin-education"
          items={draft.education}
          max={20}
          onChange={(items) => set("education", items)}
          create={() => ({ school: "", degree: "", start: null, end: null, description: "" })}
          itemLabel={(e, i) => e.school || `Formation ${i + 1}`}
          renderItem={(e, update) => (
            <div className="flex flex-col gap-2">
              <TwoCols>
                <Field label="Établissement">
                  {(p) => (
                    <Input
                      {...p}
                      value={e.school}
                      maxLength={150}
                      onChange={(ev) => update({ school: ev.target.value })}
                    />
                  )}
                </Field>
                <Field label="Diplôme">
                  {(p) => (
                    <Input
                      {...p}
                      value={e.degree}
                      maxLength={150}
                      onChange={(ev) => update({ degree: ev.target.value })}
                    />
                  )}
                </Field>
                <Field label="Début">
                  {(p) => (
                    <Input
                      {...p}
                      value={e.start ?? ""}
                      maxLength={20}
                      onChange={(ev) => update({ start: ev.target.value })}
                    />
                  )}
                </Field>
                <Field label="Fin">
                  {(p) => (
                    <Input
                      {...p}
                      value={e.end ?? ""}
                      maxLength={20}
                      onChange={(ev) => update({ end: ev.target.value })}
                    />
                  )}
                </Field>
              </TwoCols>
              <Field label="Description">
                {(p) => (
                  <Textarea
                    {...p}
                    rows={2}
                    value={e.description}
                    maxLength={2000}
                    onChange={(ev) => update({ description: ev.target.value })}
                  />
                )}
              </Field>
            </div>
          )}
        />

        <ListEditor<{ value: string }>
          title="Compétences"
          testId="linkedin-skills"
          items={draft.skills.map((value) => ({ value }))}
          max={50}
          onChange={(items) =>
            set(
              "skills",
              items.map((item) => item.value),
            )
          }
          create={() => ({ value: "" })}
          itemLabel={(s, i) => s.value || `Compétence ${i + 1}`}
          renderItem={(s, update) => (
            <Input
              aria-label="Compétence"
              value={s.value}
              maxLength={80}
              onChange={(ev) => update({ value: ev.target.value })}
            />
          )}
        />

        <ListEditor<LinkedinRecommendation>
          title="Recommandations"
          testId="linkedin-recommendations"
          items={draft.recommendations}
          max={20}
          onChange={(items) => set("recommendations", items)}
          create={() => ({ author: "", role: "", text: "" })}
          itemLabel={(r, i) => r.author || `Recommandation ${i + 1}`}
          renderItem={(r, update) => (
            <div className="flex flex-col gap-2">
              <TwoCols>
                <Field label="Auteur">
                  {(p) => (
                    <Input
                      {...p}
                      value={r.author}
                      maxLength={100}
                      onChange={(ev) => update({ author: ev.target.value })}
                    />
                  )}
                </Field>
                <Field label="Fonction">
                  {(p) => (
                    <Input {...p} value={r.role} maxLength={150} onChange={(ev) => update({ role: ev.target.value })} />
                  )}
                </Field>
              </TwoCols>
              <Field label="Texte">
                {(p) => (
                  <Textarea
                    {...p}
                    rows={3}
                    value={r.text}
                    maxLength={3000}
                    onChange={(ev) => update({ text: ev.target.value })}
                  />
                )}
              </Field>
            </div>
          )}
        />
      </div>
    </div>
  );
}
