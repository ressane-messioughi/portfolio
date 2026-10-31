import { useEffect, useState } from "react";
import { Bell, BellOff, Laptop, Send, Smartphone, Trash2, Volume2 } from "lucide-react";
import {
  PUSH_DEVICES_PATH,
  getPushConfig,
  getPushPrefs,
  PUSH_EVENTS,
  removePushDevice,
  setPushPrefs,
  subscribePush,
  testPush,
  unsubscribePush,
  type PushConfig,
  type PushDevice,
  type PushEvent,
  type PushPrefs,
} from "@/api/push";
import { Button, EmptyState, Input, Switch } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { toApiError } from "@/lib/api";
import { chimeEnabled, playChime, setChimeEnabled } from "@/lib/chime";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { SectionHeader } from "../SectionHeader";

const supported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as { standalone?: boolean }).standalone === true;

const keyToBytes = (base64: string) => {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};
const b64 = (buffer: ArrayBuffer | null) =>
  buffer
    ? btoa(String.fromCharCode(...new Uint8Array(buffer)))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "")
    : "";

const defaultLabel = () => {
  const ua = navigator.userAgent;
  const device = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua) || isIos()
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "PC Windows"
            : "Ordinateur";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "";
  return [device, browser].filter(Boolean).join(" · ");
};

const EVENT_LABELS: Record<PushEvent, { label: string; description: string }> = {
  contact: { label: "Mails", description: "Formulaire Contact (app Mail)." },
  chat: { label: "Messages", description: "Nouvelles discussions et messages du chat." },
  voice: { label: "Messages vocaux", description: "Mémo vocal déposé par un visiteur." },
  recommendation: { label: "Recommandations", description: "Nouvelle recommandation à valider." },
  booking: { label: "Rendez-vous", description: "Créneau réservé dans le Calendrier." },
  visit: { label: "Visites", description: "Chaque nouvelle visite (lieu, appareil, navigateur)." },
  cv: { label: "Téléchargements du CV", description: "Bouton CV, app CV ou commande du terminal." },
  like: { label: "J'aime", description: "Bientôt : quand un visiteur aime un projet ou un article." },
};

const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });

