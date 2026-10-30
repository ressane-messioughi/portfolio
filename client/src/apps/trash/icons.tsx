import type { TrashNode } from "@/api/v112";
import { assetUrl } from "@/lib/api";

/** Famille d'un fichier de la Corbeille, d'après son extension (`/uploads/<uuid>.<ext>`). */
export type FileFamily = "image" | "pdf" | "audio" | "video" | "other";
export function fileFamily(url: string | null): FileFamily {
  const ext = url?.split(".").pop()?.toLowerCase() ?? "";
  if (["jpg", "jpeg", "png", "webp", "gif", "avif"].includes(ext)) return "image";
  if (ext === "pdf") return "pdf";
  if (["mp3", "m4a", "aac", "ogg", "oga", "wav", "flac"].includes(ext)) return "audio";
  if (["mp4", "webm"].includes(ext)) return "video";
  return "other";
}

export function kindLabel(node: TrashNode): string {
  if (node.kind === "folder") return "Dossier";
  if (node.kind === "text") return "Document texte";
  return { image: "Image", pdf: "Document PDF", audio: "Audio", video: "Vidéo", other: "Document" }[
    fileFamily(node.fileUrl)
  ];
}

/** Dossier bleu façon Finder (dessin original). */
function FolderGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="trash-folder-back" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5fb2f5" />
          <stop offset="1" stopColor="#3a8ee0" />
        </linearGradient>
        <linearGradient id="trash-folder-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fcbfa" />
          <stop offset="1" stopColor="#5aaaf0" />
        </linearGradient>
      </defs>
      <path
        d="M6 14a4 4 0 0 1 4-4h14l5 5h25a4 4 0 0 1 4 4v29a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z"
        fill="url(#trash-folder-back)"
      />
      <path
        d="M5 22a4 4 0 0 1 4-4h46a4 4 0 0 1 4 4v24a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z"
        fill="url(#trash-folder-front)"
      />
      <path d="M5 22a4 4 0 0 1 4-4h46a4 4 0 0 1 4 4" fill="none" stroke="#c4e3fd" strokeWidth="1" opacity="0.8" />
    </svg>
  );
}

/** Page de document (texte, PDF, audio…) avec étiquette d'extension. */
function DocGlyph({ size, label, color }: { size: number; label?: string; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M14 4h26l12 12v42a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="#fdfdfd" stroke="#c9c9cc" />
      <path d="M40 4v10a2 2 0 0 0 2 2h10" fill="#e6e6e9" stroke="#c9c9cc" />
      {label ? (
        <>
          <rect x="16" y="38" width="32" height="12" rx="2" fill={color} />
          <text x="32" y="47" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#fff" fontFamily="system-ui">
            {label}
          </text>
        </>
      ) : (
        [24, 30, 36, 42, 48].map((y) => (
          <rect key={y} x="19" y={y} width={y === 48 ? 16 : 26} height="2" fill="#b8b8bd" />
        ))
      )}
    </svg>
  );
}

/** Icône d'un élément : dossier, document texte, miniature d'image, ou document typé. */
export function NodeIcon({ node, size }: { node: TrashNode; size: number }) {
  if (node.kind === "folder") return <FolderGlyph size={size} />;
  if (node.kind === "text") return <DocGlyph size={size} color="#8e8e93" />;
  const family = fileFamily(node.fileUrl);
  if (family === "image" && node.fileUrl) {
    return (
      <span className="grid place-items-center" style={{ width: size, height: size }}>
        <img
          src={assetUrl(node.fileUrl)}
          alt=""
          loading="lazy"
          className="max-h-full max-w-full rounded-[3px] border-[2px] border-white object-contain shadow-[0_1px_3px_rgb(0_0_0/0.4)]"
        />
      </span>
    );
  }
  const labels = {
    pdf: ["PDF", "#e5484d"],
    audio: ["AUDIO", "#bf5af2"],
    video: ["VIDÉO", "#0a84ff"],
    other: ["", "#8e8e93"],
  };
  const [label, color] = labels[family === "image" ? "other" : family];
  return <DocGlyph size={size} label={label || undefined} color={color} />;
}
