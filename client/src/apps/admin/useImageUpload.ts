import { useCallback, useEffect, useRef, useState } from "react";
import {
  ACCEPTED_AUDIO_EXTENSIONS,
  ACCEPTED_AUDIO_TYPES,
  ACCEPTED_IMAGE_TYPES,
  ACCEPTED_PDF_TYPES,
  ACCEPTED_VIDEO_TYPES,
  uploadFile,
} from "@/api/uploads";
import { toApiError } from "@/lib/api";

type UploadKind = "image" | "video" | "pdf" | "audio";

const KINDS: Record<
  UploadKind,
  { accept: readonly string[]; extensions?: readonly string[]; typeError: string; tooLarge: string }
> = {
  image: {
    accept: ACCEPTED_IMAGE_TYPES,
    typeError: "Format non accepté : utilisez une image JPEG, PNG, WebP, GIF ou AVIF (SVG refusé).",
    tooLarge: "Image trop volumineuse : compressez-la ou réduisez sa taille avant de la téléverser.",
  },
  video: {
    accept: ACCEPTED_VIDEO_TYPES,
    typeError: "Format non accepté : utilisez une vidéo MP4 ou WebM.",
    tooLarge: "Vidéo trop volumineuse : compressez-la ou raccourcissez-la avant de la téléverser.",
  },
  pdf: {
    accept: ACCEPTED_PDF_TYPES,
    typeError: "Format non accepté : choisissez un fichier PDF.",
    tooLarge: "PDF trop volumineux (10 Mo maximum).",
  },
  audio: {
    accept: ACCEPTED_AUDIO_TYPES,
    extensions: ACCEPTED_AUDIO_EXTENSIONS,
    typeError: "Format non accepté : utilisez un fichier MP3, M4A, AAC, OGG, WAV ou FLAC.",
    tooLarge: "Fichier audio trop volumineux (20 Mo maximum par défaut).",
  },
};

export const acceptFor = (kind: UploadKind): string =>
  [...KINDS[kind].accept, ...(KINDS[kind].extensions ?? [])].join(",");

/** Téléversement (image, vidéo ou PDF) avec progression, annulation et messages d'erreur traduits. */
export function useFileUpload(kind: UploadKind) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const upload = useCallback(
    async (file: File): Promise<string | null> => {
      const config = KINDS[kind];
      setError(null);
      const name = file.name.toLowerCase();
      const byExtension = config.extensions?.some((ext) => name.endsWith(ext)) ?? false;
      if (!config.accept.includes(file.type) && !byExtension) {
        setError(config.typeError);
        return null;
      }
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setProgress(0);
      try {
        const result = await uploadFile(file, { signal: controller.signal, onProgress: setProgress });
        return result.url;
      } catch (err) {
        const apiError = toApiError(err);
        if (apiError.code === "ABORTED") return null;
        setError(
          apiError.code === "PAYLOAD_TOO_LARGE"
            ? config.tooLarge
            : apiError.code === "UNSUPPORTED_MEDIA_TYPE"
              ? config.typeError
              : apiError.code === "RATE_LIMITED"
                ? "Trop de téléversements, réessayez dans quelques minutes."
                : apiError.message,
        );
        return null;
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
        setProgress(null);
      }
    },
    [kind],
  );

  const cancel = useCallback(() => controllerRef.current?.abort(), []);

  return { upload, cancel, progress, uploading: progress !== null, error, clearError: () => setError(null) };
}

/** Téléversement d'image (photo de profil, fonds, widget photo). */
export const useImageUpload = () => useFileUpload("image");
