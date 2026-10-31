import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2 } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { Stars } from "./Stars";
import { RELATION_LABELS, isLinkedinUrl, sendRecommendation, type Relation } from "./recommendations";

const RELATIONS = Object.keys(RELATION_LABELS) as Relation[];
const TEXT_MIN = 50;
const TEXT_MAX = 2000;

const schema = z.object({
  name: z.string().trim().min(2, "2 caractères minimum.").max(80, "80 caractères maximum."),
  role: z.string().trim().min(2, "2 caractères minimum.").max(120, "120 caractères maximum."),
  relation: z.enum(["colleague", "manager", "client", "trainer", "other"]),
  text: z
    .string()
    .trim()
    .min(TEXT_MIN, `${TEXT_MIN} caractères minimum.`)
    .max(TEXT_MAX, `${TEXT_MAX} caractères maximum.`),
  rating: z.number().int().min(1, "Choisissez une note de 1 à 5 étoiles.").max(5),
  linkedinUrl: z
    .string()
    .trim()
    .max(300, "300 caractères maximum.")
    .refine((v) => v === "" || isLinkedinUrl(v), "Adresse https://www.linkedin.com/… attendue."),
  email: z
    .string()
    .trim()
    .max(254, "254 caractères maximum.")
    .refine((v) => v === "" || z.email().safeParse(v).success, "Adresse e-mail invalide."),
  publishConsent: z.boolean().refine((v) => v, "Votre accord est nécessaire pour publier la recommandation."),
  website: z.string(),
});
type FormValues = z.infer<typeof schema>;
type FieldName = Exclude<keyof FormValues, "website">;
const FIELDS: FieldName[] = ["name", "role", "relation", "rating", "text", "linkedinUrl", "email", "publishConsent"];

/** Formulaire « Recommander Ressane » : jamais enregistré par le replay (`data-rr-block`). */
export function RecommendForm({ onCancel }: { onCancel: () => void }) {
  const [sent, setSent] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    mode: "onTouched",
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      role: "",
      relation: "colleague",
      text: "",
      rating: 0,
      linkedinUrl: "",
      email: "",
      publishConsent: false,
      website: "",
    },
  });
  const textLength = useWatch({ control, name: "text" }).trim().length;

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const { message } = await sendRecommendation({
        name: values.name,
        role: values.role,
        relation: values.relation,
        text: values.text,
        rating: values.rating,
        linkedinUrl: values.linkedinUrl || undefined,
        email: values.email || undefined,
        publishConsent: true,
        website: values.website,
      });
      setSent(message);
    } catch (err) {
      const error = toApiError(err);
      if (error.code === "VALIDATION_ERROR" && error.details?.length) {
        let mapped = false;
        for (const detail of error.details) {
          const field = detail.path.split(".")[0] as FieldName;
          if (FIELDS.includes(field)) {
            setError(field, { message: detail.message }, { shouldFocus: !mapped });
            mapped = true;
          }
        }
        if (mapped) return;
      }
      setFormError(error.status === 404 ? "Les recommandations sont fermées pour le moment." : error.message);
    }
  });

  if (sent) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center" data-testid="notes-sent">
        <CheckCircle2 size={40} className="text-[#30d158]" aria-hidden="true" />
        <p role="status" className="max-w-sm text-[14px] leading-relaxed text-white/85">
          {sent}
        </p>
        <Button onClick={onCancel} className="cursor-pointer">
          Retour aux notes
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      data-rr-block
      data-testid="notes-form"
      aria-labelledby="notes-form-title"
      className="mx-auto flex max-w-xl flex-col gap-4 px-6 pt-5 pb-8"
    >
      <div>
        <h2 id="notes-form-title" className="text-[22px] font-bold tracking-tight text-white">
          Recommander Ressane
        </h2>
        <p className="mt-1 text-[12.5px] text-white/65">
          Votre recommandation sera publiée après validation par Ressane. Votre e-mail n'est jamais publié.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom" error={errors.name?.message}>
          {(props) => (
            <Input {...props} autoComplete="name" maxLength={80} {...register("name")} data-testid="notes-name" />
          )}
        </Field>
        <Field label="Poste / entreprise" error={errors.role?.message}>
          {(props) => (
            <Input
              {...props}
              autoComplete="organization-title"
              maxLength={120}
              {...register("role")}
              data-testid="notes-role"
            />
          )}
        </Field>
      </div>
      <Field label="Relation" error={errors.relation?.message}>
        {(props) => (
          <Select {...props} {...register("relation")} className="cursor-pointer" data-testid="notes-relation">
            {RELATIONS.map((relation) => (
              <option key={relation} value={relation}>
                {RELATION_LABELS[relation]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Note" error={errors.rating?.message}>
        {() => (
          <Controller
            control={control}
            name="rating"
            render={({ field }) => <Stars value={field.value || null} onChange={field.onChange} size={22} />}
          />
        )}
      </Field>
      <Field
        label="Recommandation"
        error={errors.text?.message}
        hint={`Texte brut, ${TEXT_MIN} à ${TEXT_MAX} caractères.`}
      >
        {(props) => (
          <div className="relative">
            <Textarea {...props} rows={7} maxLength={TEXT_MAX} {...register("text")} data-testid="notes-text" />
            <span
              className={`pointer-events-none absolute right-2.5 bottom-2 text-[11px] tabular-nums ${textLength < TEXT_MIN ? "text-white/60" : "text-[#30d158] [[data-theme=light]_&]:text-[#146c2e]"}`}
              aria-live="polite"
              data-testid="notes-counter"
            >
              {textLength} / {TEXT_MAX}
            </span>
          </div>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Profil LinkedIn (facultatif)" error={errors.linkedinUrl?.message}>
          {(props) => (
            <Input
              {...props}
              type="url"
              inputMode="url"
              placeholder="https://www.linkedin.com/in/…"
              {...register("linkedinUrl")}
              data-testid="notes-linkedin"
            />
          )}
        </Field>
        <Field label="E-mail (facultatif, jamais publié)" error={errors.email?.message}>
          {(props) => (
            <Input {...props} type="email" autoComplete="email" {...register("email")} data-testid="notes-email" />
          )}
        </Field>
      </div>
      <div className="flex flex-col gap-1">
        <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug text-white/85">
          <input
            type="checkbox"
            {...register("publishConsent")}
            aria-invalid={errors.publishConsent ? true : undefined}
            aria-describedby={errors.publishConsent ? "notes-consent-error" : undefined}
            className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[var(--accent)]"
            data-testid="notes-consent"
          />
          J'accepte que mon nom, mon poste et ce texte soient publiés sur ce portfolio après validation
        </label>
        {errors.publishConsent && (
          <p id="notes-consent-error" role="alert" className="pl-6.5 text-[12px] text-[#ff8a84]">
            {errors.publishConsent.message}
          </p>
        )}
      </div>
      {/* Pot de miel : hors écran, ignoré par les humains et les lecteurs d'écran. */}
      <div className="hp-field" aria-hidden="true">
        <label htmlFor="notes-website">Site web</label>
        <input id="notes-website" type="text" tabIndex={-1} autoComplete="off" {...register("website")} />
      </div>
      {formError && (
        <p role="alert" className="rounded-[8px] bg-[#ff453a]/15 px-3 py-2 text-[12.5px] text-[#ffb4ae]">
          {formError}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" onClick={onCancel} className="cursor-pointer">
          Annuler
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={isSubmitting}
          className="cursor-pointer"
          data-testid="notes-submit"
        >
          {isSubmitting ? "Envoi…" : "Envoyer"}
        </Button>
      </div>
    </form>
  );
}
