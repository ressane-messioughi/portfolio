import { useEffect, useRef, useState } from "react";
import { Film, Maximize, Play, SkipBack, SkipForward } from "lucide-react";
import { VIDEOS_PATH } from "@/api/videos";
import type { ItemsResponse, Video } from "@/api/types";
import { ResponsiveImage, Spinner, cn, variantsOf } from "@/components/ui";
import { useFetch } from "@/hooks/useFetch";
import { assetUrl } from "@/lib/api";
import type { AppProps } from "../registry";
import { SidebarHeading } from "../shared/MacSidebar";

const hudButton =
  "grid h-7 w-7 place-items-center rounded-[6px] text-white/80 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-mac-blue/70 disabled:opacity-30";

function duration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const OPENED_ID = -1;

function openedFile(route: string[]): Video | null {
  if (!route[0]) return null;
  try {
    const url = decodeURIComponent(route[0]);
    if (!/^(\/uploads\/|\/assets\/|https:\/\/)/.test(url)) return null;
    const now = new Date(0).toISOString();
    const title = decodeURIComponent(url.split("/").pop() ?? url);
    return { id: OPENED_ID, title, url, posterUrl: null, published: true, order: -1, createdAt: now, updatedAt: now };
  } catch {
    return null;
  }
}

/** QuickTime Player : liste des vidéos publiées (GET /api/videos), lecteur <video controls>, plein écran. */
export default function QuickTimeApp({ route }: AppProps) {
  const { data, loading, error, refetch } = useFetch<ItemsResponse<Video>>(VIDEOS_PATH);
  // Fichier ouvert depuis un raccourci du bureau (open-file) : placé en tête de liste et sélectionné.
  const opened = openedFile(route);
  const videos = opened ? [opened, ...(data?.items ?? [])] : (data?.items ?? []);
  const [selectedId, setSelectedId] = useState<number | null>(opened ? OPENED_ID : null);
  const [lastOpened, setLastOpened] = useState(opened?.url);
  if (lastOpened !== opened?.url) {
    setLastOpened(opened?.url);
    if (opened) setSelectedId(OPENED_ID);
  }
  const [durations, setDurations] = useState<Record<number, number>>({});
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const index = Math.max(
    0,
    videos.findIndex((v) => v.id === selectedId),
  );
  const current = videos[index];

  useEffect(() => {
    videoRef.current?.load();
  }, [current?.id]);

  const fullscreen = async () => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await stage.requestFullscreen();
  };

  const select = (offset: number) => {
    const next = videos[index + offset];
    if (next) setSelectedId(next.id);
  };

  return (
    <div className="@container h-full" data-testid="quicktime-app">
      <div className="grid h-full grid-cols-1 @[700px]:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="hidden min-h-0 flex-col overflow-y-auto px-2.5 pt-1 pb-3 @[700px]:flex" aria-label="Vidéos">
          <SidebarHeading>Vidéos</SidebarHeading>
          <ul className="flex flex-col gap-1" data-testid="quicktime-list">
            {videos.map((video, i) => (
              <li key={video.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(video.id)}
                  aria-current={i === index ? "true" : undefined}
                  data-testid={`quicktime-item-${video.id}`}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-[7px] p-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
                    i === index ? "bg-white/[0.12]" : "hover:bg-white/[0.06]",
                  )}
                >
                  <span className="relative grid h-[34px] w-[56px] shrink-0 place-items-center overflow-hidden rounded-[4px] bg-black/60 shadow-[0_0_0_0.5px_rgb(255_255_255/0.15)]">
                    {video.posterUrl ? (
                      <ResponsiveImage
                        src={video.posterUrl}
                        variants={variantsOf(video.imageVariants, video.posterUrl)}
                        sizes="56px"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Film size={14} className="text-white/50" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium text-white">{video.title}</span>
                    <span className="block text-[11px] text-white/55 tabular-nums">
                      {duration(durations[video.id] ?? 0) || "Vidéo"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="flex min-h-0 flex-col bg-black" aria-label="Lecteur">
          {loading && !data && !opened ? (
            <div className="grid flex-1 place-items-center">
              <Spinner />
            </div>
          ) : error && !data ? (
            <div className="grid flex-1 place-items-center p-6 text-center text-[13px] text-white/70">
              <div>
                {error.message}
                <button type="button" onClick={() => void refetch()} className="mt-2 block w-full text-accent-soft">
                  Réessayer
                </button>
              </div>
            </div>
          ) : !current ? (
            <div className="grid flex-1 place-items-center p-6 text-center" data-testid="empty-state">
              <div className="flex flex-col items-center gap-2 text-white/60">
                <Film size={36} strokeWidth={1.2} aria-hidden="true" />
                <p className="text-[13px]">Aucune vidéo pour le moment.</p>
              </div>
            </div>
          ) : (
            <>
              <div
                ref={stageRef}
                className="relative grid min-h-0 flex-1 place-items-center bg-black"
                data-testid="quicktime-player"
                data-video-id={current.id}
              >
                <video
                  ref={videoRef}
                  key={current.id}
                  controls
                  playsInline
                  preload="metadata"
                  poster={current.posterUrl ? assetUrl(current.posterUrl) : undefined}
                  aria-label={current.title}
                  onLoadedMetadata={(event) => {
                    const seconds = event.currentTarget.duration;
                    setDurations((d) => ({ ...d, [current.id]: seconds }));
                  }}
                  onEnded={() => select(1)}
                  className="max-h-full max-w-full"
                >
                  <source
                    src={assetUrl(current.url)}
                    type={current.url.endsWith(".webm") ? "video/webm" : "video/mp4"}
                  />
                </video>
              </div>
              <div className="flex h-11 shrink-0 items-center gap-1 border-t border-white/[0.08] bg-[#1c1c1e] px-3 [[data-theme=light]_&]:bg-[#1c1c1e]">
                <button
                  type="button"
                  className={hudButton}
                  onClick={() => select(-1)}
                  disabled={index === 0}
                  aria-label="Vidéo précédente"
                >
                  <SkipBack size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={hudButton}
                  onClick={() => void videoRef.current?.play()}
                  aria-label="Lire"
                >
                  <Play size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={hudButton}
                  onClick={() => select(1)}
                  disabled={index >= videos.length - 1}
                  aria-label="Vidéo suivante"
                >
                  <SkipForward size={15} aria-hidden="true" />
                </button>
                <span className="mx-2 min-w-0 flex-1 truncate text-center text-[12.5px] font-medium text-[#f2f2f7]">
                  {current.title}
                  <span className="ml-2 text-[11.5px] font-normal text-[#a1a1a6] tabular-nums">
                    {index + 1} / {videos.length}
                  </span>
                </span>
                <button
                  type="button"
                  className={hudButton}
                  onClick={() => void fullscreen()}
                  aria-label="Plein écran"
                  data-testid="quicktime-fullscreen"
                >
                  <Maximize size={15} aria-hidden="true" />
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
