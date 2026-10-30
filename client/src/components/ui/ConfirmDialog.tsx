import { useRef } from "react";
import { AnimatePresence, m } from "framer-motion";
import { useMotionPreset } from "@/animations";
import { useFocusTrap } from "@/hooks/useFocusTrap";
import { useConfirmStore, type ConfirmRequest } from "@/store/confirm";
import { Button } from "./Button";
import { useColorScheme } from "@/store/theme";

/** Contenu de la boîte : monté seulement quand une demande est en cours (focus piégé, rendu à la fermeture). */
function ConfirmPanel({ request, answer }: { request: ConfirmRequest; answer: (ok: boolean) => void }) {
  const scheme = useColorScheme();
  const modal = useMotionPreset("modal");
  const panelRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  useFocusTrap(panelRef, { onEscape: () => answer(false), initialFocus: confirmRef });
  return (
    <m.div
      {...modal}
      ref={panelRef}
      role="alertdialog"
      data-theme={scheme}
      aria-modal="true"
      aria-labelledby="confirm-title"
      aria-describedby={request.message ? "confirm-message" : undefined}
      data-testid="confirm-dialog"
      className="glass-strong w-full max-w-[320px] rounded-2xl p-5 text-center shadow-window"
    >
      <img src="/icons/monogram.svg" alt="" className="mx-auto mb-3 h-12 w-12 rounded-xl" />
      <h2 id="confirm-title" className="text-[14px] font-semibold text-white">
        {request.title}
      </h2>
      {request.message && (
        <p id="confirm-message" className="mt-1.5 text-[12.5px] leading-relaxed text-white/70">
          {request.message}
        </p>
      )}
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button onClick={() => answer(false)} data-testid="confirm-cancel">
          {request.cancelLabel ?? "Annuler"}
        </Button>
        <Button
          ref={confirmRef}
          variant={request.danger ? "danger" : "primary"}
          onClick={() => answer(true)}
          data-testid="confirm-accept"
        >
          {request.confirmLabel ?? "Confirmer"}
        </Button>
      </div>
    </m.div>
  );
}

/** Boîte de confirmation globale (alimentée par confirmDialog()). */
export function ConfirmDialog() {
  const request = useConfirmStore((s) => s.request);
  const answer = useConfirmStore((s) => s.answer);
  const fade = useMotionPreset("fade");
  return (
    <AnimatePresence>
      {request && (
        <m.div
          {...fade}
          className="fixed inset-0 z-[9500] grid place-items-center bg-black/40 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) answer(false);
          }}
        >
          <ConfirmPanel request={request} answer={answer} />
        </m.div>
      )}
    </AnimatePresence>
  );
}
