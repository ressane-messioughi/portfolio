import { useEffect, useRef, useState } from "react";
import { Mail, Pause, Play, Trash2 } from "lucide-react";
import { deleteVoiceMessage, fetchVoiceAudio, markVoiceListened, VOICE_PATH, type VoiceMessage } from "@/api/v112";
import { Button, cn, ErrorState, Input, LoadingState, Switch } from "@/components/ui";
import { toApiError } from "@/lib/api";
import { confirmDialog } from "@/store/confirm";
import { toast } from "@/store/toasts";
import { AppScroll } from "../../shared/AppScroll";
import { formatDateTime } from "../../shared/format";
import { SettingsGroup, SettingsRow } from "../../shared/SettingsGroup";
import { SectionHeader } from "../SectionHeader";
import { useAdminList } from "../useAdminList";
import { useSettingsSave } from "../useSettingsSave";

const duration = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;
const size = (bytes: number) => `${(bytes / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 0 })} Ko`;

/**
 * Lecteur d'un message : l'audio est privé (jeton Bearer) → `apiDownload` → Blob → `objectURL`, révoqué au
 * démontage. Première lecture : message marqué écouté.
 */
function VoicePlayer({ message, onListened }: { message: VoiceMessage; onListened: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const loading = url === null && failure === null;

  // Téléchargé dès l'affichage : le clic lance ensuite la lecture immédiatement (Safari refuse une lecture
  // démarrée après une attente réseau, hors du geste de l'utilisateur).
  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;
    fetchVoiceAudio(message.id).then(
      (raw) => {
        if (!alive) return;
        // R-64 : Blob retypé selon la liste blanche (jamais le type renvoyé tel quel).
        const base = message.mime.split(";")[0].trim().toLowerCase();
        const type = ["audio/webm", "audio/ogg", "audio/mp4"].includes(base) ? base : "audio/webm";
        if (document.createElement("audio").canPlayType(type) === "") {
          setFailure(
            type === "audio/mp4"
              ? "Format non lu par ce navigateur : écoutez ce message dans Safari."
              : "Format non lu par ce navigateur : écoutez ce message dans Chrome, Edge ou Firefox.",
          );
          return;
        }
        objectUrl = URL.createObjectURL(new Blob([raw], { type }));
        setUrl(objectUrl);
      },
      (err: unknown) => alive && setFailure(toApiError(err).message),
    );
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [message.id, message.mime]);

  const toggle = () => {
    const el = audio.current;
    if (failure) {
      toast.error("Lecture impossible", failure);
      return;
    }
    if (!el || !url) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    // play() appelé directement dans le clic, sans attente avant.
    el.play().then(
      () => {
        if (!message.listened) onListened();
      },
      (err: unknown) =>
        toast.error(
          "Lecture impossible",
          err instanceof Error && err.name === "NotSupportedError"
            ? "Format non lu par ce navigateur."
            : "Le navigateur a refusé la lecture.",
        ),
    );
  };

  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        disabled={loading}
        aria-label={playing ? "Pause" : `Écouter le message de ${message.name ?? "l'anonyme"}`}
        data-testid={`voice-admin-play-${message.id}`}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white text-black outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70 disabled:opacity-50"
      >
        {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" className="ml-0.5" />}
      </button>
      <span className="relative h-1 w-28 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
        <span className="absolute inset-y-0 left-0 bg-white/80" style={{ width: `${progress * 100}%` }} />
      </span>
      <audio
        ref={audio}
        src={url ?? undefined}
        preload="auto"
        onPlay={() => setPlaying(Boolean(url))}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          if (url) toast.error("Lecture impossible", "Ce fichier audio n'a pas pu être lu par ce navigateur.");
        }}
        onTimeUpdate={(event) =>
          setProgress(message.durationSec ? Math.min(1, event.currentTarget.currentTime / message.durationSec) : 0)
        }
      />
    </span>
  );
}

