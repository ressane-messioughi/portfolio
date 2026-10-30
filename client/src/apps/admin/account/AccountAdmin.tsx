import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { KeyRound, Mail } from "lucide-react";
import { changeAccountEmail, changePassword } from "@/api/auth";
import { Button, Field, Input } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { useAuthStore } from "@/store/auth";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup } from "../../shared/SettingsGroup";
import { applyApiErrors } from "../formErrors";

const utf8Length = (value: string) => new TextEncoder().encode(value).length;

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Saisissez votre mot de passe actuel.").max(200),
    newPassword: z
      .string()
      .min(12, "Le mot de passe doit contenir au moins 12 caractères.")
      .max(200, "Le mot de passe ne doit pas dépasser 200 caractères.")
      .refine(
        (v) => utf8Length(v) <= 72,
        "Le mot de passe est trop long (72 caractères maximum, moins s'il contient des accents ou des emojis).",
      ),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Les deux mots de passe ne correspondent pas.",
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ["newPassword"],
    message: "Le nouveau mot de passe doit être différent de l'actuel.",
  });

const emailSchema = z.object({
  email: z.string().trim().max(254).pipe(z.email("L'e-mail n'est pas valide.")),
  currentPassword: z.string().min(1, "Saisissez votre mot de passe actuel.").max(200),
});

/** Les champs du formulaire portent le même nom que les chemins d'erreur de l'API. */
function sameNames<T extends string>(fields: T[]): Record<string, T> {
  return Object.fromEntries(fields.map((field) => [field, field])) as Record<string, T>;
}

type PasswordValues = z.infer<typeof passwordSchema>;
type EmailValues = z.infer<typeof emailSchema>;

function PasswordForm() {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    mode: "onTouched",
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });
  const bytes = utf8Length(watch("newPassword"));

  const onSubmit = handleSubmit(async (values) => {
    try {
      await changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword });
      reset();
      toast.success("Mot de passe modifié", "Les autres sessions ont été déconnectées.");
    } catch (err) {
      const error = toApiError(err);
      if (!applyApiErrors(error, setError, sameNames(["currentPassword", "newPassword"]))) {
        toast.error("Modification impossible", error.message);
      }
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate data-testid="account-password-form" className="flex flex-col gap-3.5 p-4">
      <Field label="Mot de passe actuel" error={errors.currentPassword?.message}>
        {(props) => (
          <Input
            {...props}
            {...register("currentPassword")}
            type="password"
            data-sensitive
            autoComplete="current-password"
            data-testid="account-current-password"
          />
        )}
      </Field>
      <Field
        label="Nouveau mot de passe"
        error={errors.newPassword?.message}
        hint={`12 caractères minimum, 72 octets maximum (actuellement ${bytes}).`}
      >
        {(props) => (
          <Input
            {...props}
            {...register("newPassword")}
            type="password"
            data-sensitive
            autoComplete="new-password"
            data-testid="account-new-password"
          />
        )}
      </Field>
      <Field label="Confirmer le nouveau mot de passe" error={errors.confirmPassword?.message}>
        {(props) => (
          <Input
            {...props}
            {...register("confirmPassword")}
            type="password"
            data-sensitive
            autoComplete="new-password"
            data-testid="account-confirm-password"
          />
        )}
      </Field>
      <div className="flex justify-end">
        <Button
          type="submit"
          variant="primary"
          icon={<KeyRound size={14} aria-hidden="true" />}
          disabled={isSubmitting}
          data-testid="account-password-submit"
        >
          Changer le mot de passe
        </Button>
      </div>
    </form>
  );
}

function EmailForm() {
  const currentEmail = useAuthStore((s) => s.email);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<EmailValues>({
    resolver: zodResolver(emailSchema),
    mode: "onTouched",
    defaultValues: { email: "", currentPassword: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const session = await changeAccountEmail(values);
      reset();
      toast.success("E-mail modifié", session.email);
    } catch (err) {
      const error = toApiError(err);
      if (!applyApiErrors(error, setError, sameNames(["email", "currentPassword"]))) {
        toast.error("Modification impossible", error.message);
      }
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate data-testid="account-email-form" className="flex flex-col gap-3.5 p-4">
      <p className="text-[12.5px] text-white/65">
        E-mail actuel :{" "}
        <span className="text-white/90" data-testid="account-current-email">
          {currentEmail ?? "—"}
        </span>
      </p>
      <Field label="Nouvel e-mail" error={errors.email?.message}>
        {(props) => (
          <Input {...props} {...register("email")} type="email" autoComplete="email" data-testid="account-email" />
        )}
      </Field>
      <Field label="Mot de passe actuel" error={errors.currentPassword?.message}>
        {(props) => (
          <Input
            {...props}
            {...register("currentPassword")}
            type="password"
            data-sensitive
            autoComplete="current-password"
            data-testid="account-email-password"
          />
        )}
      </Field>
      <div className="flex justify-end">
        <Button
          type="submit"
          variant="primary"
          icon={<Mail size={14} aria-hidden="true" />}
          disabled={isSubmitting}
          data-testid="account-email-submit"
        >
          Changer l'e-mail
        </Button>
      </div>
    </form>
  );
}

/** Admin > Compte (API §2) : mot de passe et e-mail ; le nouveau jeton remplace l'ancien (api/auth.ts). */
export function AccountAdmin() {
  return (
    <AppScroll label="Compte">
      <div className="mx-auto max-w-[560px] px-6 pt-5 pb-16" data-testid="admin-account-section">
        <h1 className="mb-5 text-[20px] font-bold tracking-tight text-white">Compte</h1>
        <SettingsGroup
          title="Mot de passe"
          footer="Après le changement, les sessions ouvertes sur les autres appareils sont déconnectées."
        >
          <PasswordForm />
        </SettingsGroup>
        <SettingsGroup title="E-mail de connexion" footer="L'adresse de réception des notifications ne change pas.">
          <EmailForm />
        </SettingsGroup>
      </div>
    </AppScroll>
  );
}
