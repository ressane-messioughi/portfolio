import { useEffect, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { useMotionPreset } from "@/animations";
import { cn } from "@/components/ui";
import { useBootStore } from "@/os/boot/store";
import { useAuthStore } from "@/store/auth";
import { useSettingsStore } from "@/store/settings";
import { useColorScheme } from "@/store/theme";
import { useWindowsStore } from "@/store/windows";

const SEEN_KEY = "privacy_notice_seen";
const NOTICE_BUTTON =
  "flex-1 px-2 py-2 text-[12.5px] font-medium text-white/90 outline-none hover:bg-white/[0.08] focus-visible:bg-white/[0.1] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mac-accent/70";
const LEGACY_CONSENT_KEY = "consent";

function readSeen(): number | null {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    const value = raw === null ? NaN : Number(raw);
    return Number.isInteger(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Notification d'information (API v1.10 §6 terdecies, CONTENT §11), réduite à son titre : « Plus d'infos » ouvre
 * l'app Confidentialité (seul endroit des explications), « OK » acquitte. Réaffichée quand `privacy.noticeVersion` change. Aucun consentement ; la clé v1.8 `consent` est supprimée au chargement.
 */
export function PrivacyNotice() {
  const notice = useSettingsStore((s) => s.settings.privacy);
  const loaded = useSettingsStore((s) => s.status === "ready");
  const booting = useBootStore((s) => s.run !== null);
  const admin = useAuthStore((s) => s.token !== null);
  const open = useWindowsStore((s) => s.open);
  const preset = useMotionPreset("toast");
  const scheme = useColorScheme();
  const [seen, setSeen] = useState(readSeen);

  useEffect(() => {
    try {
      window.localStorage.removeItem(LEGACY_CONSENT_KEY);
    } catch {
      // Stockage indisponible : rien à nettoyer.
    }
  }, []);

  const acknowledge = () => {
    try {
      window.localStorage.setItem(SEEN_KEY, String(notice.noticeVersion));
    } catch {
      // Stockage indisponible : la notification reviendra au prochain chargement.
    }
    setSeen(notice.noticeVersion);
  };

  const visible = loaded && !booting && !admin && seen !== notice.noticeVersion;

  return (
    <AnimatePresence>
      {visible && (
        <m.section
          key="privacy-notice"
          {...preset}
          role="region"
          aria-label="Confidentialité"
          data-theme={scheme}
          data-testid="privacy-notice"
          className="glass-strong fixed top-[max(36px,calc(env(safe-area-inset-top)+8px))] right-[max(12px,calc(env(safe-area-inset-right)+8px))] z-[9100] flex w-[min(372px,calc(100vw-24px))] overflow-hidden rounded-[18px] shadow-window"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3 p-3.5">
            <img src="/icons/privacy.svg" alt="" className="h-9 w-9 shrink-0" />
            <p className="min-w-0 truncate text-[13px] font-semibold text-white">Confidentialité</p>
          </div>
          {/* Boutons empilés à droite, comme une notification macOS à deux actions. */}
          <div className="flex w-[96px] shrink-0 flex-col border-l border-white/10">
            <button
              type="button"
              onClick={() => open("privacy")}
              className={NOTICE_BUTTON}
              data-testid="privacy-notice-more"
            >
              Plus d'infos
            </button>
            <button
              type="button"
              onClick={acknowledge}
              className={cn(NOTICE_BUTTON, "border-t border-white/10")}
              data-testid="privacy-notice-ok"
            >
              OK
            </button>
          </div>
        </m.section>
      )}
    </AnimatePresence>
  );
}
