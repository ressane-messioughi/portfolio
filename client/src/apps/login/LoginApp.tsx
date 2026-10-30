import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { LockKeyhole } from "lucide-react";
import { login } from "@/api/auth";
import { Button, Field, Input } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { toast } from "@/store/toasts";
import { useWindowsStore } from "@/store/windows";
import { Avatar } from "../shared/Avatar";

const schema = z.object({
  email: z.string().trim().min(1, "L'e-mail est obligatoire.").max(254).email("L'e-mail n'est pas valide."),
  password: z.string().min(1, "Le mot de passe est obligatoire.").max(200),
});
type LoginForm = z.infer<typeof schema>;

export default function LoginApp() {
  const completeLogin = useWindowsStore((s) => s.completeLogin);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    resetField,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await login(values);
      toast.success("Connecté", "L'app Réglages est disponible dans le Dock.");
      completeLogin();
    } catch (err) {
      const error = toApiError(err);
      if (error.code === "INVALID_CREDENTIALS") {
        setFormError("Identifiants incorrects.");
        resetField("password");
        setFocus("password");
      } else if (error.code === "RATE_LIMITED") {
        setFormError("Trop de tentatives. Réessayez dans 15 minutes.");
      } else {
        setFormError(error.message);
      }
    }
  });

  return (
    <div className="flex h-full flex-col items-center justify-center px-8 py-6" data-testid="login-app">
      <div className="relative">
        <Avatar size={76} />
        <span className="absolute -right-1 -bottom-1 grid h-7 w-7 place-items-center rounded-full bg-night-800 text-white/80 ring-2 ring-night-900">
          <LockKeyhole size={13} />
        </span>
      </div>
      <h1 className="mt-3 text-[16px] font-semibold text-white">Administration</h1>
      <p className="text-[12.5px] text-white/60">Réservé au propriétaire du site</p>
      <form
        onSubmit={onSubmit}
        noValidate
        className="mt-5 flex w-full flex-col gap-3"
        data-testid="login-form"
        aria-label="Connexion administrateur"
      >
        <Field label="E-mail" error={errors.email?.message}>
          {(props) => (
            <Input
              {...props}
              {...register("email")}
              type="email"
              autoComplete="username"
              autoFocus
              data-testid="login-email"
            />
          )}
        </Field>
        <Field label="Mot de passe" error={errors.password?.message}>
          {(props) => (
            <Input
              {...props}
              {...register("password")}
              type="password"
              data-sensitive
              autoComplete="current-password"
              data-testid="login-password"
            />
          )}
        </Field>
        {formError && (
          <p role="alert" className="text-center text-[12.5px] text-[#ff8a84]" data-testid="login-error">
            {formError}
          </p>
        )}
        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={isSubmitting}
          className="mt-1 w-full"
          data-testid="login-submit"
        >
          Se connecter
        </Button>
      </form>
    </div>
  );
}
