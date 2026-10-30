import { AnimatePresence, m } from "framer-motion";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { useMotionPreset } from "@/animations";
import { assetUrl } from "@/lib/api";
import { useToastsStore, type ToastTone } from "@/store/toasts";
import { cn } from "./cn";
import { useColorScheme } from "@/store/theme";

const icons: Record<ToastTone, typeof Info> = { info: Info, success: CircleCheck, error: CircleAlert };
const iconColors: Record<ToastTone, string> = {
  info: "text-accent-soft",
  success: "text-[#4ade80]",
  error: "text-[#ff8a84]",
};

/** Notifications façon Centre de notifications macOS (coin supérieur droit). */
export function Toaster() {
  const toasts = useToastsStore((s) => s.toasts);
  const dismiss = useToastsStore((s) => s.dismiss);
  const preset = useMotionPreset("toast");
  const scheme = useColorScheme();
  return (
    <div
      aria-live="polite"
      data-theme={scheme}
      className="pointer-events-none fixed top-9 right-3 z-[9000] flex w-[min(360px,calc(100vw-24px))] flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon = icons[t.tone];
          return (
            <m.div
              key={t.id}
              layout
              {...preset}
              role={t.tone === "error" ? "alert" : "status"}
              data-testid={`toast-${t.tone}`}
              className="glass-strong pointer-events-auto flex items-start gap-3 rounded-2xl p-3.5 shadow-window"
            >
              {t.iconUrl ? (
                <img
                  src={assetUrl(t.iconUrl)}
                  alt=""
                  className="h-[30px] w-[30px] shrink-0 rounded-[7px] object-cover"
                  decoding="async"
                />
              ) : (
                <Icon size={18} className={cn("mt-0.5 shrink-0", iconColors[t.tone])} />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-white">{t.title}</p>
                {t.message && <p className="mt-0.5 text-[12.5px] leading-snug text-white/65">{t.message}</p>}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Fermer la notification"
                className="rounded-md p-0.5 text-white/60 hover:bg-white/10 hover:text-white/80"
              >
                <X size={14} />
              </button>
            </m.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
