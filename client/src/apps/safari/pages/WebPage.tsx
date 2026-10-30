import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { recordSafariVisit } from "@/analytics/journey";
import { emitFrame } from "@/analytics/replayEvents";
import { ExternalLink, Globe, ShieldAlert, X } from "lucide-react";
import { BROWSER_CHECK_PATH } from "@/api/browser";
import type { BrowserCheck, BrowserCheckReason } from "@/api/types";
import { useFetch } from "@/hooks/useFetch";
import { EXTERNAL_LINK } from "@/lib/openUrl";
import { useBrowserHistory } from "../browserStore";
import { externalHost, isOwnOrigin } from "../sites";

/**
 * Sandbox du contrat (API §6 nonies) : scripts et formulaires du site, pop-up hors sandbox (liens « nouvel onglet »).
 * JAMAIS `allow-top-navigation` : la page intégrée ne peut pas remplacer le portfolio. `allow-same-origin` reste sûr
 * car l'origine du portfolio n'est jamais intégrée (isOwnOrigin côté client, raison `self` côté serveur).
 */
export const FRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox";

export type PageInfo = { finalUrl: string; title: string | null };

/** Refus décidé sans appel réseau : adresse non https ou origine du portfolio. */
function localRefusal(url: string): BrowserCheckReason | null {
  try {
    if (new URL(url).protocol !== "https:") return "not-https";
  } catch {
    return "unreachable";
  }
  return isOwnOrigin(url) ? "self" : null;
}

/**
 * Vrai site dans Safari : vérification `/api/browser/check`, puis iframe sandboxée sur l'URL finale (après
 * redirections). Refus → page dédiée et bouton vers un vrai onglet. Premier affichage d'un domaine dans la
 * session : bandeau « Site externe ».
 */
export function WebPage({
  url,
  onLoadingChange,
  onResolved,
}: {
  url: string;
  onLoadingChange: (loading: boolean) => void;
  onResolved: (info: PageInfo) => void;
}) {
  const refusal = localRefusal(url);
  const { data, error } = useFetch<BrowserCheck>(refusal ? null : BROWSER_CHECK_PATH, { query: { url } });
  const checking = !refusal && !data && !error;
  const embeddable = data?.embeddable === true && !isOwnOrigin(data.finalUrl);
  const finalUrl = data?.finalUrl ?? url;
  const [frameLoaded, setFrameLoaded] = useState(false);
  const callbacks = useRef({ onLoadingChange, onResolved });
  useLayoutEffect(() => {
    callbacks.current = { onLoadingChange, onResolved };
  });

  // Progression de la barre d'adresse : vérification, puis chargement de l'iframe jusqu'à son événement load.
  const loading = checking || (embeddable && !frameLoaded);
  useEffect(() => {
    callbacks.current.onLoadingChange(loading);
  }, [loading]);
  useEffect(() => () => callbacks.current.onLoadingChange(false), []);

  useEffect(() => {
    if (!data) return;
    callbacks.current.onResolved({ finalUrl: data.finalUrl, title: data.title });
    recordSafariVisit(data);
  }, [data]);

  // Replay v1.11 : l'iframe tierce n'est pas capturée ; le lecteur affiche « Site visité : <URL> » à sa place.
  useEffect(() => {
    if (embeddable) emitFrame(finalUrl, data?.title ?? null);
  }, [embeddable, finalUrl, data?.title]);

  if (refusal) return <Refused url={url} reason={refusal} />;
  if (error) return <Refused url={url} reason="unreachable" />;
  if (!data) return <div className="h-full bg-mac-window" aria-busy="true" />;
  if (!embeddable) return <Refused url={finalUrl} reason={data.embeddable ? "self" : data.reason} />;

  return (
    <div className="absolute inset-0" data-testid="safari-frame-host">
      <iframe
        data-rr-block
        src={finalUrl}
        title={data.title ? `Page web : ${data.title}` : `Page web : ${externalHost(finalUrl)}`}
        sandbox={FRAME_SANDBOX}
        referrerPolicy="no-referrer"
        allow="fullscreen"
        onLoad={() => setFrameLoaded(true)}
        className="absolute inset-0 h-full w-full border-0 bg-[#fff]"
        data-testid="safari-frame"
      />
      <ExternalBanner host={externalHost(finalUrl)} />
    </div>
  );
}

