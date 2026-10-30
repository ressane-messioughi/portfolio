import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { useAuthStore } from "@/store/auth";
import { useColorScheme } from "@/store/theme";

/** Script officiel du badge (CSP : chemin exact autorisé, API §3 bis v1.9). */
const BADGE_SCRIPT = "https://platform.linkedin.com/badges/js/profile.js";

/**
 * Isolation (audit S-15) : le script tourne dans une iframe `srcdoc` SANS `allow-same-origin` → origine opaque, aucun
 * accès au localStorage ni au DOM du portfolio. Jamais `allow-top-navigation`. Le document hérite de la CSP du parent.
 */
export const BADGE_SANDBOX = "allow-scripts allow-popups allow-popups-to-escape-sandbox";

const escapeAttr = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function badgeDocument(vanity: string, theme: "light" | "dark"): string {
  return [
    '<!doctype html><html lang="fr"><head><meta charset="utf-8">',
    "<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}</style></head><body>",
    `<div class="badge-base LI-profile-badge" data-locale="fr_FR" data-size="medium" data-theme="${theme}"`,
    ` data-type="VERTICAL" data-vanity="${escapeAttr(vanity)}" data-version="v1"></div>`,
    `<script src="${BADGE_SCRIPT}" async defer></script>`,
    "</body></html>",
  ].join("");
}

/**
 * Badge LinkedIn officiel (API §6 nonies) : aucune requête vers platform.linkedin.com avant le clic sur
 * « Charger le badge LinkedIn » (click-to-load, v1.10). Jamais pendant une session admin.
 */
export function LinkedinBadge({ vanity }: { vanity: string }) {
  const [clicked, setClicked] = useState(false);
  const scheme = useColorScheme();
  const admin = useAuthStore((s) => s.token !== null);
  const load = !admin && clicked;

  if (admin) {
    return (
      <p className="text-[13px] leading-snug text-[var(--li-muted)]" data-testid="linkedin-badge-admin">
        Badge désactivé pendant la session admin.
      </p>
    );
  }

  if (!load) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-[13px] leading-snug text-[var(--li-muted)]">
          Le badge officiel est chargé depuis platform.linkedin.com, qui peut déposer ses cookies.
        </p>
        <button
          type="button"
          onClick={() => setClicked(true)}
          data-testid="linkedin-badge-load"
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--li-blue)] px-4 text-[14px] font-semibold text-[var(--li-blue)] outline-none hover:bg-[var(--li-hover)] focus-visible:ring-2 focus-visible:ring-mac-blue/70"
        >
          <BadgeCheck size={15} aria-hidden="true" />
          Charger le badge LinkedIn
        </button>
      </div>
    );
  }

  const theme = scheme === "light" ? "light" : "dark";
  return (
    <iframe
      data-rr-block
      key={`${vanity}-${theme}`}
      srcDoc={badgeDocument(vanity, theme)}
      sandbox={BADGE_SANDBOX}
      referrerPolicy="no-referrer"
      title="Badge LinkedIn officiel"
      loading="lazy"
      data-testid="linkedin-badge"
      className="block h-[300px] w-full border-0 bg-transparent"
    />
  );
}