/** Admin > Notifications (v1.13) : push sur ordinateur et téléphone pour les messages, chats, recommandations, vocaux. */
export function NotificationsAdmin() {
  const [config, setConfig] = useState<PushConfig | null>(null);
  const [current, setCurrent] = useState<PushSubscription | null>(null);
  const [label, setLabel] = useState(defaultLabel);
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState<PushPrefs | null>(null);
  const [sound, setSound] = useState(chimeEnabled);
  const devices = useFetch<{ items: PushDevice[] }>(PUSH_DEVICES_PATH);

  useEffect(() => {
    void getPushConfig().then(setConfig, () => setConfig({ enabled: false, publicKey: null }));
    void getPushPrefs().then(setPrefs, () => undefined);
    if (!supported()) return;
    void navigator.serviceWorker
      .getRegistration("/")
      .then((reg) => reg?.pushManager.getSubscription().then(setCurrent));
  }, []);

  const enable = async () => {
    if (!config?.publicKey) return;
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.error("Notifications refusées", "Autorisez-les dans les réglages du navigateur pour ce site.");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyToBytes(config.publicKey),
        }));
      await subscribePush({
        endpoint: sub.endpoint,
        keys: { p256dh: b64(sub.getKey("p256dh")), auth: b64(sub.getKey("auth")) },
        label: label.trim() || defaultLabel(),
      });
      setCurrent(sub);
      await devices.refetch();
      toast.success("Notifications activées sur cet appareil");
    } catch (err) {
      toast.error("Activation impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    if (!current) return;
    setBusy(true);
    try {
      await unsubscribePush(current.endpoint).catch(() => undefined);
      await current.unsubscribe();
      setCurrent(null);
      await devices.refetch();
      toast.success("Notifications désactivées sur cet appareil");
    } finally {
      setBusy(false);
    }
  };

  const togglePref = async (event: PushEvent, on: boolean) => {
    if (!prefs) return;
    setPrefs({ ...prefs, [event]: on });
    try {
      setPrefs(await setPushPrefs({ [event]: on }));
    } catch (err) {
      setPrefs(prefs);
      toast.error("Réglage non enregistré", toApiError(err).message);
    }
  };

  const test = async () => {
    setBusy(true);
    try {
      const { sent, failed } = await testPush();
      if (sent > 0 && chimeEnabled()) playChime();
      if (sent > 0) toast.success(`Notification envoyée à ${sent} appareil${sent > 1 ? "s" : ""}`);
      else toast.error("Aucun appareil n'a reçu la notification", failed ? `${failed} échec(s).` : undefined);
      await devices.refetch();
    } catch (err) {
      toast.error("Envoi impossible", toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const items = devices.data?.items ?? [];
  const iosNeedsInstall = supported() === false && isIos() && !standalone();
  return (
    <AppScroll>
      <div className="mx-auto max-w-[760px] pb-12" data-testid="admin-section-notifications">
        <SectionHeader
          title="Notifications"
          subtitle="Notifications push sur vos appareils : nouveaux messages, chats, recommandations et messages vocaux. Réservé à l'admin."
        />
        <div className="px-6">
          {config && !config.enabled && (
            <p role="alert" className="mb-4 rounded-[10px] bg-[#ff9f0a]/15 px-3.5 py-2.5 text-[12.5px] text-[#ffd29a]">
              Le serveur n'a pas encore ses clés de notifications. Sur le VPS : <code>ressane-set-push</code>.
            </p>
          )}
          <SettingsGroup
            title="Cet appareil"
            footer={
              isIos()
                ? "iPhone / iPad : ouvrez le site dans Safari, Partager › « Sur l'écran d'accueil », puis activez ici depuis l'icône RM-OSX (iOS 16.4 ou plus)."
                : "Le navigateur demandera l'autorisation d'afficher des notifications."
            }
          >
            {iosNeedsInstall || !supported() ? (
              <p className="px-3.5 py-3 text-[12.5px] text-white/75">
                {iosNeedsInstall
                  ? "Sur iPhone, les notifications ne marchent que depuis l'app installée sur l'écran d'accueil."
                  : "Ce navigateur ne gère pas les notifications push."}
              </p>
            ) : current ? (
              <SettingsRow label="Notifications activées" description="Cet appareil reçoit les notifications.">
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<BellOff size={13} />}
                  disabled={busy}
                  onClick={() => void disable()}
                  data-testid="push-disable"
                >
                  Désactiver
                </Button>
              </SettingsRow>
            ) : (
              <SettingsRow label="Nom de l'appareil">
                <Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} className="w-[180px]" />
                <Button
                  size="sm"
                  icon={<Bell size={13} />}
                  disabled={busy || !config?.enabled}
                  onClick={() => void enable()}
                  data-testid="push-enable"
                >
                  Activer
                </Button>
              </SettingsRow>
            )}
            <SettingsRow label="Tester" description="Envoie une notification à tous les appareils.">
              <Button
                size="sm"
                icon={<Send size={13} />}
                disabled={busy || items.length === 0}
                onClick={() => void test()}
                data-testid="push-test"
              >
                Envoyer un test
              </Button>
            </SettingsRow>
          </SettingsGroup>

          <SettingsGroup
            title="Son"
            footer="Le son de la notification système suit les réglages de l'appareil (macOS : Réglages › Notifications ; iPhone : Sons et vibrations)."
          >
            <SettingsRow
              label="Carillon dans le site"
              description="Joué sur cet appareil quand une notification arrive et que le site est ouvert."
            >
              <Button
                size="sm"
                variant="ghost"
                icon={<Volume2 size={13} />}
                onClick={playChime}
                data-testid="push-chime-preview"
              >
                Écouter
              </Button>
              <Switch
                label="Carillon dans le site"
                checked={sound}
                onChange={(on) => {
                  setSound(on);
                  setChimeEnabled(on);
                  if (on) playChime();
                }}
                data-testid="push-chime"
              />
            </SettingsRow>
          </SettingsGroup>

          <SettingsGroup
            title="Me notifier pour"
            footer="S'applique à tous vos appareils. Les e-mails ne changent pas."
          >
            {PUSH_EVENTS.map((event) => (
              <SettingsRow key={event} label={EVENT_LABELS[event].label} description={EVENT_LABELS[event].description}>
                <Switch
                  label={EVENT_LABELS[event].label}
                  checked={prefs?.[event] ?? true}
                  disabled={!prefs}
                  onChange={(on) => void togglePref(event, on)}
                  data-testid={`push-pref-${event}`}
                />
              </SettingsRow>
            ))}
          </SettingsGroup>

          <SettingsGroup title="Appareils abonnés" footer="Un appareil expiré est retiré automatiquement.">
            {items.length === 0 ? (
              <EmptyState
                title="Aucun appareil"
                message="Activez les notifications sur un ordinateur ou un téléphone."
              />
            ) : (
              <ul data-testid="push-devices">
                {items.map((d) => {
                  const phone = /iPhone|iPad|Android/.test(d.label) || d.endpointHost === "web.push.apple.com";
                  return (
                    <li
                      key={d.id}
                      className="flex items-center gap-3 border-t border-white/[0.06] px-3.5 py-2.5 first:border-t-0"
                    >
                      {phone ? (
                        <Smartphone size={16} className="text-white/60" />
                      ) : (
                        <Laptop size={16} className="text-white/60" />
                      )}
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[13px] text-white/90">{d.label || d.endpointHost}</span>
                        <span className="text-[11.5px] text-white/50">
                          Ajouté le {dateTime.format(new Date(d.createdAt))}
                          {d.lastUsedAt ? ` · dernière notification ${dateTime.format(new Date(d.lastUsedAt))}` : ""}
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Retirer ${d.label}`}
                        icon={<Trash2 size={13} />}
                        disabled={busy}
                        onClick={() =>
                          void removePushDevice(d.id).then(
                            () => devices.refetch(),
                            (err: unknown) => toast.error("Suppression impossible", toApiError(err).message),
                          )
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </SettingsGroup>
        </div>
      </div>
    </AppScroll>
  );
}
