import { useEffect, useRef, useState } from "react";
import { useAfterLoad } from "@/hooks/useAfterLoad";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

/**
 * Fond vidéo (API v1.6 §6 bis) : lecture muette en boucle, `object-fit: cover`, poster en attendant.
 * Pause quand l'onglet est masqué. Mouvement réduit : pas de lecture (poster, ou première image à défaut).
 * Erreur de lecture : poster s'il existe, sinon `onError` (retour à la scène).
 */
export function VideoWallpaper({ src, poster, onError }: { src: string; poster: string | null; onError: () => void }) {
  const reducedMotion = usePrefersReducedMotion();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const afterLoad = useAfterLoad();

  useEffect(() => {
    const video = videoRef.current;
    if (!video || reducedMotion) return;
    const sync = async () => {
      if (document.hidden) {
        video.pause();
        return;
      }
      try {
        await video.play();
      } catch {
        // Lecture automatique refusée : le poster (ou la première image) reste affiché.
      }
    };
    void sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [reducedMotion, src, afterLoad]);

  // Erreur de chargement : écoute native, et contrôle de `video.error` au montage — l'événement « error »
  // peut partir avant que React n'attache `onError` (source 404 très rapide).
  const posterRef = useRef(poster);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    posterRef.current = poster;
    onErrorRef.current = onError;
  });
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const fail = () => {
      setFailed(true);
      if (!posterRef.current) onErrorRef.current();
    };
    video.addEventListener("error", fail);
    if (video.error) queueMicrotask(fail);
    return () => video.removeEventListener("error", fail);
  }, [src, afterLoad]);

  if (failed || (reducedMotion && poster)) {
    return poster ? (
      <img
        src={poster}
        alt=""
        aria-hidden="true"
        draggable={false}
        data-testid="wallpaper-video-poster"
        className="absolute inset-0 h-full w-full object-cover select-none"
      />
    ) : null;
  }

  // LCP : le poster est une vraie <img> prioritaire ; la vidéo n'est montée qu'après le premier rendu.
  return (
    <>
      {poster && (
        <img
          src={poster}
          alt=""
          aria-hidden="true"
          draggable={false}
          data-testid="wallpaper-video-poster"
          className="absolute inset-0 h-full w-full object-cover select-none"
        />
      )}
      {afterLoad && (
        <video
          ref={videoRef}
          key={src}
          src={src}
          poster={poster ?? undefined}
          muted
          loop
          playsInline
          autoPlay={!reducedMotion}
          preload={reducedMotion ? "metadata" : "auto"}
          aria-hidden="true"
          tabIndex={-1}
          disablePictureInPicture
          data-testid="wallpaper-video"
          data-playing={playing ? "true" : "false"}
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          className="absolute inset-0 h-full w-full object-cover select-none"
        />
      )}
    </>
  );
}
