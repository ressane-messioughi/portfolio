import { useSyncExternalStore, type ReactNode } from "react";
import {
  BarChart3,
  Clapperboard,
  Copy,
  HardDrive,
  Mail,
  Route,
  ScrollText,
  ShieldCheck,
  SquareTerminal,
  UserRound,
  Users,
  Video,
} from "lucide-react";
import { getVisitId, subscribeVisitId } from "@/analytics/visit";
import { Button } from "@/components/ui";
import { useSettingsStore } from "@/store/settings";
import { toast } from "@/store/toasts";
import { useWindowsStore } from "@/store/windows";
import { AppScroll } from "../shared/AppScroll";

/** Ligne de réglage façon Réglages Système : pastille colorée, titre, détail. */
function Row({ icon, color, title, children }: { icon: ReactNode; color: string; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 px-3.5 py-3">
      <span
        className="mt-0.5 grid h-[26px] w-[26px] shrink-0 place-items-center rounded-[7px] text-[#fff] shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.2)]"
        style={{ background: color }}
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0 text-[13px] leading-relaxed">
        <p className="font-semibold text-white">{title}</p>
        <div className="text-white/70">{children}</div>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h2 className="mb-1.5 px-1 text-[12px] font-semibold text-white/55">{title}</h2>
      <div className="divide-y divide-white/[0.07] rounded-[10px] bg-white/[0.05] hairline">{children}</div>
    </section>
  );
}

const Strong = ({ children }: { children: ReactNode }) => (
  <strong className="font-semibold text-white/90">{children}</strong>
);

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Identifiant copié");
  } catch {
    toast.error("Copie impossible", "Sélectionnez l'identifiant et copiez-le manuellement.");
  }
}

/**
 * Confidentialité (API v1.10 §6 terdecies, CONTENT §11) : responsable, données, durées réelles (réglages), base légale,
 * destinataires et droits exercés par e-mail avec l'identifiant de la session en cours. Aucun consentement ni opposition
 * intégrée (décision du responsable). Données « pseudonymisées », jamais présentées comme anonymes.
 */
