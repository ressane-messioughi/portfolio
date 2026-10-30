import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Save, Trash2 } from "lucide-react";
import { createProspect, deleteProspect, updateProspect } from "@/api/prospects";
import { PROSPECT_SOURCES, PROSPECT_STATUSES, type Prospect, type ProspectInput } from "@/api/types";
import { Button, Field, Input, SegmentedControl, Select, Textarea } from "@/components/ui";
import { Markdown } from "@/components/ui/Markdown";
import { toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { BackButton } from "../../shared/BackButton";
import { Toolbar } from "../../shared/Toolbar";
import { formatDateTime } from "../../shared/format";
import { applyApiErrors } from "../formErrors";
import { sourceLabels, statusLabels } from "./labels";

const isDay = (v: string) => {
  if (v === "") return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

const schema = z.object({
  name: z.string().trim().min(1, "Le nom est obligatoire.").max(120, "120 caractères maximum."),
  company: z.string().trim().max(120, "120 caractères maximum."),
  email: z
    .string()
    .trim()
    .max(254)
    .refine((v) => v === "" || z.email().safeParse(v).success, "E-mail invalide."),
  phone: z
    .string()
    .trim()
    .max(30, "30 caractères maximum.")
    .refine((v) => /^[0-9 +().-]*$/.test(v), "Chiffres, espaces et + ( ) . - uniquement."),
  website: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "URL http(s) invalide."),
  source: z.enum(PROSPECT_SOURCES),
  status: z.enum(PROSPECT_STATUSES),
  estimatedValue: z
    .string()
    .trim()
    .refine(
      (v) => v === "" || (/^\d+([.,]\d{1,2})?$/.test(v) && Number(v.replace(",", ".")) <= 10_000_000),
      "Montant entre 0 et 10 000 000 €, 2 décimales max.",
    ),
  notes: z.string().max(10000, "10 000 caractères maximum."),
  nextFollowUp: z.string().refine(isDay, "Date invalide."),
  lastContactedAt: z.string().refine(isDay, "Date invalide."),
});

type FormValues = z.infer<typeof schema>;

const FIELD_MAP = {
  name: "name",
  company: "company",
  email: "email",
  phone: "phone",
  website: "website",
  source: "source",
  status: "status",
  estimatedValue: "estimatedValue",
  notes: "notes",
  nextFollowUp: "nextFollowUp",
  lastContactedAt: "lastContactedAt",
} as const;

function toInput(v: FormValues): ProspectInput {
  return {
    name: v.name,
    company: v.company || null,
    email: v.email || null,
    phone: v.phone || null,
    website: v.website || null,
    source: v.source,
    status: v.status,
    estimatedValue: v.estimatedValue ? Number(v.estimatedValue.replace(",", ".")) : null,
    notes: v.notes,
    nextFollowUp: v.nextFollowUp || null,
    lastContactedAt: v.lastContactedAt || null,
  };
}

export function ProspectForm({
  prospect,
  onDone,
  onCancel,
}: {
  prospect?: Prospect;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [notesMode, setNotesMode] = useState<"write" | "preview">(prospect?.notes ? "preview" : "write");
  const [formError, setFormError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: prospect?.name ?? "",
      company: prospect?.company ?? "",
      email: prospect?.email ?? "",
      phone: prospect?.phone ?? "",
      website: prospect?.website ?? "",
      source: prospect?.source ?? "other",
      status: prospect?.status ?? "new",
      estimatedValue: prospect?.estimatedValue != null ? String(prospect.estimatedValue) : "",
      notes: prospect?.notes ?? "",
      nextFollowUp: prospect?.nextFollowUp ?? "",
      lastContactedAt: prospect?.lastContactedAt ?? "",
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const saved = prospect
        ? await updateProspect(prospect.id, toInput(values))
        : await createProspect(toInput(values));
      toast.success(prospect ? "Prospect enregistré" : "Prospect ajouté", saved.name);
      onDone();
    } catch (err) {
      const error = toApiError(err);
      if (!applyApiErrors(error, setError, FIELD_MAP)) setFormError(error.message);
    }
  });

  const remove = async () => {
    if (!prospect) return;
    const ok = await confirmDialog({
      title: `Supprimer « ${prospect.name} » ?`,
      message: "La fiche et ses notes seront définitivement supprimées.",
      confirmLabel: "Supprimer",
      danger: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      await deleteProspect(prospect.id);
      toast.success("Prospect supprimé", prospect.name);
      onDone();
    } catch (err) {
      toast.error("Suppression impossible", toApiError(err).message);
      setDeleting(false);
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex h-full flex-col"
      data-testid="prospect-form"
      aria-label={prospect ? "Fiche prospect" : "Nouveau prospect"}
    >
      <Toolbar className="justify-between">
        <BackButton onClick={onCancel} label="Prospection" />
        <div className="flex items-center gap-2">
          {formError && (
            <p role="alert" className="max-w-xs truncate text-[12.5px] text-[#ff8a84]" title={formError}>
              {formError}
            </p>
          )}
          {prospect && (
            <Button
              variant="ghost"
              icon={<Trash2 size={14} />}
              loading={deleting}
              onClick={remove}
              className="hover:!text-[#ff8a84]"
              data-testid="prospect-delete"
            >
              Supprimer
            </Button>
          )}
          <Button
            type="submit"
            variant="primary"
            icon={<Save size={14} />}
            loading={isSubmitting}
            disabled={prospect && !isDirty}
            data-testid="prospect-save"
          >
            Enregistrer
          </Button>
        </div>
      </Toolbar>
      <div className="relative min-h-0 flex-1">
        <AppScroll>
          <div className="mx-auto grid max-w-3xl gap-4 px-6 pt-5 pb-16 sm:grid-cols-2">
            <Field label="Nom du contact" error={errors.name?.message}>
              {(props) => <Input {...props} {...register("name")} data-testid="prospect-name" />}
            </Field>
            <Field label="Société" error={errors.company?.message}>
              {(props) => <Input {...props} {...register("company")} data-testid="prospect-company" />}
            </Field>
            <Field label="E-mail" error={errors.email?.message}>
              {(props) => <Input {...props} {...register("email")} type="email" data-testid="prospect-email" />}
            </Field>
            <Field label="Téléphone" error={errors.phone?.message}>
              {(props) => <Input {...props} {...register("phone")} type="tel" data-testid="prospect-phone" />}
            </Field>
            <Field label="Site web" error={errors.website?.message} className="sm:col-span-2">
              {(props) => (
                <Input {...props} {...register("website")} placeholder="https://" data-testid="prospect-website" />
              )}
            </Field>
            <Field label="Statut" error={errors.status?.message}>
              {(props) => (
                <Select {...props} {...register("status")} data-testid="prospect-status">
                  {PROSPECT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {statusLabels[s]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Source" error={errors.source?.message}>
              {(props) => (
                <Select {...props} {...register("source")} data-testid="prospect-source">
                  {PROSPECT_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {sourceLabels[s]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Montant estimé (€)" error={errors.estimatedValue?.message}>
              {(props) => (
                <Input
                  {...props}
                  {...register("estimatedValue")}
                  inputMode="decimal"
                  placeholder="2500"
                  data-testid="prospect-value"
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prochaine relance" error={errors.nextFollowUp?.message}>
                {(props) => (
                  <Input {...props} {...register("nextFollowUp")} type="date" data-testid="prospect-followup" />
                )}
              </Field>
              <Field label="Dernier contact" error={errors.lastContactedAt?.message}>
                {(props) => (
                  <Input {...props} {...register("lastContactedAt")} type="date" data-testid="prospect-last-contact" />
                )}
              </Field>
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-medium text-white/70">Notes (Markdown)</span>
                <SegmentedControl
                  label="Affichage des notes"
                  value={notesMode}
                  onChange={setNotesMode}
                  options={[
                    { value: "write", label: "Écrire" },
                    { value: "preview", label: "Aperçu" },
                  ]}
                />
              </div>
              {notesMode === "write" ? (
                <Textarea
                  {...register("notes")}
                  rows={8}
                  aria-label="Notes"
                  className="font-mono text-[12.5px]"
                  data-testid="prospect-notes"
                />
              ) : (
                <div className="min-h-[160px] rounded-lg bg-black/20 p-4 hairline">
                  <Markdown size="sm">{watch("notes") || "_Aucune note._"}</Markdown>
                </div>
              )}
              {errors.notes && <p className="text-[12px] text-[#ff8a84]">{errors.notes.message}</p>}
            </div>
            {prospect && (
              <p className="text-[11.5px] text-white/60 sm:col-span-2">
                Créé le {formatDateTime(prospect.createdAt)} · modifié le {formatDateTime(prospect.updatedAt)}
              </p>
            )}
          </div>
        </AppScroll>
      </div>
    </form>
  );
}