/** Admin > Messages vocaux (v1.12, F74) : liste, lecture privée, écouté / non écouté, suppression, réglages. */
export function VoiceAdmin({ onUnreadChange }: { onUnreadChange: () => void }) {
  const list = useAdminList<VoiceMessage>(VOICE_PATH, {});
  const { settings, save, saving } = useSettingsSave();
  const [voice, setVoice] = useState(settings.voice);
  const dirty = JSON.stringify(voice) !== JSON.stringify(settings.voice);
  const unread = list.items.filter((m) => !m.listened).length;

  const setListened = async (message: VoiceMessage, listened: boolean) => {
    await list.run(() => markVoiceListened(message.id, listened));
    onUnreadChange();
  };

  return (
    <AppScroll>
      <div className="mx-auto max-w-[760px] pb-12" data-testid="voice-admin">
        <SectionHeader
          title="Messages vocaux"
          subtitle={`${list.items.length} message${list.items.length > 1 ? "s" : ""} · ${unread} non écouté${unread > 1 ? "s" : ""}. Fichiers privés, supprimés après ${settings.voice.retentionDays} jours.`}
        />
        <div className="px-6">
          {list.loading && list.items.length === 0 && <LoadingState />}
          {list.error && <ErrorState error={list.error} onRetry={() => void list.refetch()} />}
          <SettingsGroup testId="voice-admin-list">
            {list.items.length === 0 && !list.loading && (
              <p className="px-3.5 py-3 text-[12.5px] text-white/60">Aucun message vocal.</p>
            )}
            {list.items.map((message) => (
              <SettingsRow
                key={message.id}
                className={cn(!message.listened && "bg-mac-blue/[0.06]")}
                label={
                  <span className="flex items-center gap-2" data-testid="voice-admin-row">
                    {!message.listened && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-mac-blue" aria-label="Non écouté" />
                    )}
                    <span className={cn("truncate [unicode-bidi:isolate]", !message.listened && "font-semibold")}>
                      {message.name || "Anonyme"}
                    </span>
                    {message.email && (
                      <a
                        href={`mailto:${message.email}`}
                        className="inline-flex items-center gap-1 truncate text-[12px] text-mac-blue hover:underline"
                      >
                        <Mail size={11} aria-hidden="true" />
                        {message.email}
                      </a>
                    )}
                  </span>
                }
                description={`${formatDateTime(message.createdAt)} · ${duration(message.durationSec)} · ${size(message.sizeBytes)}`}
              >
                <VoicePlayer message={message} onListened={() => void setListened(message, true)} />
                <Switch
                  label="Écouté"
                  checked={message.listened}
                  disabled={list.busy}
                  onChange={(listened) => void setListened(message, listened)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={12} />}
                  aria-label="Supprimer le message"
                  disabled={list.busy}
                  onClick={async () => {
                    if (
                      await confirmDialog({
                        title: "Supprimer ce message vocal ?",
                        message: "Le fichier audio est supprimé définitivement.",
                        confirmLabel: "Supprimer",
                        danger: true,
                      })
                    ) {
                      await list.run(() => deleteVoiceMessage(message.id), "Message supprimé");
                      onUnreadChange();
                    }
                  }}
                />
              </SettingsRow>
            ))}
          </SettingsGroup>

          <SettingsGroup
            title="Réglages"
            footer="Le visiteur coche une case de consentement non pré-cochée avant l'envoi. L'audio n'est jamais public."
          >
            <SettingsRow label="Accepter les messages vocaux">
              <Switch
                label="Accepter les messages vocaux"
                checked={voice.enabled}
                onChange={(enabled) => setVoice({ ...voice, enabled })}
              />
            </SettingsRow>
            <SettingsRow label="Notification par e-mail">
              <Switch
                label="Notification par e-mail"
                checked={voice.notifyEmail}
                onChange={(notifyEmail) => setVoice({ ...voice, notifyEmail })}
              />
            </SettingsRow>
            <SettingsRow label="Durée maximale" description="De 10 à 120 secondes.">
              <Input
                type="number"
                min={10}
                max={120}
                value={voice.maxDurationSec}
                className="w-24"
                aria-label="Durée maximale en secondes"
                onChange={(event) =>
                  setVoice({ ...voice, maxDurationSec: Math.min(120, Math.max(10, Number(event.target.value) || 10)) })
                }
              />
            </SettingsRow>
            <SettingsRow label="Conservation" description="De 1 à 365 jours.">
              <Input
                type="number"
                min={1}
                max={365}
                value={voice.retentionDays}
                className="w-24"
                aria-label="Conservation en jours"
                onChange={(event) =>
                  setVoice({ ...voice, retentionDays: Math.min(365, Math.max(1, Number(event.target.value) || 1)) })
                }
              />
            </SettingsRow>
            <div className="flex justify-end p-2.5">
              <Button
                size="sm"
                variant="primary"
                disabled={!dirty || saving}
                onClick={() => void save({ voice }, "Réglages enregistrés")}
                data-testid="voice-settings-save"
              >
                Enregistrer
              </Button>
            </div>
          </SettingsGroup>
        </div>
      </div>
    </AppScroll>
  );
}