export default function PrivacyApp() {
  const { analytics, privacy } = useSettingsStore((s) => s.settings);
  const open = useWindowsStore((s) => s.open);
  const sessionId = useSyncExternalStore(subscribeVisitId, getVisitId, () => null);
  const contact = privacy.contactEmail;

  const contactLink = contact ? (
    <a href={`mailto:${contact}`} className="text-mac-accent underline underline-offset-2">
      {contact}
    </a>
  ) : (
    <button type="button" className="text-mac-accent underline underline-offset-2" onClick={() => open("contact")}>
      formulaire de contact
    </button>
  );

  return (
    <AppScroll>
      <div className="mx-auto max-w-[580px] px-6 pt-6 pb-14" data-testid="privacy-app">
        <div className="flex items-center gap-3">
          <img src="/icons/privacy.svg" alt="" className="h-12 w-12" />
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-white">Confidentialité</h1>
            <p className="text-[12.5px] text-white/60">Ce que le portfolio enregistre, pourquoi et combien de temps.</p>
          </div>
        </div>

        <Group title="Responsable">
          <Row icon={<UserRound size={14} />} color="#8e8e93" title={privacy.controllerName}>
            <span data-testid="privacy-controller">Contact : {contactLink}</span>
          </Row>
        </Group>

        <Group title="Ce qui est enregistré">
          <Row
            icon={<BarChart3 size={14} />}
            color="#30a46c"
            title={`Mesure d'audience (sans cookie) — ${plural(analytics.retentionMonths, "mois", "mois")}`}
          >
            Page d'entrée, site d'origine (domaine seulement), interface (ordinateur, iPad, iPhone), famille de
            navigateur, langue, durée, heure à la minute près. Votre adresse IP et votre navigateur ne sont{" "}
            <Strong>jamais enregistrés</Strong> : ils servent seulement, en mémoire, à calculer un identifiant chiffré
            valable <Strong>une journée</Strong> (la clé n'est jamais écrite et change chaque nuit). Ces données sont{" "}
            <Strong>pseudonymisées</Strong> ; dès le lendemain, l'identifiant du jour est effacé et seul le nombre de
            visiteurs du jour est conservé. But : statistiques de fréquentation et compteur public.
          </Row>
          <Row
            icon={<Route size={14} />}
            color="var(--accent-fill)"
            title={`Parcours — ${plural(analytics.historyRetentionDays, "jour", "jours")}`}
          >
            Relié à un <Strong>identifiant de session aléatoire</Strong>, créé à chaque chargement de page et jamais
            stocké dans votre navigateur : pages et applications ouvertes, commandes tapées dans le Terminal, sites
            ouverts dans Safari (adresse sans paramètres, titre abrégé, affichable ou non) —{" "}
            <Strong>jamais le contenu des sites tiers</Strong>.
          </Row>
          <Row icon={<SquareTerminal size={14} />} color="#3a3a3c" title="Commandes du Terminal">
            Enregistrées en texte complet ; le Terminal l'annonce à son ouverture (« Les commandes tapées sont
            enregistrées — n'y saisissez pas d'informations personnelles. »).
          </Row>
          <Row
            icon={<Video size={14} />}
            color="#5e5ce6"
            title={`Rejeu de session — ${plural(analytics.replayRetentionDays, "jour", "jours")}`}
          >
            Relié au même identifiant de session : enregistrement de l'affichage du portfolio (mouvements, clics,
            défilement) pour comprendre les difficultés de navigation.{" "}
            <Strong>Ce que vous tapez est visible dans le rejeu</Strong>, y compris les adresses et recherches de
            Safari, les titres d'onglets et Spotlight, <Strong>sauf les mots de passe</Strong> (toujours masqués) ; le
            fond d'écran est rejoué ; les sites tiers ouverts dans Safari apparaissent sous la forme « Site visité :
            adresse complète ». Le formulaire de contact, la messagerie et le chat, la connexion, l'administration et
            les documents affichés (CV, Aperçu) ne sont jamais enregistrés, ni les sites tiers affichés dans Safari.
            {!analytics.replayEnabled && " (Actuellement désactivé.)"}
          </Row>
          <Row icon={<Mail size={14} />} color="#0a7aff" title="Messages de contact et discussions">
            Ce que vous envoyez volontairement. Conservés jusqu'à suppression par Ressane.
          </Row>
          <Row
            icon={<ScrollText size={14} />}
            color="#636366"
            title="Journaux techniques (sécurité) — 30 jours au plus"
          >
            Adresse IP tronquée, date, page demandée, code de réponse.
          </Row>
          <Row icon={<HardDrive size={14} />} color="#8e8e93" title="Préférences locales">
            Dans votre navigateur uniquement, jamais envoyées : thème, fond, démarrage déjà vu, notification lue,
            surprises déjà vues et nombre de visites.
          </Row>
          {!analytics.enabled && (
            <p className="px-3.5 py-2.5 text-[12px] text-white/60" data-testid="privacy-analytics-off">
              La mesure d'audience, le parcours et le rejeu sont actuellement désactivés.
            </p>
          )}
        </Group>

        <Group title="Base légale et destinataires">
          <Row icon={<ShieldCheck size={14} />} color="#30a46c" title="Intérêt légitime">
            Comprendre l'usage du portfolio et l'améliorer ; pour vos messages : votre demande.
          </Row>
          <Row icon={<Users size={14} />} color="#ff9f0a" title="Destinataires">
            Ressane uniquement, et l'hébergeur du serveur. Aucun transfert, aucune revente, aucune publicité, aucun
            suivi entre sites. Les robots et l'administrateur connecté ne sont pas enregistrés ; tous les autres
            visiteurs le sont (aucune option de désactivation sur le site).
          </Row>
          <Row icon={<Clapperboard size={14} />} color="#e0383e" title="Contenus tiers">
            Vidéos YouTube et badge LinkedIn chargés <Strong>seulement si vous cliquez</Strong> dessus ; cartes des apps
            Plans et Terre (OpenFreeMap ; NASA, aux <Strong>États-Unis</Strong>) et recherche de lieux (OpenStreetMap
            Nominatim, au <Strong>Royaume-Uni</Strong>, via le serveur du portfolio, sans votre adresse IP) chargées{" "}
            <Strong>seulement à l'ouverture de ces apps</Strong> — ces fournisseurs de cartes voient alors votre adresse
            IP ; ces services peuvent alors déposer leurs propres cookies.
          </Row>
        </Group>

        <Group title="Vos droits">
          <div className="px-3.5 py-3 text-[13px] leading-relaxed text-white/70">
            <p>
              Accès, effacement, opposition, limitation, et réclamation auprès de la CNIL (
              <a
                href="https://www.cnil.fr"
                target="_blank"
                rel="noopener noreferrer"
                className="text-mac-accent underline underline-offset-2"
              >
                cnil.fr
              </a>
              ). Écrivez à {contactLink} en indiquant l'<Strong>identifiant de votre session</Strong> : vos données de
              cette session sont alors exportées ou supprimées.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code
                className="min-w-0 flex-1 truncate rounded-[6px] bg-black/25 px-2.5 py-1.5 font-mono text-[12px] text-white/90 select-all hairline"
                data-testid="privacy-session-id"
              >
                {sessionId ?? "Aucune session enregistrée pour ce chargement"}
              </code>
              <Button
                size="sm"
                variant="secondary"
                disabled={!sessionId}
                onClick={() => sessionId && void copy(sessionId)}
                data-testid="privacy-session-copy"
              >
                <Copy size={13} aria-hidden="true" /> Copier
              </Button>
            </div>
          </div>
        </Group>
      </div>
    </AppScroll>
  );
}