/** Bandeau « Site externe : <hôte> », au premier affichage d'un domaine dans la session (anti-hameçonnage). */
function ExternalBanner({ host }: { host: string }) {
  const markSeen = useBrowserHistory((s) => s.markSeen);
  const [visible] = useState(() => !useBrowserHistory.getState().seenHosts.includes(host));
  const [closed, setClosed] = useState(false);
  useEffect(() => markSeen(host), [host, markSeen]);
  if (!visible || closed) return null;
  return (
    <div
      role="status"
      data-testid="safari-external-banner"
      className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 border-b border-mac-edge bg-mac-toolbar/95 px-3 py-1.5 text-[12px] text-white/80 backdrop-blur-md"
    >
      <Globe size={13} className="shrink-0 text-white/55" aria-hidden="true" />
      <span className="min-w-0 truncate">
        Site externe : <strong className="font-semibold text-white">{host}</strong> — affiché directement depuis ses
        serveurs, hors du portfolio.
      </span>
      <button
        type="button"
        onClick={() => setClosed(true)}
        aria-label="Masquer le bandeau"
        className="ml-auto grid h-5 w-5 shrink-0 place-items-center rounded-[4px] text-white/60 hover:bg-white/10"
      >
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  );
}

const REASON_TEXT: Record<BrowserCheckReason, { title: string; detail: string }> = {
  ok: { title: "Ce site refuse l'affichage intégré", detail: "" },
  "x-frame-options": {
    title: "Ce site refuse l'affichage intégré",
    detail: "Il interdit d'être affiché à l'intérieur d'une autre page (en-tête X-Frame-Options).",
  },
  "frame-ancestors": {
    title: "Ce site refuse l'affichage intégré",
    detail: "Il interdit d'être affiché à l'intérieur d'une autre page (politique frame-ancestors).",
  },
  self: { title: "Cette page est déjà le portfolio", detail: "Le portfolio ne s'affiche pas dans son propre Safari." },
  "not-https": {
    title: "Connexion non sécurisée",
    detail: "Safari n'affiche ici que les sites en https.",
  },
  "blocked-address": {
    title: "Adresse non autorisée",
    detail: "Cette adresse pointe vers un réseau privé ou réservé.",
  },
  "too-many-redirects": { title: "Trop de redirections", detail: "Le site redirige en boucle." },
  "http-error": { title: "Safari ne peut pas ouvrir la page", detail: "Le serveur a répondu par une erreur." },
  timeout: { title: "Safari ne peut pas ouvrir la page", detail: "Le serveur met trop de temps à répondre." },
  unreachable: {
    title: "Safari ne peut pas ouvrir la page",
    detail: "Le serveur est introuvable ou la vérification a échoué.",
  },
};

function Refused({ url, reason }: { url: string; reason: BrowserCheckReason }) {
  const host = externalHost(url);
  const text = REASON_TEXT[reason];
  const canOpen = reason !== "self" && reason !== "blocked-address" && /^https?:\/\//i.test(url);
  return (
    <div className="grid h-full place-items-center p-8 text-center" data-testid="safari-refused" data-reason={reason}>
      <div className="flex max-w-[440px] flex-col items-center gap-3">
        <ShieldAlert size={44} strokeWidth={1.3} className="text-white/45" aria-hidden="true" />
        <h2 className="text-[20px] font-semibold text-white">{text.title}</h2>
        <p className="text-[13px] leading-relaxed text-white/65">
          <span className="font-medium text-white/85">{host}</span> — {text.detail}
          {canOpen && " Vous pouvez l'ouvrir dans un nouvel onglet de votre navigateur."}
        </p>
        {canOpen && (
          <a
            href={url}
            {...EXTERNAL_LINK}
            aria-label={`Ouvrir dans un nouvel onglet (${host})`}
            data-testid="safari-refused-open"
            className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-mac-accent px-3.5 text-[13px] font-medium text-[#fff] hover:brightness-110"
          >
            Ouvrir dans un nouvel onglet <ExternalLink size={13} aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );
}
