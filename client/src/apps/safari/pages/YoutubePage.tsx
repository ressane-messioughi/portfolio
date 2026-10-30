import { useState } from "react";
import { ExternalLink, Play } from "lucide-react";
import { EXTERNAL_LINK, NEW_TAB_HINT } from "@/lib/openUrl";
import { useWindowsStore } from "@/store/windows";

const EMBED = "https://www.youtube-nocookie.com/embed/";

/**
 * Vidéo YouTube (F40) : iframe youtube-nocookie chargée au clic seulement (v1.10) : vignette locale,
 * aucune requête vers YouTube avant le clic. Aucun logo officiel.
 */
export function YoutubePage({ id, url }: { id: string; url: string }) {
  const [load, setLoad] = useState(false);
  const open = useWindowsStore((s) => s.open);

  return (
    <div className="h-full overflow-y-auto bg-[#0f0f0f]" data-theme="dark" data-testid="youtube-page">
      <div className="mx-auto w-full max-w-[1000px] px-5 pt-5 pb-8">
        <div className="relative aspect-video w-full overflow-hidden rounded-[12px] bg-black shadow-[0_10px_30px_rgb(0_0_0/0.45)]">
          {load ? (
            <iframe
              data-rr-block
              src={`${EMBED}${id}?rel=0`}
              title="Lecteur vidéo YouTube"
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 h-full w-full border-0"
              data-testid="youtube-embed"
              data-video-id={id}
            />
          ) : (
            <button
              type="button"
              onClick={() => setLoad(true)}
              className="group absolute inset-0 grid place-items-center bg-[radial-gradient(90%_80%_at_50%_40%,#2a2a2e_0%,#121214_70%)] text-white outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-mac-blue"
              data-testid="youtube-placeholder"
              data-video-id={id}
            >
              <span className="flex flex-col items-center gap-3">
                <span className="grid h-[58px] w-[82px] place-items-center rounded-[16px] bg-white/15 shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.25)] backdrop-blur-sm transition-colors group-hover:bg-[#e0383e]">
                  <Play size={26} fill="currentColor" className="ml-1" aria-hidden="true" />
                </span>
                <span className="text-[14px] font-medium">Cliquer pour charger la vidéo (YouTube)</span>
                <span className="max-w-[420px] px-6 text-center text-[12px] text-white/55">
                  Aucune donnée n'est envoyée à YouTube avant le clic.
                </span>
              </span>
            </button>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[17px] font-semibold text-white">Vidéo YouTube</h1>
            <p className="text-[12px] text-white/55">
              Lecture via youtube-nocookie.com ·{" "}
              <button type="button" onClick={() => open("privacy")} className="text-mac-accent hover:underline">
                Confidentialité
              </button>
            </p>
          </div>
          <a
            href={url}
            {...EXTERNAL_LINK}
            aria-label={`Ouvrir la vidéo sur youtube.com, ${NEW_TAB_HINT}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/10 px-3.5 text-[12.5px] font-medium text-white hover:bg-white/15"
          >
            Ouvrir sur youtube.com <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
}
