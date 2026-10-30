import { Download, FileQuestion } from "lucide-react";
import { assetUrl } from "@/lib/api";
import { isIOS } from "@/lib/platform";
import { PdfCard } from "../shared/PdfCard";
import type { AppProps } from "../registry";

const IMAGE_RE = /\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i;
const PDF_RE = /\.pdf(\?|#|$)/i;

/** Seules les adresses de fichiers autorisées par le contrat (règle U) sont affichées. */
function fileFromRoute(route: string[]): string | null {
  if (!route[0]) return null;
  try {
    const url = decodeURIComponent(route[0]);
    return /^(\/uploads\/|\/assets\/|https:\/\/)/.test(url) && url.length <= 500 ? url : null;
  } catch {
    return null;
  }
}

/** Aperçu : visionneuse d'un fichier ouvert depuis un raccourci du bureau (PDF ou image). */
export default function PreviewApp({ route }: AppProps) {
  const url = fileFromRoute(route);
  const name = url ? decodeURIComponent(url.split("/").pop() ?? url) : "";
  const src = url ? assetUrl(url) : "";
  return (
    <div className="flex h-full flex-col bg-[#2b2b2d]" data-theme="dark" data-testid="preview-app">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-white/[0.07] px-4 text-[12.5px] text-white/75">
        <span className="min-w-0 flex-1 truncate font-medium text-white">{name || "Aucun fichier"}</span>
        {url && (
          <a
            href={src}
            download
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-white/10"
            aria-label={`Télécharger ${name}`}
          >
            <Download size={14} aria-hidden="true" /> Télécharger
          </a>
        )}
      </div>
      <div className="relative min-h-0 flex-1" data-rr-block>
        {url && IMAGE_RE.test(url) ? (
          <div className="grid h-full place-items-center overflow-auto p-6">
            <img
              src={src}
              alt={name}
              className="max-h-full max-w-full object-contain shadow-[0_8px_30px_rgb(0_0_0/0.4)]"
            />
          </div>
        ) : url && PDF_RE.test(url) && isIOS() ? (
          <PdfCard url={src} fileName={name} testId="preview-pdf-card" />
        ) : url && PDF_RE.test(url) ? (
          <iframe
            src={src}
            title={name}
            allow="microphone 'none'; camera 'none'; geolocation 'none'"
            className="absolute inset-0 h-full w-full border-0 bg-white"
          />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center text-[13px] text-white/65">
            <div className="flex flex-col items-center gap-2">
              <FileQuestion size={36} strokeWidth={1.3} aria-hidden="true" />
              Aperçu ne peut pas afficher ce fichier.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
